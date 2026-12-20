import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import multer from 'multer';
import { sendError } from '../http.js';
import { requireSameOriginRequest, requireUser } from './auth.js';
import { createAnalysis } from './analysis.js';
import { summarizeLibrary } from './summary.js';

const { GridFSBucket, ObjectId } = mongoose.mongo;

function documentInfo(file) {
  return { id: file._id.toString(), name: file.filename, size: file.length, uploadedAt: file.uploadDate };
}

export function createDocuments(db, maxUploadMb, summarize) {
  const router = express.Router();
  const bucket = new GridFSBucket(db, { bucketName: 'reports' });
  const files = db.collection('reports.files');
  const chunks = db.collection('reports.chunks');
  const jobs = new Set();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadMb * 1024 * 1024, files: 1, fields: 0, parts: 2 },
  }).single('file');
  const uploadLimit = rateLimit({
    windowMs: 60_000,
    limit: 12,
    handler: (_req, res) => sendError(res, 429, 'UPLOAD_LIMIT', 'Too many uploads. Try again in a minute.'),
  });
  const ownerFilter = (req) => ({ 'metadata.ownerId': new ObjectId(req.session.user.id) });

  router.use(requireUser);
  const summaryLimit = rateLimit({
    windowMs: 60_000,
    limit: 4,
    handler: (_req, res) => sendError(res, 429, 'SUMMARY_LIMIT', 'Too many summary requests. Try again in a minute.'),
  });
  router.post('/summary', requireSameOriginRequest, summaryLimit, async (req, res) => {
    const reports = await summarizeLibrary({ files, bucket, jobs, owner: ownerFilter(req), response: res });
    if (!res.destroyed) res.json({ success: true, data: { reports } });
  });

  router.get('/', async (req, res) => {
    const showInsights = req.query.view === 'insights';
    const projection = { filename: 1, length: 1, uploadDate: 1, 'metadata.deleting': 1 };
    if (showInsights) projection['metadata.analysis.readings'] = 1;
    const filter = ownerFilter(req);
    if (showInsights) filter['metadata.deleting'] = { $ne: true };
    const list = await files.find(filter, { projection })
      .sort({ uploadDate: -1, _id: -1 }).limit(50).toArray();
    const items = list.map((file) => ({
      ...documentInfo(file),
      ...(file.metadata?.deleting ? { deleting: true } : {}),
      ...(showInsights ? { readings: file.metadata?.analysis?.readings ?? null } : {}),
    }));
    res.json({ success: true, data: { items, maxUploadMb } });
  });

  router.post('/', requireSameOriginRequest, uploadLimit, (req, res, next) => {
    upload(req, res, (error) => {
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
        return sendError(res, 413, 'FILE_TOO_LARGE', `Choose a PDF no larger than ${maxUploadMb} MB.`);
      }
      if (error) return sendError(res, 400, 'INVALID_UPLOAD', 'Upload one PDF at a time.');
      next();
    });
  }, async (req, res) => {
    if (!req.file) return sendError(res, 400, 'FILE_REQUIRED', 'Choose a PDF to upload.');

    const { originalname, mimetype, buffer } = req.file;
    const name = Array.from(originalname.split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f]/g, '').trim());
    const signature = buffer.subarray(0, 8).toString('ascii');
    const tail = buffer.subarray(-1024).toString('latin1');
    if (!originalname.toLowerCase().endsWith('.pdf') || mimetype !== 'application/pdf' ||
        !/^%PDF-[12]\.\d$/.test(signature) || !tail.trimEnd().endsWith('%%EOF')) {
      return sendError(res, 415, 'INVALID_PDF', 'Choose a valid PDF file.');
    }

    const safeName = name.slice(0, -4).slice(0, 110).join('') + '.pdf';
    const destination = bucket.openUploadStream(safeName, {
      metadata: { ownerId: ownerFilter(req)['metadata.ownerId'] },
    });
    try {
      await pipeline(Readable.from([buffer]), destination);
    } catch (error) {
      await bucket.delete(destination.id).catch(() => {});
      throw error;
    }
    res.status(201).json({ success: true, data: { document: documentInfo(destination.gridFSFile) } });
  });

  router.param('documentId', async (req, res, next, documentId) => {
    if (!mongoose.isObjectIdOrHexString(documentId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Document not found.');
    }
    const filter = { _id: new ObjectId(documentId), ...ownerFilter(req) };
    if (req.method !== 'DELETE') filter['metadata.deleting'] = { $ne: true };
    const file = await files.findOne(filter, { projection: { filename: 1, length: 1, 'metadata.ownerId': 1 } });
    if (!file) return sendError(res, 404, 'NOT_FOUND', 'Document not found.');

    req.report = file;
    next();
  });

  router.get('/:documentId/file', async (req, res) => {
    const file = req.report;
    res.attachment(file.filename).type('application/pdf').set('Content-Length', String(file.length));
    await pipeline(bucket.openDownloadStream(file._id), res);
  });

  router.delete('/:documentId', requireSameOriginRequest, async (req, res) => {
    const { _id } = req.report;
    const id = _id.toString();
    if (jobs.has(id)) return sendError(res, 409, 'REPORT_BUSY', 'This PDF is being processed. Try again in a moment.');

    jobs.add(id);
    try {
      const filter = { _id, ...ownerFilter(req) };
      // Keep the owner record until all chunks are removed so an interrupted deletion can be retried.
      const marked = await files.updateOne(filter, { $set: { 'metadata.deleting': true } });
      if (!marked.matchedCount) return res.sendStatus(204);
      await chunks.deleteMany({ files_id: _id });
      await files.deleteOne(filter);
      res.sendStatus(204);
    } finally {
      jobs.delete(id);
    }
  });

  if (summarize) router.use('/:documentId', createAnalysis({ files, bucket, summarize, jobs }));

  return router;
}

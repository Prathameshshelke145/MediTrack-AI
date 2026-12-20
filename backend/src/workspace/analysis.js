import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { GeminiError } from '../ai/gemini.js';
import { sendError } from '../http.js';
import { requireSameOriginRequest } from './auth.js';
import { extractPdf } from './pdf.js';

export const extractionErrors = {
  PDF_NO_TEXT: 'No selectable text was found. Use a text-based PDF; scanned pages require OCR.',
  PDF_PASSWORD_REQUIRED: 'The PDF is password-protected. Upload an unlocked copy.',
  PDF_TOO_MANY_PAGES: 'Analysis supports PDFs of up to 20 pages.',
  PDF_TOO_MUCH_TEXT: 'This PDF has too much text to analyze at once. Upload a shorter section.',
  PDF_TIMED_OUT: 'PDF extraction took too long. Try again or upload a shorter PDF.',
  PDF_UNREADABLE: 'The PDF could not be read. Try exporting a fresh copy.',
};

export async function loadExtraction({ files, bucket }, filter, metadata) {
  if (metadata.extraction) return metadata.extraction;
  const extraction = await extractPdf(bucket.openDownloadStream(filter._id));
  if (!extraction.error) await files.updateOne(filter, { $set: { 'metadata.extraction': extraction } });
  return extraction;
}

export function createAnalysis({ files, bucket, summarize, jobs }) {
  const router = express.Router();
  const limit = rateLimit({
    windowMs: 60_000,
    limit: 18,
    handler: (_req, res) => sendError(res, 429, 'ANALYSIS_LIMIT', 'Too many requests. Try again in a minute.'),
  });

  function run(operation) {
    return async (req, res) => {
      const { _id, metadata } = req.report;
      const id = _id.toString();
      if (jobs.has(id)) return sendError(res, 409, 'REPORT_BUSY', 'This PDF is already being processed. Try again in a moment.');
      if (jobs.size >= 4) return sendError(res, 503, 'ANALYSIS_BUSY', 'All analysis slots are busy. Try again in a moment.');

      jobs.add(id);
      try {
        const filter = { _id, 'metadata.ownerId': metadata.ownerId, 'metadata.deleting': { $ne: true } };
        // Re-read after reserving the slot in case another request just saved a result.
        const file = await files.findOne(filter, { projection: { metadata: 1 } });
        if (!file) return sendError(res, 404, 'NOT_FOUND', 'Document not found.');
        return await operation(filter, file.metadata, res, req);
      } finally {
        jobs.delete(id);
      }
    };
  }

  router.post('/extract', requireSameOriginRequest, limit, run(async (filter, metadata, res) => {
    const extraction = await loadExtraction({ files, bucket }, filter, metadata);
    if (extraction.error) return sendError(res, 422, extraction.error, extractionErrors[extraction.error]);
    res.json({ success: true, data: { extraction, analysis: metadata.analysis ?? null } });
  }));

  router.post('/analysis', requireSameOriginRequest, limit, express.json({ limit: '1kb' }), run(async (filter, metadata, res, req) => {
    if (!metadata.extraction) return sendError(res, 409, 'EXTRACTION_REQUIRED', 'Extract the PDF text before requesting AI analysis.');

    let { analysis } = metadata;
    if (!Array.isArray(analysis?.readings)) {
      if (req.body?.sendToGemini !== true) {
        return sendError(res, 400, 'GEMINI_CONSENT_REQUIRED', 'Choose Send to Gemini and analyze to share this extracted text.');
      }
      try {
        analysis = await summarize(metadata.extraction);
      } catch (error) {
        if (!(error instanceof GeminiError)) throw error;
        const unavailable = ['GEMINI_NOT_CONFIGURED', 'GEMINI_QUOTA'].includes(error.code);
        return sendError(res, unavailable ? 503 : 502, error.code, error.message);
      }
      await files.updateOne(filter, { $set: { 'metadata.analysis': analysis } });
    }
    res.json({ success: true, data: { analysis } });
  }));

  return router;
}

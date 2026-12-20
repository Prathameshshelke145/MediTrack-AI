import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { isDatabaseReady } from './config/db.js';
import { GeminiError } from './ai/gemini.js';
import { reports } from './demo/reports.js';
import { sendError } from './http.js';

export function createApp(checkDatabase = isDatabaseReady, summarizeDemo, workspace) {
  const app = express();
  app.use(helmet());

  app.get('/health', async (_req, res) => {
    res.set('Cache-Control', 'no-store');

    if (!(await checkDatabase())) {
      return sendError(res, 503, 'DATABASE_UNAVAILABLE', 'MongoDB is unavailable.');
    }

    res.json({ success: true, data: { status: 'ok', database: 'connected' } });
  });

  if (summarizeDemo) {
    const demo = express.Router();
    demo.get('/reports', (_req, res) => {
      res.json({ success: true, data: { reports } });
    });

    const limitSummaries = rateLimit({
      windowMs: 60_000,
      limit: 8,
      handler: (_req, res) => sendError(res, 429, 'DEMO_RATE_LIMIT', 'Too many requests. Try again in a minute.'),
    });
    demo.post('/reports/:reportId/summary', limitSummaries, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      if (!req.is('application/json')) {
        return sendError(res, 415, 'JSON_REQUIRED', 'Use an application/json request.');
      }

      const report = reports.find(({ id }) => id === req.params.reportId);
      if (!report) return sendError(res, 404, 'NOT_FOUND', 'Sample report not found.');

      try {
        const explanation = await summarizeDemo(report);
        res.json({ success: true, data: explanation });
      } catch (error) {
        if (!(error instanceof GeminiError)) throw error;

        const status = error.code === 'GEMINI_NOT_CONFIGURED' || error.code === 'GEMINI_QUOTA' ? 503 : 502;
        sendError(res, status, error.code, error.message);
      }
    });
    app.use('/api/v1/demo', demo);
  }

  if (workspace) {
    const { sessions, auth, documents } = workspace;
    app.use(['/api/v1/auth', '/api/v1/documents'], (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    }, sessions);
    app.use('/api/v1/auth', auth);
    app.use('/api/v1/documents', documents);
  }

  app.use((_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'Route not found.');
  });

  app.use((_error, _req, res, next) => {
    if (res.headersSent) return next(_error);
    if (_error.type === 'entity.parse.failed') return sendError(res, 400, 'INVALID_JSON', 'Invalid request body.');
    if (_error.type === 'entity.too.large') return sendError(res, 413, 'BODY_TOO_LARGE', 'Request is too large.');

    console.error('Unexpected API error.');
    sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong.');
  });

  return app;
}

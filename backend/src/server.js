import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { readConfig } from './config/env.js';
import { createAuth } from './workspace/auth.js';
import { createDocuments } from './workspace/documents.js';
import { explainReport } from './workspace/explain.js';

async function start() {
  let config;
  try {
    config = readConfig(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  try {
    await connectDatabase(config.mongoUri);
  } catch {
    console.error('Could not connect to MongoDB. Check MONGODB_URI, database access, and network settings.');
    process.exitCode = 1;
    return;
  }

  const isLocal = process.env.NODE_ENV !== 'production';
  const secret = process.env.SESSION_SECRET?.trim();
  const maxUploadMb = Number(process.env.MAX_UPLOAD_MB ?? 15);
  if (!secret || secret.length < 32 || secret === 'replace-with-a-long-random-secret' ||
      !Number.isInteger(maxUploadMb) || maxUploadMb < 1 || maxUploadMb > 25) {
    console.error('Set a random SESSION_SECRET of at least 32 characters and MAX_UPLOAD_MB between 1 and 25.');
    process.exitCode = 1;
    await mongoose.disconnect();
    return;
  }
  const { db } = mongoose.connection;
  await db.collection('reports.files').createIndex({ 'metadata.ownerId': 1, uploadDate: -1, _id: -1 });
  const auth = await createAuth(db, mongoose.connection.getClient(), { secret, secure: !isLocal });
  const gemini = { apiKey: process.env.GOOGLE_API_KEY?.trim(), model: process.env.GOOGLE_MODEL?.trim() };
  const workspace = { ...auth, documents: createDocuments(db, maxUploadMb, (extraction) => explainReport(extraction, gemini)) };
  const server = createApp(undefined, undefined, workspace).listen(config.port, isLocal ? '127.0.0.1' : undefined, () => {
    console.log(`MediTrack API listening on port ${config.port}.`);
  });

  server.on('error', async () => {
    console.error('Could not start the API. Check whether PORT is already in use.');
    process.exitCode = 1;
    await mongoose.disconnect();
  });

  function stop() {
    server.close(async () => {
      await mongoose.disconnect();
    });
  }

  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

await start();

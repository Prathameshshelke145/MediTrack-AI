import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';

async function startApi(t, checkDatabase) {
  const server = createApp(checkDatabase).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  return (path) => fetch(new URL(path, origin));
}

test('health returns 200 when the database is ready', async (t) => {
  const request = await startApi(t, async () => true);
  const response = await request('/health');

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    success: true,
    data: { status: 'ok', database: 'connected' },
  });
});

test('health returns a safe 503 when MongoDB is disconnected', async (t) => {
  const request = await startApi(t);
  const response = await request('/health');

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    success: false,
    error: { code: 'DATABASE_UNAVAILABLE', message: 'MongoDB is unavailable.' },
  });
});

test('unknown API routes use the error envelope', async (t) => {
  const request = await startApi(t);
  const response = await request('/api/v1/unknown');

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    success: false,
    error: { code: 'NOT_FOUND', message: 'Route not found.' },
  });
});

test('unexpected errors do not expose exception details', async (t) => {
  const request = await startApi(t, async () => {
    throw new Error('private error details');
  });
  const response = await request('/health');

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
  });
});

test('configuration defaults to port 5000 and rejects invalid settings', () => {
  const mongoUri = 'mongodb://localhost:27017/meditrack';

  assert.deepEqual(readConfig({ MONGODB_URI: mongoUri }), { mongoUri, port: 5000 });
  assert.throws(() => readConfig({ MONGODB_URI: 'https://example.com' }), /MONGODB_URI/);
  assert.throws(() => readConfig({ PORT: '70000', MONGODB_URI: mongoUri }), /PORT/);
});

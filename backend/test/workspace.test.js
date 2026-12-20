import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import argon2 from 'argon2';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/workspace/auth.js';
import { createDocuments } from '../src/workspace/documents.js';

const uri = process.env.MEDITRACK_TEST_MONGODB_URI;
const mutationHeaders = { 'X-MediTrack-Request': '1' };

test('private PDF upload and download respect MongoDB-backed sessions', { skip: !uri }, async (t) => {
  const connection = await mongoose.createConnection(uri, {
    dbName: 'meditrack_test_' + randomUUID().replaceAll('-', ''),
    serverSelectionTimeoutMS: 5000,
  }).asPromise();
  let server;
  t.after(async () => {
    if (server) {
      server.close();
      server.closeAllConnections();
    }
    await connection.dropDatabase();
    await connection.close();
  });

  const { db } = connection;
  const password = 'Test-only-password-2026!';
  const passwordHash = await argon2.hash(password);
  await db.collection('users').insertMany([{ username: 'first', passwordHash }, { username: 'second', passwordHash }]);
  const auth = await createAuth(db, connection.getClient(), {
    secret: 'not-a-real-secret-used-outside-this-test',
    secure: false,
  });
  let inferenceCalls = 0;
  const documents = createDocuments(db, 1, async (extraction) => {
    inferenceCalls++;
    assert.match(extraction.pages[0].text, /Hemoglobin\s+11\.2 g\/dL/);
    const quote = 'Hemoglobin 11.2 g/dL';
    return { model: 'test', findings: [{ page: 1, quote, explanation: 'The report lists a result.' }],
      readings: [{ page: 1, quote, test: 'Hemoglobin', value: '11.2', unit: 'g/dL', reference: '', flag: '' }] };
  });
  server = createApp(undefined, undefined, { ...auth, documents }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const login = (username) => fetch(base + '/auth/login', {
    method: 'POST',
    headers: { ...mutationHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  assert.equal((await fetch(base + '/documents')).status, 401);
  const first = await login('first');
  assert.equal(first.status, 200);
  const cookieHeader = first.headers.get('set-cookie');
  assert.match(cookieHeader, /HttpOnly/i);
  assert.match(cookieHeader, /SameSite=Lax/i);
  const cookie = cookieHeader.split(';')[0];
  assert.equal((await fetch(base + '/auth/me', { headers: { cookie } })).status, 200);
  assert.equal((await fetch(base + '/auth/logout', { method: 'POST', headers: { cookie } })).status, 403);

  const pdf = await readFile(new URL('../../doc/sample-blood-count.pdf', import.meta.url));
  const upload = (bytes) => {
    const body = new FormData();
    body.append('file', new Blob([bytes], { type: 'application/pdf' }), 'sample.pdf');
    return fetch(base + '/documents', { method: 'POST', headers: { ...mutationHeaders, cookie }, body });
  };
  assert.equal((await upload('Not a PDF')).status, 415);
  assert.equal((await upload(Buffer.alloc(1024 * 1024 + 1))).status, 413);
  const uploaded = await upload(pdf);
  assert.equal(uploaded.status, 201);
  const { document } = (await uploaded.json()).data;
  assert.equal(document.name, 'sample.pdf');
  const summaryRoute = base + '/documents/summary';
  const librarySummary = (sessionCookie) => fetch(summaryRoute, {
    method: 'POST',
    headers: { ...mutationHeaders, cookie: sessionCookie },
  });
  assert.equal((await fetch(summaryRoute, { method: 'POST', headers: mutationHeaders })).status, 401);
  const fileRoute = base + '/documents/' + document.id + '/file';
  const analysisRoute = base + '/documents/' + document.id + '/analysis';
  const extractRoute = base + '/documents/' + document.id + '/extract';
  const submit = (url, sessionCookie, sendToGemini = false) => fetch(url, {
    method: 'POST',
    headers: { ...mutationHeaders, cookie: sessionCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sendToGemini }),
  });
  assert.equal((await submit(analysisRoute, cookie, true)).status, 409);
  const localSummary = await librarySummary(cookie).then((response) => response.json());
  assert.equal(localSummary.data.reports[0].id, document.id);
  assert.ok(localSummary.data.reports[0].readings.some(({ page, test, value, flag }) =>
    page === 1 && test === 'Hemoglobin' && value === '11.2' && flag === 'Low'));
  const extracted = await submit(extractRoute, cookie);
  assert.equal(extracted.status, 200);
  assert.match((await extracted.json()).data.extraction.pages[0].text, /Hemoglobin/);
  assert.equal((await submit(analysisRoute, cookie)).status, 400);
  assert.equal(inferenceCalls, 0);
  assert.equal((await submit(analysisRoute, cookie, true)).status, 200);
  const savedSummary = await librarySummary(cookie).then((response) => response.json());
  assert.equal(savedSummary.data.reports[0].findings[0].quote, 'Hemoglobin 11.2 g/dL');
  assert.equal((await submit(extractRoute, cookie).then((response) => response.json())).data.analysis.model, 'test');
  const insights = await fetch(base + '/documents?view=insights', { headers: { cookie } });
  assert.equal((await insights.json()).data.items[0].readings[0].value, '11.2');
  assert.equal(inferenceCalls, 1);
  const download = await fetch(fileRoute, { headers: { cookie } });
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /^attachment/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdf);

  const second = await login('second');
  assert.equal(second.status, 200);
  const otherHeaders = { cookie: second.headers.get('set-cookie').split(';')[0] };
  assert.deepEqual((await librarySummary(otherHeaders.cookie).then((response) => response.json())).data.reports, []);
  assert.equal((await submit(extractRoute, otherHeaders.cookie)).status, 404);
  assert.equal((await submit(analysisRoute, otherHeaders.cookie, true)).status, 404);
  assert.equal((await fetch(fileRoute, { headers: otherHeaders })).status, 404);
  const otherList = await fetch(base + '/documents', { headers: otherHeaders });
  assert.deepEqual((await otherList.json()).data.items, []);
  const otherInsights = await fetch(base + '/documents?view=insights', { headers: otherHeaders });
  assert.deepEqual((await otherInsights.json()).data.items, []);

  const documentRoute = base + '/documents/' + document.id;
  const remove = (sessionCookie) => fetch(documentRoute, {
    method: 'DELETE',
    headers: { ...mutationHeaders, cookie: sessionCookie },
  });
  assert.equal((await remove(otherHeaders.cookie)).status, 404);
  assert.equal((await fetch(documentRoute, { method: 'DELETE', headers: { cookie } })).status, 403);
  assert.equal((await fetch(fileRoute, { headers: { cookie } })).status, 200);

  const fileId = new mongoose.mongo.ObjectId(document.id);
  await db.collection('reports.files').updateOne({ _id: fileId }, { $set: { 'metadata.deleting': true } });
  const pending = await fetch(base + '/documents', { headers: { cookie } });
  assert.equal((await pending.json()).data.items[0].deleting, true);
  const pendingInsights = await fetch(base + '/documents?view=insights', { headers: { cookie } });
  assert.deepEqual((await pendingInsights.json()).data.items, []);
  assert.equal((await fetch(fileRoute, { headers: { cookie } })).status, 404);
  assert.equal((await remove(cookie)).status, 204);
  assert.equal(await db.collection('reports.files').countDocuments({ _id: fileId }), 0);
  assert.equal(await db.collection('reports.chunks').countDocuments({ files_id: fileId }), 0);

  const signedOut = await fetch(base + '/auth/logout', { method: 'POST', headers: { ...mutationHeaders, cookie } });
  assert.equal(signedOut.status, 204);
  assert.equal((await fetch(fileRoute, { headers: { cookie } })).status, 401);
});

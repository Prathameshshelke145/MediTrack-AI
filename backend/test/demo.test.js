import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../src/app.js';
import { GeminiError } from '../src/ai/gemini.js';
import { readDemoExplanation } from '../src/demo/gemini.js';
import { reports } from '../src/demo/reports.js';

function providerResult(testIndex, finishReason = 'STOP') {
  const text = JSON.stringify({
    overview: 'This sample compares lab values with printed ranges.',
    findings: [{ testIndex, explanation: 'The reported value is below the printed range.' }],
  });
  return { candidates: [{ finishReason, content: { parts: [{ text }] } }] };
}

test('report explanations use citations from the fixture, not the model', () => {
  const explanation = readDemoExplanation(providerResult(0), reports[0], 'demo-model');
  assert.equal(explanation.findings[0].name, 'Hemoglobin');
  assert.equal(explanation.findings[0].page, 1);
  assert.throws(() => readDemoExplanation(providerResult(99), reports[0], 'demo-model'), GeminiError);
  assert.throws(() => readDemoExplanation(providerResult(0, 'MAX_TOKENS'), reports[0], 'demo-model'), GeminiError);
});

test('demo endpoints send only server-owned synthetic reports to the summarizer', async (t) => {
  let receivedReport;
  const app = createApp(async () => true, async (report) => {
    receivedReport = report;
    return readDemoExplanation(providerResult(0), report, 'demo-model');
  });

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const route = 'http://127.0.0.1:' + server.address().port + '/api/v1/demo/reports';
  const options = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Untrusted request text' }),
  };

  const catalog = await fetch(route);
  assert.equal((await catalog.json()).data.reports.length, reports.length);
  assert.equal((await fetch(route + '/missing/summary', options)).status, 404);
  assert.equal(receivedReport, undefined);
  const result = await fetch(route + '/blood-count/summary', options);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).data.findings[0].name, 'Hemoglobin');
  assert.equal(receivedReport, reports[0]);
});

import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { test } from 'node:test';
import { extractPdf } from '../src/workspace/pdf.js';
import { summarizeEvidence } from '../src/workspace/summary.js';

test('library summary recovers cited measurements from PDFs even when old analysis contains only disclaimers', async () => {
  const legacy = {
    findings: [
      { page: 1, explanation: 'This is for software testing.', quote: 'Synthetic report.' },
      { page: 1, explanation: 'The ranges are illustrative.', quote: 'Do not use this report for clinical decisions.' },
    ],
  };
  const fixtures = [
    ['sample-thyroid-panel.pdf', 'TSH', '2.1', 'In range'],
    ['sample-blood-count.pdf', 'Hemoglobin', '11.2', 'Low'],
    ['sample-lipid-panel.pdf', 'LDL cholesterol', '118', 'High'],
  ];
  for (const [file, name, value, flag] of fixtures) {
    const { pages } = await extractPdf(createReadStream(new URL('../../doc/' + file, import.meta.url)));
    assert.ok(pages?.length);
    const result = summarizeEvidence(pages, legacy);
    assert.deepEqual(result.findings, []);
    const reading = result.readings.find(({ test: label }) => label === name);
    assert.equal(reading?.value, value);
    assert.equal(reading.flag, flag);
    assert.equal(reading.page, 1);
    assert.ok(pages[0].text.includes(reading.quote));
  }
});

test('an unflagged result is not labeled high or low from its printed range', () => {
  const result = summarizeEvidence([{ number: 1, text: 'Hemoglobin 11.2 g/dL 12.0–15.5' }]);
  assert.equal(result.readings[0]?.flag, undefined);
});

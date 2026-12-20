import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { test } from 'node:test';
import { extractPdf } from '../src/workspace/pdf.js';
import { readReportExplanation } from '../src/workspace/explain.js';

test('PDF extraction uses the actual uploaded bytes, not a fixed report', async () => {
  const blood = await extractPdf(createReadStream(new URL('../../doc/sample-blood-count.pdf', import.meta.url)));
  const lipid = await extractPdf(createReadStream(new URL('../../doc/sample-lipid-panel.pdf', import.meta.url)));
  assert.match(blood.pages[0].text, /Hemoglobin\s+11\.2 g\/dL/);
  assert.match(lipid.pages[0].text, /LDL cholesterol\s+118 mg\/dL/);
  assert.doesNotMatch(lipid.pages[0].text, /Hemoglobin/);
});

test('explanations require a verbatim quote from the stated page', () => {
  const extraction = { pages: [{ number: 1, text: 'Hemoglobin\n11.2 g/dL' }] };
  function result(page, quote, value = '11.2') {
    return { candidates: [{ finishReason: 'STOP', content: { parts: [{
      text: JSON.stringify({
        findings: [{ page, quote, explanation: 'The report lists a hemoglobin result.' }],
        readings: [{ page, quote, test: 'Hemoglobin', value, unit: 'g/dL', reference: '', flag: '' }],
      }),
    }] } }] };
  }
  assert.equal(readReportExplanation(result(1, 'Hemoglobin 11.2 g/dL'), extraction, 'test').findings[0].page, 1);
  assert.equal(readReportExplanation(result(1, 'Hemoglobin 11.2 g/dL'), extraction, 'test').readings[0].value, '11.2');
  assert.deepEqual(readReportExplanation(result(1, 'Hemoglobin 11.2 g/dL', '11'), extraction, 'test').readings, []);
  assert.throws(() => readReportExplanation(result(2, 'Hemoglobin 11.2 g/dL'), extraction, 'test'), /verifiable/);
  assert.throws(() => readReportExplanation(result(1, 'Hemoglobin 14.2 g/dL'), extraction, 'test'), /verifiable/);
});

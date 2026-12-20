import { extractionErrors, loadExtraction } from './analysis.js';

const labRow = /^(?<test>[\p{L}][\p{L}\p{N} ().,+/%-]{0,79}?)\s+(?<value>[<>≤≥]?\s*-?\d+(?:[.,]\d+)?)\s*(?<unit>(?:[×x]\s*10(?:\^?\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*\/\s*[µμu]?L)|(?:[\p{L}]+\s*\/\s*[\p{L}]+)|%|fL|pg|cells|IU|U)(?:\s+(?<reference>(?:[<>≤≥]\s*)?\d+(?:[.,]\d+)?(?:\s*[-–—]\s*\d+(?:[.,]\d+)?)?))?(?:\s+(?<flag>in range|within range|normal|high|low|abnormal|critical|elevated))?$/iu;
const boilerplate = /synthetic|software testing|test fixtures|illustrative|no real patient data|not (?:be )?used for clinical|page \d+ of \d+|(?:a |the )?(?:common|routine) (?:hematology|laboratory|lab) test/i;
const clinicalLead = /^(?:impression|conclusion|findings|interpretation|diagnosis)\s*:/i;
const meaningful = ({ quote, explanation = '' }) => !boilerplate.test(quote) && !boilerplate.test(explanation);

export function summarizeEvidence(pages, analysis) {
  const lines = pages.flatMap(({ number, text }) => text.split('\n').map((line) => ({ page: number, quote: line.trim() })));
  const localReadings = lines.flatMap((line) => {
    const reading = line.quote.match(labRow)?.groups;
    return reading ? [{ ...line, ...reading }] : [];
  });
  const readings = [];
  const seen = new Set();
  for (const reading of [...localReadings, ...(analysis?.readings ?? [])]) {
    if (!meaningful(reading)) continue;
    const key = [reading.test.toLowerCase(), reading.value, reading.unit.normalize('NFKC'), reading.page].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    readings.push(reading);
  }

  const narrative = (analysis?.findings ?? []).filter(meaningful);
  const findings = [...narrative, ...lines.filter(({ quote }) => clinicalLead.test(quote) && !boilerplate.test(quote))].slice(0, 5);
  return { readings, findings };
}

export async function summarizeLibrary({ files, bucket, jobs, owner, response }) {
  const reports = [];
  const ownerFilter = { ...owner, 'metadata.deleting': { $ne: true } };
  const documents = files.find(ownerFilter, { projection: { filename: 1, uploadDate: 1 } })
    .sort({ uploadDate: -1, _id: -1 });

  for await (const file of documents) {
    if (response.destroyed) break;
    const id = file._id.toString();
    const report = { id, name: file.filename, uploadedAt: file.uploadDate };
    if (jobs.has(id) || jobs.size >= 4) {
      reports.push({ ...report, issue: 'This document is busy. Run the summary again in a moment.' });
      continue;
    }

    jobs.add(id);
    try {
      const filter = { _id: file._id, ...ownerFilter };
      const source = await files.findOne(filter, { projection: { metadata: 1 } });
      if (!source) continue;
      const { metadata } = source;
      const extraction = await loadExtraction({ files, bucket }, filter, metadata);
      if (extraction.error) {
        const evidence = summarizeEvidence([], metadata.analysis);
        reports.push(evidence.readings.length || evidence.findings.length ?
          { ...report, ...evidence } : { ...report, issue: extractionErrors[extraction.error] });
        continue;
      }
      const evidence = summarizeEvidence(extraction.pages, metadata.analysis);
      reports.push(evidence.readings.length || evidence.findings.length ? { ...report, ...evidence } :
        { ...report, issue: 'No specific findings or measured values could be verified from the extracted text.' });
    } finally {
      jobs.delete(id);
    }
  }
  return reports;
}

import { readingCard, readingValue } from './readings.js';

const formatDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
const normalize = (value) => value.normalize('NFC').replace(/\s+/g, ' ').trim();

export function groupReadings(reports) {
  const groups = new Map();
  for (const [index, report] of reports.entries()) {
    for (const reading of report.readings ?? []) {
      const unit = normalize(reading.unit);
      const key = JSON.stringify([normalize(reading.test).toLowerCase(), unit, unit ? null : report.id]);
      if (!groups.has(key)) groups.set(key, { test: reading.test, unit, entries: [], sources: new Set() });
      const group = groups.get(key);
      group.entries.push({ source: index + 1, reading });
      group.sources.add(report.id);
    }
  }
  return [...groups.values()].sort((a, b) => b.sources.size - a.sources.size || a.test.localeCompare(b.test));
}

export function createComparison() {
  const panel = document.getElementById('comparison');
  const title = document.getElementById('comparison-title');
  const status = document.getElementById('comparison-status');
  const sources = document.getElementById('comparison-sources');
  const content = document.getElementById('comparison-content');
  const print = document.getElementById('print-comparison');
  const table = panel.querySelector('table');
  const cards = document.getElementById('comparison-cards');

  function reset() {
    panel.hidden = true;
    sources.replaceChildren();
    cards.replaceChildren();
    for (const body of [...table.tBodies]) body.remove();
  }

  function show(reports) {
    reset();
    panel.hidden = false;
    title.focus();
    title.scrollIntoView({ block: 'start' });

    const ready = reports.filter(({ readings }) => readings?.length).length;
    const groups = groupReadings(reports);
    const shared = groups.filter(({ sources }) => sources.size > 1).length;
    content.hidden = ready < 2;
    print.hidden = ready < 2;
    if (ready < 2) {
      status.textContent = 'Open at least two selected reports and generate their key readings before comparing.';
      return;
    }

    const sharedLabel = shared === 1 ? '1 matching test and unit group.' : shared + ' matching test and unit groups.';
    status.textContent = ready + ' of ' + reports.length + ' selected reports have verified readings. ' +
      (shared ? sharedLabel : 'No shared tests with matching units; readings are shown separately.');

    sources.replaceChildren(...reports.map(({ name, uploadedAt, readings }) => {
      const item = document.createElement('li');
      item.textContent = name + ' / Uploaded ' + formatDate.format(new Date(uploadedAt)) +
        (readings?.length ? '' : ' / No verified readings');
      return item;
    }));

    for (const { test, unit, entries, sources: reportIds } of groups) {
      const body = document.createElement('tbody');
      const header = body.insertRow();
      const label = document.createElement('th');
      label.colSpan = 5;
      label.scope = 'rowgroup';
      label.textContent = test + (unit ? ' (' + unit + ')' : ' (unit not stated)') + ' / ' +
        reportIds.size + ' of ' + reports.length + ' reports';
      header.append(label);
      const card = document.createElement('li');
      const heading = document.createElement('h3');
      const values = document.createElement('ul');
      card.className = 'insight-detail-card';
      heading.textContent = label.textContent;
      values.className = 'reading-list';
      card.append(heading, values);
      for (const { source, reading } of entries) {
        values.append(readingCard({ ...reading, test: 'Report ' + source }));
        const row = body.insertRow();
        for (const value of [
          'Report ' + source,
          readingValue(reading),
          reading.reference || 'Not extracted',
          reading.flag || 'Not extracted',
          String(reading.page),
        ]) row.insertCell().textContent = value;
      }
      table.append(body);
      cards.append(card);
    }
  }

  print.addEventListener('click', () => window.print());
  return { show, reset };
}

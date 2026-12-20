import { request } from './api.js';
import { readingValue } from './readings.js';

const flagged = (reading) => /^(high|low|abnormal|critical|elevated|h|l)$/i.test(reading.flag ?? '');
const inRange = (reading) => /^(in range|within range|normal)$/i.test(reading.flag ?? '');

export function createDocumentSummary(onSignedOut) {
  const button = document.getElementById('summarize-documents');
  const panel = document.getElementById('documents-summary');
  const title = document.getElementById('documents-summary-title');
  const status = document.getElementById('documents-summary-status');
  const list = document.getElementById('documents-summary-reports');
  const overview = document.getElementById('documents-summary-overview');
  const overviewStatus = document.getElementById('summary-overview-status');
  const overviewFindings = document.getElementById('summary-overview-findings');
  const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
  let controller;
  let available = false;

  function updateButton() {
    button.disabled = !available || Boolean(controller);
    button.textContent = controller ? 'Summarizing…' : 'Summarize documents';
  }

  function reset() {
    controller?.abort();
    controller = undefined;
    panel.hidden = true;
    overview.hidden = true;
    overviewFindings.replaceChildren();
    list.replaceChildren();
    updateButton();
  }

  function cite(report, page) {
    const citation = document.createElement('a');
    citation.className = 'source-page-link';
    citation.href = '/api/v1/documents/' + encodeURIComponent(report.id) + '/file';
    citation.textContent = 'Page ' + page;
    citation.setAttribute('aria-label', 'Download ' + report.name + ', cited page ' + page);
    return citation;
  }

  function readingFinding(report, reading, showReportName = false) {
    const card = document.createElement('li');
    const finding = document.createElement('strong');
    const context = document.createElement('p');
    card.className = 'insight-detail-card finding-card';
    card.classList.toggle('summary-flagged-reading', flagged(reading));
    finding.className = 'summary-reading-value';
    finding.textContent = reading.test + ': ' + readingValue(reading);
    context.className = 'muted';
    if (reading.flag) {
      const flag = document.createElement('strong');
      flag.className = 'summary-reading-flag';
      flag.textContent = 'Reported ' + reading.flag.toLowerCase();
      context.append(flag);
    }
    if (reading.reference) context.append((reading.flag ? ' · ' : '') + 'Report range: ' + reading.reference);
    card.append(finding);
    if (context.childNodes.length) card.append(context);
    if (showReportName) {
      const source = document.createElement('span');
      source.className = 'muted';
      source.textContent = report.name;
      card.append(source);
    }
    card.append(cite(report, reading.page));
    return card;
  }

  function showOverview(reports) {
    const entries = reports.flatMap((report) => (report.readings ?? []).map((reading) => ({ report, reading })));
    const flaggedEntries = entries.filter(({ reading }) => flagged(reading));
    const markedInRange = entries.filter(({ reading }) => inRange(reading)).length;
    const flaggedReportCount = new Set(flaggedEntries.map(({ report }) => report.id)).size;
    if (!reports.some(({ issue }) => !issue)) return;

    overview.hidden = false;
    overviewStatus.textContent = entries.length ?
      entries.length + ' readings found. ' + flaggedEntries.length + ' flagged by ' + flaggedReportCount +
      (flaggedReportCount === 1 ? ' report' : ' reports') + '; ' + markedInRange +
      ' explicitly marked in range. Missing flags were not inferred.' :
      'No structured readings were verified. Report-specific findings are listed below.';
    overviewFindings.replaceChildren(...flaggedEntries.map(({ report, reading }) => readingFinding(report, reading, true)));
  }

  function reportCard(report) {
    const card = document.createElement('article');
    const name = document.createElement('h3');
    const info = document.createElement('p');
    const uploaded = 'Uploaded ' + dateFormat.format(new Date(report.uploadedAt));
    card.className = 'summary-report-card';
    name.textContent = report.name;
    info.className = 'muted';
    info.textContent = uploaded;
    card.append(name, info);

    if (report.issue) {
      const issue = document.createElement('p');
      issue.textContent = report.issue;
      card.append(issue);
      return card;
    }

    const findings = document.createElement('ul');
    findings.className = 'analysis-findings';
    const ordered = [...report.readings].sort((left, right) => Number(flagged(right)) - Number(flagged(left)));
    findings.append(...ordered.map((reading) => readingFinding(report, reading)));
    findings.append(...report.findings.map(({ page, explanation, quote }) => {
      const item = document.createElement('li');
      const statement = document.createElement('strong');
      item.className = 'insight-detail-card finding-card';
      statement.textContent = explanation ?? quote;
      item.append(statement, cite(report, page));
      return item;
    }));
    card.append(findings);
    return card;
  }

  button.addEventListener('click', async () => {
    reset();
    controller = new AbortController();
    const current = controller;
    updateButton();
    panel.hidden = false;
    status.textContent = 'Reading your uploaded reports locally…';
    title.focus();
    try {
      const { reports } = await request('/api/v1/documents/summary', {
        method: 'POST',
        headers: { 'X-MediTrack-Request': '1' },
        signal: current.signal,
      });
      if (controller !== current) return;
      const count = reports.filter(({ issue }) => !issue).length;
      status.textContent = reports.length ? count + ' of ' + reports.length + ' documents summarized. Page links download the cited PDF.' :
        'No uploaded reports to summarize.';
      showOverview(reports);
      list.replaceChildren(...reports.map(reportCard));
    } catch (error) {
      if (controller !== current) return;
      if (error.status === 401) return onSignedOut();
      status.textContent = error.message;
    } finally {
      if (controller === current) {
        controller = undefined;
        updateButton();
      }
    }
  });

  return {
    reset,
    setAvailable(value) {
      available = value;
      updateButton();
    },
  };
}

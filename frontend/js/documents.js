import { request } from './api.js';
import { createFileAnalysis } from './analysis.js';
import { createComparison } from './comparison.js';
import { readingCard } from './readings.js';
import { createDocumentSummary } from './summary.js';

const get = (id) => document.getElementById(id);
const mutationHeaders = { 'X-MediTrack-Request': '1' };
const formatDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

export function initWorkspace(showInsights, initialReportId) {
  const loginPanel = get('login-panel');
  const loginForm = get('login-form');
  const uploadForm = get('upload-form');
  const logout = get('logout');
  const library = get('private-library');
  const list = get('uploaded-files');
  const accountMessage = get('account-message');
  const retryFiles = get('retry-files');
  const uploadedInsights = get('uploaded-insights');
  const deleteDialog = get('delete-dialog');
  const deleteStatus = get('delete-status');
  const selection = new Set();
  const comparison = createComparison();
  const compareButton = get('compare-reports');
  const summary = createDocumentSummary(() => showAccount(null));
  let activeUser;
  let reports = [];
  let deleteCandidate;
  let deletingId;
  const analysis = createFileAnalysis(() => showAccount(null), (id, result) => {
    const report = reports.find((item) => item.id === id);
    if (!report) return;
    report.readings = result.readings;
    renderFiles();
  });

  get('upload-panel').hidden = showInsights;
  get('compare-tools').hidden = !showInsights;
  get('summarize-documents').hidden = showInsights;
  library.classList.toggle('insights-library', showInsights);
  list.classList.toggle('insight-list', showInsights);
  if (showInsights) get('files-title').textContent = 'Your reports';

  function updateSelection() {
    compareButton.disabled = selection.size < 2;
    get('selection-status').textContent = selection.size + ' selected';
  }

  function showAccount(user) {
    activeUser = user;
    analysis.reset();
    comparison.reset();
    summary.reset();
    summary.setAvailable(false);
    reports = [];
    selection.clear();
    updateSelection();
    loginPanel.hidden = Boolean(user);
    logout.hidden = !user;
    library.hidden = !user;
    list.replaceChildren();
    accountMessage.textContent = user ? 'Signed in as ' + user.username : '';
    get('upload-status').textContent = '';
    get('login-status').textContent = '';
    deleteStatus.textContent = '';
    deleteCandidate = undefined;
    if (deleteDialog.open) deleteDialog.close('cancel');
    uploadedInsights.hidden = true;
    uploadForm.reset();
  }

  function openReport(file) {
    comparison.reset();
    analysis.open(file);
  }

  function insightCard(file) {
    const item = document.createElement('li');
    const header = document.createElement('div');
    const title = document.createElement('button');
    const checkLabel = document.createElement('label');
    const checkbox = document.createElement('input');
    const date = document.createElement('p');
    header.className = 'insight-card-header';
    title.type = 'button';
    title.className = 'insight-title';
    title.textContent = file.name;
    title.addEventListener('click', () => openReport(file));
    checkbox.type = 'checkbox';
    checkbox.checked = selection.has(file.id);
    checkbox.setAttribute('aria-label', 'Select for comparison: ' + file.name);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selection.add(file.id);
      else selection.delete(file.id);
      comparison.reset();
      updateSelection();
    });
    checkLabel.className = 'compare-select';
    checkLabel.append(checkbox, 'Compare');
    header.append(title, checkLabel);
    date.className = 'muted';
    date.textContent = 'Uploaded ' + formatDate.format(new Date(file.uploadedAt));
    item.append(header, date);
    if (file.readings?.length) {
      const preview = document.createElement('ul');
      preview.className = 'reading-list reading-preview';
      preview.append(...file.readings.slice(0, 3).map((reading) => readingCard(reading, { compact: true })));
      item.append(preview);
    } else {
      const hint = document.createElement('p');
      hint.className = 'insight-hint';
      hint.textContent = file.readings ? 'No verified key readings' : 'Open report to generate key readings';
      item.append(hint);
    }
    return item;
  }

  function renderFiles() {
    if (showInsights) {
      list.replaceChildren(...reports.map(insightCard));
      return;
    }

    const rows = reports.map((file) => {
      const item = document.createElement('li');
      const details = document.createElement('div');
      const title = document.createElement('strong');
      const meta = document.createElement('span');
      const download = document.createElement('a');
      const actions = document.createElement('div');
      const remove = document.createElement('button');
      title.textContent = file.name;
      meta.textContent = file.deleting ? 'Deletion incomplete' :
        formatDate.format(new Date(file.uploadedAt)) + ' / ' + Math.max(1, Math.round(file.size / 1024)) + ' KB';
      download.textContent = 'Download';
      download.setAttribute('aria-label', 'Download ' + file.name);
      download.href = '/api/v1/documents/' + encodeURIComponent(file.id) + '/file';
      remove.type = 'button';
      remove.className = 'danger-button';
      remove.textContent = file.deleting ? 'Retry delete' : 'Delete';
      remove.disabled = Boolean(deletingId);
      remove.setAttribute('aria-label', remove.textContent + ' ' + file.name);
      remove.addEventListener('click', () => {
        deleteCandidate = file;
        deleteDialog.returnValue = '';
        get('delete-description').textContent = 'This permanently removes ' + file.name + ' and its saved insights.';
        deleteDialog.showModal();
      });
      actions.className = 'document-actions';
      if (!file.deleting) actions.append(download);
      actions.append(remove);
      details.append(title, meta);
      item.append(details, actions);
      return item;
    });
    list.replaceChildren(...rows);
  }

  async function loadFiles() {
    const userAtStart = activeUser;
    const status = get('files-status');
    retryFiles.hidden = true;
    status.textContent = 'Loading documents…';
    try {
      const { items, maxUploadMb } = await request('/api/v1/documents' + (showInsights ? '?view=insights' : ''));
      if (userAtStart !== activeUser) return;
      reports = items;
      renderFiles();
      summary.setAvailable(!showInsights && reports.some((file) => !file.deleting));
      status.textContent = items.length === 50 ? 'Showing your latest 50 uploads.' :
        items.length ? '' : 'No documents yet. Upload a PDF to add your first.';
      get('upload-hint').textContent = 'Text-based PDF up to ' + maxUploadMb + ' MB.';
      const initial = reports.find(({ id }) => id === initialReportId);
      initialReportId = null;
      if (showInsights && initial) openReport(initial);
    } catch (error) {
      if (userAtStart !== activeUser) return;
      if (error.status === 401) return showAccount(null);
      status.textContent = 'Could not load documents.';
      retryFiles.hidden = false;
    }
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const status = get('login-status');
    const button = loginForm.querySelector('button');
    const body = JSON.stringify(Object.fromEntries(new FormData(loginForm)));
    button.disabled = true;
    status.textContent = 'Signing in…';
    try {
      const { user } = await request('/api/v1/auth/login', {
        method: 'POST',
        headers: { ...mutationHeaders, 'Content-Type': 'application/json' },
        body,
      });
      loginForm.reset();
      showAccount(user);
      get('files-title').focus();
      await loadFiles();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
      await request('/api/v1/auth/logout', { method: 'POST', headers: mutationHeaders });
      showAccount(null);
      get('username').focus();
      accountMessage.textContent = 'Signed out.';
    } catch {
      accountMessage.textContent = 'Could not sign out. Try again.';
    } finally {
      logout.disabled = false;
    }
  });

  uploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const status = get('upload-status');
    const button = uploadForm.querySelector('button');
    button.disabled = true;
    logout.disabled = true;
    uploadedInsights.hidden = true;
    status.textContent = 'Uploading PDF…';
    try {
      const { document } = await request('/api/v1/documents', {
        method: 'POST',
        headers: mutationHeaders,
        body: new FormData(uploadForm),
        signal: AbortSignal.timeout(90000),
      });
      uploadForm.reset();
      status.textContent = document.name + ' uploaded.';
      summary.reset();
      uploadedInsights.href = '?view=insights&report=' + encodeURIComponent(document.id);
      uploadedInsights.hidden = false;
      await loadFiles();
    } catch (error) {
      if (error.status === 401) showAccount(null);
      else status.textContent = error.message;
    } finally {
      button.disabled = false;
      logout.disabled = false;
    }
  });

  retryFiles.addEventListener('click', loadFiles);
  deleteDialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = deleteCandidate;
    deleteCandidate = undefined;
    const choice = event.submitter?.value;
    deleteDialog.close(choice ?? 'cancel');
    if (choice !== 'delete' || !file || !activeUser) return;

    const userAtStart = activeUser;
    deletingId = file.id;
    summary.reset();
    deleteStatus.textContent = 'Deleting ' + file.name + '…';
    renderFiles();
    try {
      await request('/api/v1/documents/' + encodeURIComponent(file.id), {
        method: 'DELETE',
        headers: mutationHeaders,
      });
      if (userAtStart !== activeUser) return;
      reports = reports.filter(({ id }) => id !== file.id);
      if (new URL(uploadedInsights.href).searchParams.get('report') === file.id) uploadedInsights.hidden = true;
      deleteStatus.textContent = file.name + ' deleted.';
    } catch (error) {
      if (userAtStart !== activeUser) return;
      if (error.status === 401) return showAccount(null);
      deleteStatus.textContent = error.message;
    } finally {
      deletingId = undefined;
      if (userAtStart === activeUser) {
        renderFiles();
        get('files-title').focus();
        await loadFiles();
      }
    }
  });
  compareButton.addEventListener('click', () => {
    analysis.reset();
    comparison.show(reports.filter(({ id }) => selection.has(id)));
  });
  request('/api/v1/auth/me').then(({ user }) => {
    showAccount(user);
    return loadFiles();
  }).catch((error) => {
    showAccount(null);
    if (error.status !== 401) accountMessage.textContent = 'Could not reach the sign-in service.';
  });
}

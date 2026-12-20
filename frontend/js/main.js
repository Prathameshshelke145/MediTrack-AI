import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/schibsted-grotesk';
import { initWorkspace } from './documents.js';

const checkAgain = document.getElementById('check-again');

async function checkConnection() {
  if (checkAgain.getAttribute('aria-disabled') === 'true') return;

  const status = document.getElementById('connection-status');
  checkAgain.setAttribute('aria-disabled', 'true');
  status.textContent = 'Checking local services…';
  try {
    const response = await fetch('/health', { signal: AbortSignal.timeout(5000) });
    const result = await response.json();
    if (response.ok && result.data?.database === 'connected') {
      status.textContent = 'Local services connected';
    } else if (result.error?.code === 'DATABASE_UNAVAILABLE') {
      status.textContent = 'MongoDB unavailable';
    } else {
      status.textContent = 'Unexpected API response';
    }
  } catch {
    status.textContent = 'Local API unavailable';
  } finally {
    checkAgain.setAttribute('aria-disabled', 'false');
  }
}

const params = new URLSearchParams(location.search);
const showInsights = ['insights', 'samples'].includes(params.get('view')) || params.has('report');
document.getElementById(showInsights ? 'insights-intro' : 'documents-intro').hidden = false;
document.getElementById(showInsights ? 'samples-link' : 'documents-link').setAttribute('aria-current', 'page');
if (showInsights) document.title = 'Report Insights | MediTrack AI';

initWorkspace(showInsights, params.get('report'));
checkAgain.addEventListener('click', checkConnection);
checkConnection();

// Download page wiring: ZIP link, SHA-256 checksum fetch, validation, copy and status.
import { t } from './i18n.js';

const CHECKSUM_RE = /^[0-9a-fA-F]{64}$/;
const ZIP_HREF = './RocketSim-Offline.zip';
const CHECKSUM_HREF = './static/RocketSim-Offline.zip.sha256';
const state = { digest: '', statusKey: '' };

export function validChecksum(text) {
  const match = String(text === null || text === undefined ? '' : text).trim().match(CHECKSUM_RE);
  return match ? match[0] : '';
}

function setStatus(key) {
  state.statusKey = key;
  const el = document.getElementById('checksumStatus');
  if (el && key) el.textContent = t(key);
}

function renderChecksum(digest) {
  const valueEl = document.getElementById('checksumValue');
  const fallbackEl = document.getElementById('checksumFallback');
  if (valueEl) {
    valueEl.textContent = digest;
    valueEl.hidden = !digest;
  }
  if (fallbackEl) fallbackEl.hidden = !!digest;
  setStatus(digest ? 'download.checksum.statusVerified' : 'download.checksum.statusUnavailable');
}

async function loadChecksum() {
  let digest = '';
  try {
    const response = await fetch(CHECKSUM_HREF, { cache: 'no-store' });
    if (!response.ok) throw new Error('checksum-status');
    digest = validChecksum(await response.text());
    if (!digest) throw new Error('checksum-format');
  } catch (err) {
    digest = '';
  }
  state.digest = digest;
  renderChecksum(digest);
}

function selectionCopy(valueEl) {
  try {
    const range = document.createRange();
    range.selectNodeContents(valueEl);
    const selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    return document.execCommand('copy');
  } catch (err) {
    return false;
  }
}

async function copyChecksum() {
  if (!state.digest || !CHECKSUM_RE.test(state.digest)) {
    setStatus('download.checksum.copyFail');
    return;
  }
  let copied = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(state.digest);
      copied = true;
    }
  } catch (err) {
    copied = false;
  }
  if (!copied) {
    const valueEl = document.getElementById('checksumValue');
    if (valueEl) copied = selectionCopy(valueEl);
  }
  setStatus(copied ? 'download.checksum.copyDone' : 'download.checksum.copyFail');
}

function initDownload() {
  const zipBtn = document.getElementById('downloadZipBtn');
  if (zipBtn) zipBtn.setAttribute('href', ZIP_HREF);
  const copyBtn = document.getElementById('checksumCopyBtn');
  if (copyBtn) copyBtn.addEventListener('click', copyChecksum);
  const valueEl = document.getElementById('checksumValue');
  if (valueEl) valueEl.hidden = true;
  const fallbackEl = document.getElementById('checksumFallback');
  if (fallbackEl) fallbackEl.hidden = true;
  if (typeof window !== 'undefined') {
    window.addEventListener('rs:langchange', () => {
      if (state.statusKey) setStatus(state.statusKey);
    });
  }
  loadChecksum();
}

if (typeof document !== 'undefined') initDownload();

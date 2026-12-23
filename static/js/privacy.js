// Storage inventory table for privacy.html. Reads canonical keys and defaults from storage-keys.js.
import { KEYS, DEFAULTS } from './storage-keys.js';
import { t } from './i18n.js';

const SESSION_KEYS = new Set(['quizSession']);

function cell(text) {
  const td = document.createElement('td');
  td.textContent = text;
  return td;
}

function defaultText(name) {
  const value = DEFAULTS[name];
  if (value === null || value === undefined) return '';
  return String(value);
}

export function renderStorageInventory() {
  if (typeof document === 'undefined') return;
  const body = document.getElementById('storageInventoryBody');
  if (!body) return;
  body.textContent = '';
  for (const name of Object.keys(KEYS)) {
    const row = document.createElement('tr');
    row.appendChild(cell(KEYS[name]));
    row.appendChild(cell(t(SESSION_KEYS.has(name) ? 'privacy.type.session' : 'privacy.type.local')));
    row.appendChild(cell(t('privacy.key.' + name)));
    row.appendChild(cell(defaultText(name)));
    body.appendChild(row);
  }
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  renderStorageInventory();
  window.addEventListener('rs:langchange', renderStorageInventory);
}

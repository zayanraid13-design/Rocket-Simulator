// Shell: settings modal, language list, nav disclosure, tabs, hotkeys, live region and audio boot.
import { KEYS, DEFAULTS, readSetting, writeSetting, removeSetting } from './storage-keys.js';
import { Layers } from './modals.js';
import { AudioFX } from './audio.js';
import { LANGUAGES, t, applyI18n, setLang, getLang } from './i18n.js';
import { syncModeGroup, refreshDeviceMode } from './device-mode-modal.js';
import { settingsMarkup } from './settings-view.js';
import { bindLevelSelects } from './curriculum.js';
import { initGlobalShortcuts } from './shortcuts.js';

const rmQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const DISPLAY_KEYS = ['theme', 'hc', 'colorblind', 'dyslexia', 'dyscalculia', 'rm', 'viewMode', 'kbd'];
let audioBooted = false;

function ensureSettingsModal() {
  if (document.getElementById('settingsModal')) return;
  const host = document.createElement('div');
  host.innerHTML = settingsMarkup();
  document.body.appendChild(host.firstElementChild);
}

function resolvedRm(raw) {
  return raw === 'auto' ? (rmQuery && rmQuery.matches ? 'on' : 'off') : raw === 'on' ? 'on' : 'off';
}

function syncControl(name, value) {
  document.querySelectorAll(`[data-setting="${name}"]`).forEach((el) => {
    if (el.type === 'checkbox') el.checked = value === 'on' || value === true;
    else el.value = String(value === null || value === undefined ? '' : value);
  });
  if (name === 'sfxVol') {
    const out = document.getElementById('sfxVolOut');
    if (out) out.textContent = `${Math.round(Number(value) * 100)}%`;
  }
}

function syncLangButtons() {
  const current = getLang();
  document.querySelectorAll('[data-lang-choice]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.getAttribute('data-lang-choice') === current ? 'true' : 'false');
  });
}

function applyDisplay(name, value) {
  const root = document.documentElement;
  if (name === 'theme') root.setAttribute('data-theme', value === 'light' ? 'light' : 'dark');
  else if (name === 'hc') root.setAttribute('data-hc', value === 'on' ? 'on' : 'off');
  else if (name === 'colorblind') root.setAttribute('data-colorblind', value || 'default');
  else if (name === 'dyslexia') root.setAttribute('data-dyslexia', value === 'on' ? 'on' : 'off');
  else if (name === 'dyscalculia') root.setAttribute('data-dyscalculia', value === 'on' ? 'on' : 'off');
  else if (name === 'rm') root.setAttribute('data-rm', resolvedRm(value));
  else if (name === 'viewMode') root.setAttribute('data-view', value === 'focus' ? 'focus' : 'full');
  else if (name === 'kbd') root.setAttribute('data-kbd', value === 'off' ? 'off' : 'on');
}

function applyAllSettings() {
  for (const name of DISPLAY_KEYS) {
    const value = readSetting(name);
    applyDisplay(name, value);
    syncControl(name, value);
  }
  const on = readSetting('sfxOn') === 'on';
  syncControl('sfxOn', on ? 'on' : 'off');
  AudioFX.setEnabled(on);
  const vol = readSetting('sfxVol');
  syncControl('sfxVol', vol);
  AudioFX.setVolume(vol);
  syncLangButtons();
  syncModeGroup(readSetting('deviceMode', null));
}

function fillLangSelects() {
  const header = document.getElementById('langSelect');
  if (!header) return;
  header.innerHTML = LANGUAGES.map((item) => `<option value="${item.code}" lang="${item.code}">${item.name}</option>`).join('');
  header.value = getLang();
}

function setupTabs() {
  const modal = document.getElementById('settingsModal');
  if (!modal) return;
  const tabs = Array.from(modal.querySelectorAll('[role="tab"]'));
  const select = (tab) => {
    tabs.forEach((other) => {
      const active = other === tab;
      other.setAttribute('aria-selected', active ? 'true' : 'false');
      other.tabIndex = active ? 0 : -1;
      const panelEl = modal.querySelector(`#${other.getAttribute('aria-controls')}`);
      if (panelEl) panelEl.hidden = !active;
    });
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (event) => {
      let next = null;
      if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
      else if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
      else if (event.key === 'Home') next = tabs[0];
      else if (event.key === 'End') next = tabs[tabs.length - 1];
      if (!next) return;
      event.preventDefault();
      select(next);
      next.focus();
    });
  });
}

function onLangChoice(code) {
  setLang(code);
  const header = document.getElementById('langSelect');
  if (header) header.value = code;
  syncLangButtons();
  AudioFX.ui();
}

function setupControls() {
  document.querySelectorAll('[data-setting]').forEach((el) => {
    const name = el.getAttribute('data-setting');
    const read = () => (el.type === 'checkbox' ? (el.checked ? 'on' : 'off') : el.value);
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      writeSetting(name, read(), { source: 'shell' });
      if (name === 'sfxVol' || name === 'sfxOn') AudioFX.ui();
    });
  });
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const langBtn = target.closest('[data-lang-choice]');
    if (langBtn && langBtn.closest('#settingsModal')) {
      onLangChoice(langBtn.getAttribute('data-lang-choice') || 'en');
      return;
    }
    const btn = target.closest('[data-mode-choice]');
    if (!btn || !btn.closest('#settingsModal')) return;
    window.dispatchEvent(new CustomEvent('rs:command', { detail: { action: 'setmode', mode: btn.getAttribute('data-mode-choice') } }));
  });
  const reset = document.getElementById('settingsReset');
  if (reset) {
    reset.addEventListener('click', () => {
      for (const name of [...DISPLAY_KEYS, 'sfxOn', 'sfxVol', 'lang', 'deviceMode']) removeSetting(name, { silent: true });
      setLang(DEFAULTS.lang, { persist: true });
      audioBooted = false;
      refreshDeviceMode();
      applyAllSettings();
      if (rmQuery && rmQuery.matches) document.documentElement.setAttribute('data-rm', 'on');
      announce(t('settings.saved'));
    });
  }
}

function openSettings() { Layers.open('settingsModal', document.getElementById('settingsBtn')); }

function setupNav() {
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('primaryNav');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
}

// '#' and Escape stay here; page and global hotkeys live in shortcuts.js.
function setupHotkeys() {
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.documentElement.getAttribute('data-kbd') === 'off') return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('input, select, textarea, [contenteditable="true"]')) return;
    if (event.key === 'Escape') {
      const nav = document.getElementById('primaryNav');
      const toggle = document.getElementById('navToggle');
      if (Layers.top() === null && nav && nav.classList.contains('is-open')) {
        nav.classList.remove('is-open');
        if (toggle) toggle.setAttribute('aria-expanded', 'false');
      }
      return;
    }
    if (event.key === '#') {
      if (Layers.top() !== null) return;
      event.preventDefault();
      openSettings();
    }
  });
}

export function announce(message) {
  const region = document.getElementById('liveRegion');
  if (!region || !message) return;
  region.textContent = '';
  window.setTimeout(() => { region.textContent = message; }, 30);
}

function setupAudioUnlock() {
  if (audioBooted) return;
  audioBooted = true;
  AudioFX.ensure();
  document.addEventListener('visibilitychange', () => (document.hidden ? AudioFX.suspend() : readSetting('sfxOn') === 'on' && AudioFX.ensure()));
}

function setupSettingSync() {
  window.addEventListener('rs:settingchange', (event) => {
    const detail = event.detail || {};
    const name = detail.name;
    if (!name) return;
    if (DISPLAY_KEYS.includes(name)) applyDisplay(name, detail.value);
    if (name === 'sfxOn') AudioFX.setEnabled(detail.value === 'on');
    if (name === 'sfxVol') AudioFX.setVolume(detail.value);
    if (name === 'lang') return;
    syncControl(name, detail.value);
  });
  window.addEventListener('rs:langchange', (event) => {
    const header = document.getElementById('langSelect');
    if (header) header.value = event.detail ? event.detail.lang : getLang();
    syncLangButtons();
    syncModeGroup(readSetting('deviceMode', null));
  });
  window.addEventListener('storage', (event) => {
    if (!event.key) return;
    const entry = Object.entries(KEYS).find(([, key]) => key === event.key);
    if (!entry) return;
    const [name] = entry;
    if (name === 'level') return;
    if (name === 'lang') {
      setLang(readSetting('lang', 'en'), { persist: false });
      return;
    }
    const value = readSetting(name);
    if (DISPLAY_KEYS.includes(name)) applyDisplay(name, value);
    if (name === 'sfxOn') AudioFX.setEnabled(value === 'on');
    if (name === 'sfxVol') AudioFX.setVolume(value);
    syncControl(name, value);
  });
  if (rmQuery) {
    const onChange = () => { if (readSetting('rm') === 'auto') applyDisplay('rm', resolvedRm('auto')); };
    if (rmQuery.addEventListener) rmQuery.addEventListener('change', onChange);
    else if (rmQuery.addListener) rmQuery.addListener(onChange);
  }
}

function setupChrome() {
  const header = document.getElementById('langSelect');
  if (header) header.addEventListener('change', () => {
    setLang(header.value);
    syncLangButtons();
    AudioFX.ui();
  });
  const btn = document.getElementById('settingsBtn');
  if (btn) btn.addEventListener('click', openSettings);
  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
  ['pointerdown', 'keydown'].forEach((type) => document.addEventListener(type, setupAudioUnlock, { once: true, passive: true }));
}

export function applySetting(name, value) { writeSetting(name, value, { source: 'shell-api' }); return value; }

ensureSettingsModal();
fillLangSelects();
applyI18n(document.getElementById('settingsModal'));
setupChrome();
setupNav();
setupTabs();
setupControls();
setupSettingSync();
setupHotkeys();
applyAllSettings();
bindLevelSelects();
initGlobalShortcuts();

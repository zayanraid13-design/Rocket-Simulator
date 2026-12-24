// Central keyboard shortcut registry: global keys, page scopes and the shortcuts modal.
import { Layers } from './modals.js';
import { readSetting, writeSetting } from './storage-keys.js';
import { applyI18n, t } from './i18n.js';
import { LEVELS, setLevel } from './curriculum.js';

const EDITABLE = 'input, select, textarea, [contenteditable=""], [contenteditable="true"]';
const CONTROL = 'button, a, summary, [role="button"], [role="tab"]';
const CHORDS = Object.freeze({ h: '/', p: '/playground.html', m: '/missions.html', q: '/questions.html' });
const GLOBAL = [
  ['?', 'shortcuts.g.list'], ['Escape', 'shortcuts.g.close'],
  ['Alt+1..5', 'shortcuts.g.level'], ['Alt+T', 'shortcuts.g.theme'],
  ['Alt+S', 'shortcuts.g.settings'], ['Alt+E', 'shortcuts.g.equations'],
  ['g h', 'shortcuts.g.home'], ['g p', 'shortcuts.g.playground'], ['g m', 'shortcuts.g.missions'], ['g q', 'shortcuts.g.questions'],
].map(([keys, descriptionKey]) => Object.freeze({ keys, descriptionKey }));
const scopes = new Map();
const parsed = new Map();
let chord = null;
let bound = false;

const byId = (id) => (typeof document === 'undefined' ? null : document.getElementById(id));

function ensureModal() {
  let modal = byId('shortcutsModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.className = 'modal';
  modal.id = 'shortcutsModal';
  modal.hidden = true;
  modal.innerHTML =
    '<div class="modal-backdrop" data-modal-close></div><div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="shortcutsTitle">' +
    '<div class="modal-head"><div><h2 id="shortcutsTitle" data-i18n="shortcuts.title"></h2><p class="modal-sub" data-i18n="shortcuts.hint"></p></div>' +
    '<button type="button" class="icon-btn modal-close" data-modal-close data-i18n-aria="settings.close"><svg class="icon" aria-hidden="true" focusable="false"><use href="/static/icons.svg#ico-close"></use></svg></button></div>' +
    '<div class="modal-body"><dl id="shortcutsList" class="shortcuts-list"></dl></div>' +
    '<div class="modal-foot"><button type="button" class="btn btn-secondary" data-modal-close data-i18n="settings.close"></button></div></div>';
  document.body.appendChild(modal);
  applyI18n(modal);
  return modal;
}

function addGroup(list, titleKey, items) {
  const dt = document.createElement('dt');
  dt.className = 'shortcut-group'; dt.textContent = t(titleKey); list.appendChild(dt);
  for (const item of items) {
    const dd = document.createElement('dd'); dd.className = 'shortcut-row';
    const kbd = document.createElement('kbd'); kbd.className = 'keycap'; kbd.textContent = item.keys;
    const label = document.createElement('span');
    label.textContent = item.descriptionKey ? t(item.descriptionKey) : (item.description || '');
    dd.append(kbd, label); list.appendChild(dd);
  }
}

function renderList() {
  const modal = byId('shortcutsModal');
  const list = modal ? modal.querySelector('#shortcutsList') : null;
  if (!list) return;
  list.replaceChildren(); addGroup(list, 'shortcuts.group.global', GLOBAL);
  for (const [name, items] of scopes.entries()) {
    if (items.length) addGroup(list, name, items.map((b) => ({ keys: b.keys, descriptionKey: b.descriptionKey, description: b.description || '' })));
  }
}

export function openShortcuts() {
  if (typeof document === 'undefined') return;
  const modal = ensureModal();
  renderList(); applyI18n(modal);
  if (!Layers.isOpen('shortcutsModal')) {
    Layers.open('shortcutsModal', document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }
}

export function closeShortcuts(reason = 'programmatic') {
  return typeof document === 'undefined' ? false : Layers.close('shortcutsModal', reason);
}

function toggleShortcuts() {
  if (Layers.isOpen('shortcutsModal')) closeShortcuts('toggle'); else openShortcuts();
}

export function registerShortcuts(scopeName, bindings) {
  const name = String(scopeName || 'shortcuts.group.global');
  const list = Array.isArray(bindings) ? bindings.filter((b) => b && b.keys && typeof b.handler === 'function') : [];
  scopes.set(name, list); renderList();
  return () => { if (scopes.get(name) === list) scopes.delete(name); renderList(); };
}

function normalizeKey(key) {
  const raw = String(key || '');
  const lower = raw.toLowerCase();
  if (raw === ' ' || raw === 'Spacebar' || lower === 'space') return 'space';
  return raw.length === 1 ? lower : lower;
}

// Parses "Shift+H" into { key: "h", shift: true, alt: false, ctrl: false, meta: false }.
function parseBinding(keys) {
  const text = String(keys);
  if (parsed.has(text)) return parsed.get(text);
  const parts = text.split('+').map((part) => part.trim()).filter(Boolean);
  const key = normalizeKey(parts.length ? parts[parts.length - 1] : text);
  const mods = parts.slice(0, -1).map((part) => part.toLowerCase());
  const spec = {
    key,
    shift: mods.includes('shift'),
    alt: mods.includes('alt'),
    ctrl: mods.includes('ctrl') || mods.includes('control'),
    meta: mods.includes('meta') || mods.includes('cmd'),
  };
  parsed.set(text, spec);
  return spec;
}

function eventCombo(event) {
  return {
    key: normalizeKey(event.key),
    shift: !!event.shiftKey,
    alt: !!event.altKey,
    ctrl: !!event.ctrlKey,
    meta: !!event.metaKey,
  };
}

// Exact key and modifier match: Shift+H never matches a bare h binding and vice versa.
function matchKey(keys, event) {
  const spec = parseBinding(keys);
  const combo = eventCombo(event);
  return spec.key === combo.key && spec.shift === combo.shift && spec.alt === combo.alt
    && spec.ctrl === combo.ctrl && spec.meta === combo.meta;
}

function openEquations() {
  const btn = byId('equationsBtn');
  if (btn) { btn.click(); return true; }
  return byId('equationsDrawer') ? Layers.open('equationsDrawer', null) : false;
}

function toggleTheme() {
  const next = readSetting('theme', 'dark') === 'light' ? 'dark' : 'light';
  writeSetting('theme', next, { source: 'shortcuts' });
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', next);
}

function handleAlt(event, code, key) {
  const digit = code && code.startsWith('Digit') ? code.slice(5) : key;
  if (/^[1-5]$/.test(digit)) { event.preventDefault(); setLevel(LEVELS[Number(digit) - 1]); return; }
  const lower = String(key).toLowerCase();
  const isT = code === 'KeyT' || lower === 't';
  const isS = code === 'KeyS' || lower === 's';
  const isE = code === 'KeyE' || lower === 'e';
  if (!isT && !isS && !isE) return;
  event.preventDefault();
  if (isT) toggleTheme();
  else if (isS) { const btn = byId('settingsBtn'); if (btn) btn.click(); else Layers.open('settingsModal', null); }
  else openEquations();
}

function handleScopes(event, target) {
  if (Layers.top() !== null || event.altKey || event.ctrlKey || event.metaKey) return false;
  for (const list of scopes.values()) {
    for (const binding of list) {
      if (!matchKey(binding.keys, event)) continue;
      const named = normalizeKey(event.key);
      if ((named === 'space' || named === 'enter') && target && target.closest(CONTROL)) return false;
      binding.handler(event); event.preventDefault();
      return true;
    }
  }
  return false;
}

function onKeydown(event) {
  if (event.defaultPrevented || typeof document === 'undefined') return;
  const target = event.target instanceof Element ? event.target : null;
  // Form fields own every keystroke: Shift+M, Shift+H and Shift+D never reach global bindings.
  if (target && target.closest(EDITABLE)) return;
  const key = event.key || '';
  if (key === 'Escape') {
    if (Layers.top()) { Layers.closeTop('escape'); return; }
    const nav = byId('primaryNav');
    if (nav && nav.classList.contains('is-open')) {
      nav.classList.remove('is-open');
      const toggle = byId('navToggle');
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
    }
    return;
  }
  if (document.documentElement.getAttribute('data-kbd') === 'off') return;
  if (event.altKey && !event.ctrlKey && !event.metaKey) { handleAlt(event, event.code, key); return; }
  if (event.ctrlKey || event.metaKey) return;
  const lower = key.length === 1 ? key.toLowerCase() : key.toLowerCase();
  if (chord) {
    const pending = chord; chord = null;
    if (!event.shiftKey && Date.now() <= pending.until && Object.prototype.hasOwnProperty.call(CHORDS, lower)) {
      event.preventDefault(); window.location.assign(CHORDS[lower]); return;
    }
  }
  if (key === '?') { event.preventDefault(); toggleShortcuts(); return; }
  if (lower === 'g' && !event.shiftKey && Layers.top() === null) { chord = { until: Date.now() + 1200 }; return; }
  handleScopes(event, target);
}

function onDocumentClick(event) {
  const trigger = event.target instanceof Element ? event.target.closest('[data-open-shortcuts]') : null;
  if (!trigger) return;
  event.preventDefault(); openShortcuts();
}

export function initGlobalShortcuts() {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('click', onDocumentClick);
  window.addEventListener('rs:shortcuts-open', openShortcuts);
  window.addEventListener('rs:langchange', () => {
    const modal = byId('shortcutsModal');
    if (!modal) return;
    applyI18n(modal); renderList();
  });
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initGlobalShortcuts);
  else initGlobalShortcuts();
}

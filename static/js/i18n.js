// Locale registry, translation lookup and the data-i18n* DOM shim. Missing keys fall back to English.
import { readSetting, writeSetting } from './storage-keys.js';
import { LOCALE_TABLES, LANGUAGES, RTL_LOCALES } from './locales-index.js';

const EN = LOCALE_TABLES.en;

export { LANGUAGES };
export const MESSAGES = LOCALE_TABLES;
export const TRANSLATIONS = MESSAGES;

const byCode = new Map(LANGUAGES.map((item) => [item.code, item]));

function interpolate(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

function dirFor(code) {
  return RTL_LOCALES[code] ? 'rtl' : 'ltr';
}

export function languageMeta(code) {
  return byCode.get(code) || byCode.get('en');
}

export function getLang() {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  const attr = root ? root.getAttribute('data-lang') : null;
  if (byCode.has(attr)) return attr;
  const stored = readSetting('lang', 'en');
  return byCode.has(stored) ? stored : 'en';
}

export function english(key, vars) {
  const text = EN[key];
  if (text === undefined) return key;
  return interpolate(text, vars);
}

export function t(key, vars) {
  const lang = getLang();
  const table = MESSAGES[lang] || MESSAGES.en;
  let text = table[key];
  if (text === undefined) text = MESSAGES.en[key];
  if (text === undefined) return key;
  return interpolate(text, vars);
}

export function formatNumber(value, digits = 0, lang = getLang()) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  const locale = lang === 'en' ? 'en-US' : lang;
  try {
    return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  } catch (err) {
    return n.toFixed(digits);
  }
}

export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => {
    el.innerHTML = t(el.getAttribute('data-i18n-html'));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const text = t(el.getAttribute('data-i18n-title'));
    el.setAttribute('title', text);
    if (!el.hasAttribute('data-i18n-aria')) el.setAttribute('aria-label', text);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
  });
}

export const applyTranslations = applyI18n;

export function setLang(code, options = {}) {
  const meta = byCode.has(code) ? byCode.get(code) : byCode.get('en');
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('lang', meta.code);
    root.setAttribute('dir', dirFor(meta.code));
    root.setAttribute('data-lang', meta.code);
    if (options.persist !== false) writeSetting('lang', meta.code, { silent: true });
    applyI18n(document);
  } else if (options.persist !== false) {
    writeSetting('lang', meta.code, { silent: true });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('rs:langchange', { detail: { lang: meta.code } }));
  }
  return meta.code;
}

if (typeof document !== 'undefined') applyI18n(document);

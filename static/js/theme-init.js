// Synchronous-style boot module. Runs before first paint to set theme, density, language and direction.
import { KEYS, DEFAULTS } from './storage-keys.js';

const root = document.documentElement;

function read(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch (err) {
    return fallback;
  }
}

const theme = read(KEYS.theme, DEFAULTS.theme);
const hc = read(KEYS.hc, DEFAULTS.hc) === 'on' ? 'on' : 'off';
let cb = read(KEYS.colorblind, DEFAULTS.colorblind);
if (['default', 'deuteranopia', 'tritanopia', 'monochrome'].indexOf(cb) === -1) cb = 'default';
const dyslexia = read(KEYS.dyslexia, DEFAULTS.dyslexia) === 'on' ? 'on' : 'off';
const dyscalculia = read(KEYS.dyscalculia, DEFAULTS.dyscalculia) === 'on' ? 'on' : 'off';
let rm = read(KEYS.rm, DEFAULTS.rm);
if (rm === 'auto') {
  let reduce = false;
  try {
    reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (err) {
    reduce = false;
  }
  rm = reduce ? 'on' : 'off';
}
if (rm !== 'on') rm = 'off';
const kbd = read(KEYS.kbd, DEFAULTS.kbd) === 'off' ? 'off' : 'on';
const view = read(KEYS.viewMode, DEFAULTS.viewMode) === 'focus' ? 'focus' : 'full';
let level = read(KEYS.level, DEFAULTS.level);
if (['ks3', 'gcse-foundation', 'gcse-higher', 'a-level', 'university'].indexOf(level) === -1) level = DEFAULTS.level;
const SUPPORTED_LANGS = ['en', 'es', 'fr', 'tr', 'el', 'it', 'de', 'pt', 'nl', 'zh', 'pl', 'ru', 'hi', 'ur', 'syl', 'ar', 'id', 'si', 'ga', 'cy'];
let lang = read(KEYS.lang, DEFAULTS.lang);
if (SUPPORTED_LANGS.indexOf(lang) === -1) lang = 'en';
const rtl = lang === 'ar' || lang === 'ur';

root.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
root.setAttribute('data-hc', hc);
root.setAttribute('data-colorblind', cb);
root.setAttribute('data-dyslexia', dyslexia);
root.setAttribute('data-dyscalculia', dyscalculia);
root.setAttribute('data-rm', rm);
root.setAttribute('data-kbd', kbd);
root.setAttribute('data-view', view);
root.setAttribute('data-level', level);
root.setAttribute('data-lang', lang);
root.setAttribute('lang', lang);
root.setAttribute('dir', rtl ? 'rtl' : 'ltr');
root.setAttribute('data-booted', '1');

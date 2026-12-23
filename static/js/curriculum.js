// Curriculum tiers: map parameters, presets, guides, equations and missions to five teaching levels.
import { writeSetting, readSetting, DEFAULTS } from './storage-keys.js';
import { t } from './i18n.js';

export const LEVELS = Object.freeze(['ks3', 'gcse-foundation', 'gcse-higher', 'a-level', 'university']);

const LABEL_KEYS = Object.freeze({
  ks3: 'level.ks3',
  'gcse-foundation': 'level.gcseFoundation',
  'gcse-higher': 'level.gcseHigher',
  'a-level': 'level.aLevel',
  university: 'level.university',
});

// Minimum level for each group; lists are cumulative across tiers.
const TIER_SIDS = Object.freeze({
  ks3: [1, 3, 19, 45],
  'gcse-foundation': [2, 4, 7, 8, 20, 21, 22, 33, 35, 50, 51, 53, 54, 57, 58],
  'gcse-higher': [5, 9, 10, 12, 25, 26, 34, 40, 46, 47, 48, 52, 55],
  'a-level': [6, 11, 13, 14, 15, 16, 36, 37, 38, 41, 43, 49, 56],
  university: [17, 18, 23, 24, 27, 28, 29, 30, 31, 32, 39, 42, 44],
});

const TIER_PRESETS = Object.freeze({
  ks3: ['sounding', 'falcon9'],
  'gcse-foundation': ['electron'],
  'gcse-higher': ['saturnv'],
  'a-level': [],
  university: [],
});

const TIER_GUIDES = Object.freeze({
  ks3: ['sec-dv'],
  'gcse-foundation': ['sec-thrust', 'sec-gravity', 'sec-maxq'],
  'gcse-higher': ['sec-margin', 'sec-elements'],
  'a-level': ['sec-visviva'],
  university: ['sec-quat', 'sec-hohmann'],
});

const TIER_EQUATIONS = Object.freeze({
  ks3: ['tsiolkovsky', 'thrust', 'massFlow', 'isp', 'gravityTurn'],
  'gcse-foundation': ['dynamicPressure', 'mach', 'staging'],
  'gcse-higher': ['visViva', 'orbitEnergy', 'kepler3'],
  'a-level': ['staticMargin', 'hohmann'],
  university: ['heatFlux'],
});

const TIER_MISSIONS = Object.freeze({
  ks3: ['karman_hop'],
  'gcse-foundation': ['max_q_survival'],
  'gcse-higher': ['leo_insertion'],
  'a-level': [],
  university: ['booster_pinpoint'],
});

function buildConfig() {
  const out = {};
  const sids = [];
  const presets = [];
  const guides = [];
  const equations = [];
  const missions = [];
  LEVELS.forEach((level, index) => {
    sids.push(...TIER_SIDS[level]);
    presets.push(...TIER_PRESETS[level]);
    guides.push(...TIER_GUIDES[level]);
    equations.push(...TIER_EQUATIONS[level]);
    missions.push(...TIER_MISSIONS[level]);
    out[level] = Object.freeze({
      level,
      index,
      labelKey: LABEL_KEYS[level],
      params: Object.freeze(sids.slice()),
      sids: Object.freeze(sids.slice()),
      presets: Object.freeze(presets.slice()),
      guides: Object.freeze(guides.slice()),
      equations: Object.freeze(equations.slice()),
      missions: Object.freeze(missions.slice()),
    });
  });
  return out;
}

const CONFIG = Object.freeze(buildConfig());
const DEFAULT_LEVEL = DEFAULTS.level || 'ks3';

export function getLevel() {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  const attr = root ? root.getAttribute('data-level') : null;
  if (LEVELS.includes(attr)) return attr;
  const stored = readSetting('level', DEFAULT_LEVEL);
  return LEVELS.includes(stored) ? stored : DEFAULT_LEVEL;
}

export function getLevelConfig(lvl = getLevel()) {
  return CONFIG[LEVELS.includes(lvl) ? lvl : DEFAULT_LEVEL] || CONFIG.ks3;
}

export function isParamVisible(sid, lvl = getLevel()) {
  const cfg = getLevelConfig(lvl);
  return cfg.sids.includes(Number(sid));
}

function syncSelects(level) {
  if (typeof document === 'undefined') return;
  for (const id of ['globalLevelSelect', 'settingsLevelSelect']) {
    const el = document.getElementById(id);
    if (el && el.value !== level) el.value = level;
  }
}

function fillSelect(select) {
  if (!select || select.dataset.levelBound === '1') return;
  select.dataset.levelBound = '1';
  select.replaceChildren();
  for (const lvl of LEVELS) {
    const opt = document.createElement('option');
    opt.value = lvl;
    opt.setAttribute('data-i18n', LABEL_KEYS[lvl]);
    opt.textContent = t(LABEL_KEYS[lvl]);
    select.appendChild(opt);
  }
  select.addEventListener('change', () => setLevel(select.value));
  select.value = getLevel();
}

export function bindLevelSelects() {
  if (typeof document === 'undefined') return;
  fillSelect(document.getElementById('globalLevelSelect'));
  fillSelect(document.getElementById('settingsLevelSelect'));
}

export function setLevel(lvl) {
  const previous = getLevel();
  const next = LEVELS.includes(lvl) ? lvl : DEFAULT_LEVEL;
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-level', next);
  writeSetting('level', next, { source: 'curriculum', silent: true });
  syncSelects(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('rs:levelchange', { detail: { level: next, previous } }));
  }
  return next;
}

function refreshLabels() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('#globalLevelSelect option, #settingsLevelSelect option').forEach((opt) => {
    if (LABEL_KEYS[opt.value]) opt.textContent = t(LABEL_KEYS[opt.value]);
  });
}

if (typeof document !== 'undefined') {
  bindLevelSelects();
  document.addEventListener('DOMContentLoaded', bindLevelSelects);
  window.addEventListener('rs:levelchange', (event) => {
    syncSelects(event.detail ? event.detail.level : getLevel());
  });
  window.addEventListener('rs:langchange', refreshLabels);
}

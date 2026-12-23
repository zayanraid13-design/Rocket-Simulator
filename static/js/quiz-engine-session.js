// Quiz session storage helpers, SplitMix64 PRNG, FNV-1a signatures and filter normalization.
import { readSetting, writeSetting } from './storage-keys.js';
import { LEVELS, TOPICS, ALL_TOPICS } from './quiz-templates.js';

const MASK64 = (1n << 64n) - 1n;
const GAMMA = 0x9E3779B97F4A7C15n;
const MUL_A = 0xBF58476D1CE4E5B9n;
const MUL_B = 0x94D049BB133111EBn;
const MAX_RECENT = 64;
const MAX_BYTES = 4096;

export function seedHex(seed) {
  return '0x' + (seed & MASK64).toString(16).padStart(16, '0');
}

function randomSeedBig() {
  try {
    const buf = new Uint32Array(2);
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(buf);
      return ((BigInt(buf[0]) << 32n) | BigInt(buf[1])) & MASK64;
    }
  } catch (err) {
    // Falls through to the time based seed.
  }
  const t = BigInt(Date.now() >>> 0);
  const r = BigInt(Math.floor(Math.random() * 0xffffffff) >>> 0);
  return ((t << 32n) | r) & MASK64;
}

export function normalizeSeed(input) {
  if (input === null || input === undefined) return randomSeedBig();
  if (typeof input === 'bigint') return input & MASK64;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return randomSeedBig();
    return BigInt(Math.abs(Math.trunc(input))) & MASK64;
  }
  const text = String(input).trim();
  if (/^0x[0-9a-f]+$/i.test(text)) return (BigInt(text) & MASK64);
  if (/^\d+$/.test(text)) return (BigInt(text) & MASK64);
  return BigInt('0x' + fnv1a64(text));
}

export function makeRng(seed) {
  let state = seed & MASK64;
  return function next() {
    state = (state + GAMMA) & MASK64;
    let z = state;
    z = ((z ^ (z >> 30n)) * MUL_A) & MASK64;
    z = ((z ^ (z >> 27n)) * MUL_B) & MASK64;
    z = (z ^ (z >> 31n)) & MASK64;
    return Number(z >> 11n) / 9007199254740992;
  };
}

export function fnv1a64(text) {
  let hash = 0xcbf29ce484222325n;
  for (const ch of String(text)) {
    hash ^= BigInt(ch.codePointAt(0));
    hash = (hash * 0x100000001b3n) & MASK64;
  }
  return hash.toString(16).padStart(16, '0');
}

export function normalizeFilters(input) {
  const src = input && typeof input === 'object' ? input : {};
  const level = LEVELS.includes(src.level) ? src.level : 'all';
  const topics = level === 'all' ? ALL_TOPICS : TOPICS[level];
  const topic = topics.includes(src.topic) ? src.topic : 'all';
  const diff = Number(src.difficulty);
  const difficulty = [1, 2, 3].includes(diff) ? diff : 1;
  return { level, topic, difficulty };
}

export function createSession(seed) {
  return {
    v: 1,
    seed: seedHex(seed),
    seq: 0,
    attempts: 0,
    correct: 0,
    streak: 0,
    recent: [],
    filters: { level: 'all', topic: 'all', difficulty: 1 },
  };
}

function sanitizeSession(raw) {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (err) {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  if (typeof raw.seed !== 'string' || !/^0x[0-9a-f]{1,16}$/i.test(raw.seed)) return null;
  const countsOk = ['seq', 'attempts', 'correct', 'streak'].every(
    (key) => Number.isInteger(raw[key]) && raw[key] >= 0
  );
  if (!countsOk) return null;
  const recent = Array.isArray(raw.recent)
    ? raw.recent.filter((item) => typeof item === 'string' && /^[0-9a-f]{16}$/i.test(item)).slice(-MAX_RECENT)
    : [];
  return {
    v: 1,
    seed: raw.seed.toLowerCase(),
    seq: raw.seq,
    attempts: raw.attempts,
    correct: Math.min(raw.correct, raw.attempts),
    streak: raw.streak,
    recent,
    filters: normalizeFilters(raw.filters),
  };
}

export function loadSession() {
  return sanitizeSession(readSetting('quizSession', null));
}

export function saveSession(session) {
  const out = { ...session, recent: session.recent.slice(-MAX_RECENT) };
  let text = JSON.stringify(out);
  while (text.length > MAX_BYTES && out.recent.length > 0) {
    out.recent = out.recent.slice(Math.ceil(out.recent.length / 2));
    text = JSON.stringify(out);
  }
  writeSetting('quizSession', out, { silent: true });
  return out;
}

export { MAX_RECENT, MAX_BYTES };

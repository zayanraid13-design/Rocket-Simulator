// DOM-free Monte Carlo helpers: deterministic seeds, normal perturbations and finite statistics.
const MASK64 = (1n << 64n) - 1n;
const GAMMA = 0x9E3779B97F4A7C15n;
const MIX_A = 0xBF58476D1CE4E5B9n;
const MIX_B = 0x94D049BB133111EBn;
const TWO53 = 9007199254740992;

export const NA_LIMIT = -1e8;

export function splitmix64(input) {
  let z = (BigInt(input) + GAMMA) & MASK64;
  z = ((z ^ (z >> 30n)) * MIX_A) & MASK64;
  z = ((z ^ (z >> 27n)) * MIX_B) & MASK64;
  return (z ^ (z >> 31n)) & MASK64;
}

// Chunk c of a run uses splitmix64(baseSeed ^ (c * GAMMA)), matching mc-splitmix.js.
export function chunkSeed(baseSeed, chunkIndex) {
  const base = BigInt(baseSeed) & MASK64;
  const c = BigInt(chunkIndex);
  return splitmix64(base ^ ((c * GAMMA) & MASK64));
}

// Base seed for a contiguous slice starting at run index start so each run keeps run_seed(seed, globalIndex).
export function batchSeed(baseSeed, startIndex) {
  return (BigInt(baseSeed) ^ (BigInt(startIndex) * GAMMA)) & MASK64;
}

function unit(seed, index) {
  const mixed = splitmix64((BigInt(seed) ^ (BigInt(index) * GAMMA)) & MASK64);
  return Number(mixed >> 11n) / TWO53;
}

// Standard normal sample from a seed and stream index, truncated at three sigma.
export function gaussian(seed, index) {
  const u1 = Math.max(unit(seed, index * 2 + 1), 1e-12);
  const u2 = unit(seed, index * 2 + 2);
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(-3, Math.min(3, z));
}

// Pairs [sid, value, ...] -> perturbed copy using per-sid {mode, sigma} dispersion specs.
export function perturbParams(pairs, seed, sigmas) {
  const out = [];
  const list = Array.isArray(pairs) ? pairs : Array.from(pairs || []);
  const base = BigInt(seed) & MASK64;
  for (let i = 0, k = 0; i + 1 < list.length; i += 2, k += 1) {
    const sid = Math.trunc(Number(list[i]));
    const value = Number(list[i + 1]);
    const spec = sigmas && sigmas[sid];
    if (!spec || !Number.isFinite(value) || !Number.isFinite(spec.sigma)) {
      out.push(sid, value);
      continue;
    }
    const z = gaussian(base, k);
    const delta = spec.mode === 'relative' ? value * spec.sigma * z : spec.sigma * z;
    out.push(sid, value + delta);
  }
  return out;
}

export function quantile(sorted, q) {
  const n = sorted.length;
  if (!n) return NaN;
  if (n === 1) return sorted[0];
  const pos = (n - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const frac = pos - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

export function computeStats(rawValues, scale = 1, count) {
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const length = rawValues && typeof rawValues.length === 'number' ? rawValues.length : 0;
  const want = count === undefined ? length : Math.floor(Number(count));
  const total = Number.isFinite(want) ? Math.max(0, Math.min(want, length)) : length;
  const samples = [];
  for (let i = 0; i < total; i += 1) {
    const raw = Number(rawValues[i]);
    if (!Number.isFinite(raw) || raw <= NA_LIMIT) continue;
    const value = raw * k;
    if (Number.isFinite(value)) samples.push(value);
  }
  const sorted = samples.slice().sort((a, b) => a - b);
  const n = sorted.length;
  return {
    total,
    n,
    samples,
    p5: n ? quantile(sorted, 0.05) : NaN,
    p50: n ? quantile(sorted, 0.5) : NaN,
    p95: n ? quantile(sorted, 0.95) : NaN,
    min: n ? sorted[0] : NaN,
    max: n ? sorted[n - 1] : NaN,
  };
}

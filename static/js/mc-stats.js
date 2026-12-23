// Monte Carlo summary statistics over finite metric samples with NA sentinel filtering.
import { formatNumber } from './i18n.js';

const NA_LIMIT = -1e8;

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

export function computeStats(rawValues, scale = 1) {
  const k = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const total = rawValues && typeof rawValues.length === 'number' ? rawValues.length : 0;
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

export function formatStat(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '-';
  const magnitude = Math.abs(n);
  const digits = magnitude >= 100 ? 0 : magnitude >= 1 ? 2 : 4;
  try {
    return formatNumber(n, digits);
  } catch (err) {
    return n.toFixed(digits);
  }
}

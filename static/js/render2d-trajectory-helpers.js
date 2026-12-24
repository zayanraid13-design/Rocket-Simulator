// 2D trajectory geometry helpers: spherical range, axis state and frame-derived downrange metrics.
import { SLOT } from './renderer-contract.js';

export const R_E = 6378137;
export const KM_STEPS = [60, 120, 160, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 4000, 5000, 8000, 10000, 15000, 20000, 40000, 80000];

export function resetAxis() {
  return { maxRange: 0, maxAlt: 0, padDir: null, basis: null, scale: 0 };
}

export function niceKm(valueM, floorKm) {
  const km = Math.max(valueM / 1000, floorKm);
  for (const step of KM_STEPS) {
    if (km <= step) return step * 1000;
  }
  return Math.ceil(km / 1000) * 1000 * 1000;
}

export function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function unit(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : null;
}

// Pad direction comes from the trail start (launch point) or the first real frame, never a +X guess.
export function ensurePadDir(axis, r, trailPoints) {
  if (axis.padDir) return axis.padDir;
  let seed = r;
  const first = trailPoints && trailPoints.length ? trailPoints[0] : null;
  if (first && Number.isFinite(first[0] + first[1] + first[2]) && Math.hypot(first[0], first[1], first[2]) > 1e-6) {
    seed = first;
  }
  const l = Math.hypot(seed[0], seed[1], seed[2]);
  if (l > 1e-6) axis.padDir = unit(seed);
  return axis.padDir;
}

export function rangeAlong(padDir, x, y, z) {
  if (!padDir) return 0;
  const l = Math.hypot(x, y, z);
  if (!(l > 1e-9)) return 0;
  const d = Math.max(-1, Math.min(1, (x * padDir[0] + y * padDir[1] + z * padDir[2]) / l));
  return Math.acos(d) * R_E;
}

// Slot 62 is the authoritative downrange arc from the launch site; geometry is only a fallback.
export function currentRange(frame, padDir, r) {
  const slot = frame[SLOT.range];
  if (Number.isFinite(slot) && slot >= 0) return slot;
  return rangeAlong(padDir, r[0], r[1], r[2]);
}

export function prepareDownrange(axis, frame, trailPoints) {
  const r = [frame[SLOT.rx], frame[SLOT.ry], frame[SLOT.rz]];
  const rl = Math.hypot(r[0], r[1], r[2]);
  const valid = rl > 1e-6;
  const pad = ensurePadDir(axis, r, trailPoints);
  const range = valid ? currentRange(frame, pad, r) : 0;
  const alt = valid ? Math.max(0, rl - R_E) : 0;
  let maxR = range;
  let maxAlt = alt;
  for (const p of trailPoints || []) {
    if (!p || !Number.isFinite(p[0] + p[1] + p[2])) continue;
    const l = Math.hypot(p[0], p[1], p[2]);
    if (!(l > 1e-6)) continue;
    maxR = Math.max(maxR, rangeAlong(pad, p[0], p[1], p[2]));
    maxAlt = Math.max(maxAlt, l - R_E);
  }
  axis.maxRange = niceKm(Math.max(axis.maxRange, maxR * 1.15), 60);
  axis.maxAlt = niceKm(Math.max(axis.maxAlt, maxAlt * 1.15), 120);
  return { r, rl, pad, range, alt };
}

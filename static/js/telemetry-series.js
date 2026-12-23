// Ring-buffer sampling for telemetry charts: chronological oldest-to-newest series with finite guards.
import { SLOT } from './renderer-contract.js';

const G0 = 9.80665;
const MASS_FIXED = 51;
const MAX_POINTS = 400;

export const CHART_SERIES = Object.freeze([
  { key: 'altitude', labelKey: 'charts.altitude', colorKey: 'chart1', digits: 1 },
  { key: 'vrel', labelKey: 'charts.vrel', colorKey: 'chart2', digits: 0 },
  { key: 'q', labelKey: 'charts.q', colorKey: 'chart3', digits: 2 },
  { key: 'gload', labelKey: 'charts.gload', colorKey: 'chart4', digits: 2 },
  { key: 'prop', labelKey: 'charts.prop', colorKey: 'chart1', digits: 3 },
]);

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function readRow(view, base) {
  const t = view[base + SLOT.t];
  if (!finite(t)) return null;
  const alt = view[base + SLOT.alt];
  const mach = view[base + SLOT.mach];
  const sos = view[base + SLOT.sos];
  const q = view[base + SLOT.q];
  const ax = view[base + SLOT.ax];
  const ay = view[base + SLOT.ay];
  const az = view[base + SLOT.az];
  const fixed = view[base + MASS_FIXED];
  let propTotal = 0;
  let propOk = true;
  for (let i = 0; i < 4; i += 1) {
    const p = view[base + SLOT.prop1 + i];
    if (!finite(p)) { propOk = false; break; }
    propTotal += Math.max(0, p);
  }
  const denom = propTotal + (finite(fixed) ? Math.max(0, fixed) : 0);
  return {
    t,
    altitude: finite(alt) ? alt / 1000 : NaN,
    vrel: finite(mach) && finite(sos) ? mach * sos : NaN,
    q: finite(q) ? q / 1000 : NaN,
    gload: finite(ax) && finite(ay) && finite(az) ? Math.hypot(ax, ay, az) / G0 : NaN,
    prop: propOk && finite(fixed) && denom > 0 ? clamp01(propTotal / denom) : NaN,
  };
}

// Read the newest min(head, capacity) frames oldest-to-newest. The bridge reacquires the WASM view.
export function sampleTelemetry(bridge) {
  if (!bridge || typeof bridge.ringWindow !== 'function') return { rows: [], total: 0 };
  let win = null;
  try {
    win = bridge.ringWindow();
  } catch (err) {
    return { rows: [], total: 0 };
  }
  if (!win || !win.view || !(win.count > 0) || !(win.stride >= 64) || !(win.capacity > 0)) {
    return { rows: [], total: 0 };
  }
  const { view, capacity, stride, startSeq, count } = win;
  const step = Math.max(1, Math.ceil(count / MAX_POINTS));
  const rows = [];
  let lastIndex = -1;
  for (let i = 0; i < count; i += 1) {
    if (i % step !== 0 && i !== count - 1) continue;
    if (i === lastIndex) continue;
    lastIndex = i;
    const seq = startSeq + i;
    if (!Number.isFinite(seq) || seq < 0) continue;
    const slotIndex = seq % capacity;
    const base = slotIndex * stride;
    if (base < 0 || base + 64 > view.length) continue;
    const row = readRow(view, base);
    if (row) rows.push(row);
  }
  return { rows, total: count };
}

export { MAX_POINTS };

// 2D trajectory drawing: downrange altitude plot and orbit plane plot. Flat canvas fills only.
import { SLOT } from './renderer-contract.js';
import { t } from './i18n.js';
import { bodyAxis } from './render2d-navball.js';

export const R_E = 6378137;
const PAD_L = 54;
const PAD_R = 16;
const PAD_T = 16;
const PAD_B = 32;
const KM_STEPS = [60, 120, 160, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 4000, 5000, 8000, 10000, 15000, 20000, 40000, 80000];
const EVENT_LABELS = { 1: 'LIFTOFF', 2: 'MAX-Q', 3: 'M1', 4: 'MECO', 5: 'SEP', 6: 'SES', 7: 'SECO', 8: 'APO', 10: 'KARMAN', 11: 'KARMAN', 12: 'TD', 13: 'IMPACT' };
const MONO = '10px ui-monospace, monospace';
const MONO_SM = '9px ui-monospace, monospace';

export function resetAxis() {
  return { maxRange: 0, maxAlt: 0, padDir: null, basis: null, scale: 0 };
}

function niceKm(valueM, floorKm) {
  const km = Math.max(valueM / 1000, floorKm);
  for (const step of KM_STEPS) {
    if (km <= step) return step * 1000;
  }
  return Math.ceil(km / 1000) * 1000 * 1000;
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : null;
}

function arrow(ctx, x, y, dx, dy, len, color) {
  const ex = x + dx * len;
  const ey = y + dy * len;
  const a = Math.atan2(dy, dx);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - 6 * Math.cos(a - 0.42), ey - 6 * Math.sin(a - 0.42));
  ctx.lineTo(ex - 6 * Math.cos(a + 0.42), ey - 6 * Math.sin(a + 0.42));
  ctx.closePath();
  ctx.fill();
}

function drawGlyph(ctx, x, y, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-4, -4);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-4, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDownrange(ctx, w, h, s) {
  const { frame, trail, events, theme, axis } = s;
  const pw = w - PAD_L - PAD_R;
  const ph = h - PAD_T - PAD_B;
  const r = [frame[SLOT.rx], frame[SLOT.ry], frame[SLOT.rz]];
  const rl = Math.hypot(r[0], r[1], r[2]);
  if (!axis.padDir) axis.padDir = unit(r) || [1, 0, 0];
  const pad = axis.padDir;
  const rangeOf = (x, y, z) => {
    const l = Math.hypot(x, y, z) || 1;
    const d = Math.max(-1, Math.min(1, (x * pad[0] + y * pad[1] + z * pad[2]) / l));
    return Math.acos(d) * R_E;
  };
  let maxR = rangeOf(r[0], r[1], r[2]);
  let maxAlt = Math.max(0, rl - R_E);
  for (const p of trail.points) {
    const l = Math.hypot(p[0], p[1], p[2]);
    maxR = Math.max(maxR, rangeOf(p[0], p[1], p[2]));
    maxAlt = Math.max(maxAlt, l - R_E);
  }
  axis.maxRange = niceKm(Math.max(axis.maxRange, maxR * 1.15), 60);
  axis.maxAlt = niceKm(Math.max(axis.maxAlt, maxAlt * 1.15), 120);
  const xOf = (rangeM) => PAD_L + (Math.max(0, rangeM) / axis.maxRange) * pw;
  const yOf = (altM) => PAD_T + ph - (Math.max(0, altM) / axis.maxAlt) * ph;

  ctx.save();
  ctx.fillStyle = theme.field;
  ctx.fillRect(0, 0, w, h);
  const y100 = yOf(100000);
  if (y100 < PAD_T + ph) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = theme.earth;
    ctx.fillRect(PAD_L, y100, pw, PAD_T + ph - y100);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = theme.earthLine;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(PAD_L, y100);
    ctx.lineTo(PAD_L + pw, y100);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = theme.muted;
    ctx.font = MONO;
    ctx.fillText('100 km', PAD_L + 4, y100 - 4);
  }
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(PAD_L + 0.5, PAD_T + 0.5, pw - 1, ph - 1);
  ctx.fillStyle = theme.muted;
  ctx.font = MONO;
  for (const v of [0, axis.maxAlt / 2, axis.maxAlt]) {
    ctx.fillText(`${Math.round(v / 1000)} km`, 4, yOf(v) + 3);
  }
  for (const v of [0, axis.maxRange / 2, axis.maxRange]) {
    const label = `${Math.round(v / 1000)} km`;
    const lw = ctx.measureText(label).width;
    const tx = v === 0 ? xOf(0) + 2 : v === axis.maxRange ? xOf(v) - lw - 2 : xOf(v) - lw / 2;
    ctx.fillText(label, tx, h - 8);
  }
  ctx.fillStyle = theme.accent;
  ctx.fillRect(xOf(0) - 3, yOf(0) - 3, 6, 6);
  if (trail.points.length > 1) {
    ctx.strokeStyle = theme.info;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < trail.points.length; i += 1) {
      const p = trail.points[i];
      const x = xOf(rangeOf(p[0], p[1], p[2]));
      const y = yOf(Math.max(0, Math.hypot(p[0], p[1], p[2]) - R_E));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.font = MONO_SM;
  let labelled = 0;
  for (const ev of events) {
    const label = EVENT_LABELS[ev.code];
    if (!label) continue;
    const alt = Math.hypot(ev.x, ev.y, ev.z) - R_E;
    const range = rangeOf(ev.x, ev.y, ev.z);
    if (alt < 0 || alt > axis.maxAlt || range > axis.maxRange) continue;
    const x = xOf(range);
    const y = yOf(alt);
    ctx.fillStyle = theme.muted;
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    if (labelled < 9) {
      ctx.fillText(label, x + 5, y - 4);
      labelled += 1;
    }
  }
  const v = [frame[SLOT.vx], frame[SLOT.vy], frame[SLOT.vz]];
  const vUp = rl > 0 ? dot(r, v) / rl : 0;
  const speed2 = dot(v, v);
  const vH = Math.sqrt(Math.max(0, speed2 - vUp * vUp));
  const angle = speed2 < 1 ? -Math.PI / 2 : -Math.atan2(vUp, vH);
  drawGlyph(ctx, xOf(Math.min(axis.maxRange, rangeOf(r[0], r[1], r[2]))), yOf(Math.min(axis.maxAlt, Math.max(0, rl - R_E))), angle, theme.accent);
  ctx.restore();
}

function drawPlane(ctx, w, h, s) {
  const { frame, trail, events, theme, axis } = s;
  const cx = w / 2;
  const cy = h / 2;
  const rpx = Math.min(w, h) / 2 - 18;
  const r = [frame[SLOT.rx], frame[SLOT.ry], frame[SLOT.rz]];
  const v = [frame[SLOT.vx], frame[SLOT.vy], frame[SLOT.vz]];
  const rl = Math.hypot(r[0], r[1], r[2]);
  if (!axis.basis && rl > 1000) {
    const e1 = unit(r) || [1, 0, 0];
    let hn = unit(cross(r, v));
    if (!hn) hn = [0, 0, 1];
    const e2 = unit(cross(hn, e1)) || [0, 1, 0];
    axis.basis = { e1, e2 };
  }
  const b = axis.basis || { e1: [1, 0, 0], e2: [0, 1, 0] };
  const apo = frame[SLOT.apo];
  const smaRaw = frame[SLOT.sma];
  const ecc = frame[SLOT.ecc];
  const sma = Number.isFinite(smaRaw) && smaRaw > 0 ? smaRaw : 0;
  const rApo = Number.isFinite(apo) && apo > 0 ? R_E + apo : 0;
  axis.scale = Math.max(axis.scale, 8e6, 1.3 * Math.max(rl, rApo, sma));
  const k = rpx / axis.scale;
  const pxOf = (p) => cx + dot(p, b.e1) * k;
  const pyOf = (p) => cy - dot(p, b.e2) * k;

  ctx.save();
  ctx.fillStyle = theme.field;
  ctx.fillRect(0, 0, w, h);
  const er = Math.max(1, R_E * k);
  ctx.fillStyle = theme.earth;
  ctx.beginPath();
  ctx.arc(cx, cy, er, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.earthLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, er, 0, Math.PI * 2);
  ctx.stroke();
  if (er > 8) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, er, er * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const validOrbit = sma > R_E * 0.5 && ecc >= 0 && ecc < 1;
  if (validOrbit) {
    const aPx = sma * k;
    const bPx = aPx * Math.sqrt(Math.max(0, 1 - ecc * ecc));
    const cPx = aPx * ecc;
    ctx.strokeStyle = theme.muted;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx - cPx, cy, aPx, bPx, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const peX = cx + (aPx - cPx);
    const apX = cx - (aPx + cPx);
    ctx.fillStyle = theme.success;
    if (peX > 0 && peX < w) {
      ctx.fillRect(peX - 3, cy - 3, 6, 6);
      ctx.fillStyle = theme.muted;
      ctx.font = MONO_SM;
      ctx.fillText('Pe', peX + 5, cy - 5);
    }
    ctx.fillStyle = theme.muted;
    if (apX > 0 && apX < w) {
      ctx.fillRect(apX - 3, cy - 3, 6, 6);
      ctx.fillText('Ap', apX + 5, cy - 5);
    }
  } else if (rl > R_E * 1.02) {
    ctx.fillStyle = theme.muted;
    ctx.font = MONO;
    ctx.fillText(t('r.orbit.open'), 10, 18);
  }
  if (trail.points.length > 1) {
    ctx.strokeStyle = theme.info;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < trail.points.length; i += 1) {
      const p = trail.points[i];
      const x = pxOf(p);
      const y = pyOf(p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  void events;
  const vx = dot(v, b.e1);
  const vy = dot(v, b.e2);
  const vmag = Math.hypot(vx, vy);
  const vdx = vmag > 0.5 ? vx / vmag : 1;
  const vdy = vmag > 0.5 ? -vy / vmag : 0;
  const gx = pxOf(r);
  const gy = pyOf(r);
  // Force vectors share one scale; 1.2 times the largest magnitude, floor 1 N.
  const thrust = frame[SLOT.thrust];
  const drag = frame[SLOT.drag];
  const lift = frame[SLOT.lift];
  const maxMag = Math.max(thrust, drag, lift, 1);
  const scalePx = 42 / (1.2 * maxMag);
  const bAxis = bodyAxis(frame, 1, 0, 0);
  const bu = unit([dot(bAxis, b.e1), dot(bAxis, b.e2), 0]) || [vdx, vdy, 0];
  if (thrust > 1) arrow(ctx, gx, gy, bu[0], -bu[1], thrust * scalePx, theme.accent);
  if (drag > 1) arrow(ctx, gx, gy, -vdx, -vdy, drag * scalePx, theme.info);
  if (lift > 1) arrow(ctx, gx, gy, vdy, vdx, lift * scalePx, theme.warning);
  drawGlyph(ctx, gx, gy, Math.atan2(vdy, vdx), theme.accent);
  ctx.restore();
}

export function drawTrajectory(ctx, w, h, view, state) {
  if (view === 'plane') drawPlane(ctx, w, h, state);
  else drawDownrange(ctx, w, h, state);
}

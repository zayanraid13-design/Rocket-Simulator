// Shared renderer contract: telemetry slot map, flags, number formatting, display trail, live region and theme reader.
import { t, formatNumber } from './i18n.js';

export const SLOT = Object.freeze({
  seq: 0, t: 1, flags: 2, stage: 3, throttle: 4, thrust: 5, mdot: 6, mass: 7,
  prop1: 8, prop2: 9, prop3: 10, prop4: 11,
  rx: 12, ry: 13, rz: 14, vx: 15, vy: 16, vz: 17, rex: 18, rey: 19, rez: 20,
  qw: 21, qx: 22, qy: 23, qz: 24, wx: 25, wy: 26, wz: 27,
  lat: 28, lon: 29, alt: 30, q: 31, mach: 32, alpha: 33, beta: 34, rho: 35, temp: 36, pressure: 37, sos: 38,
  drag: 39, lift: 40, gravity: 41, ax: 42, ay: 43, az: 44, heat: 45, tvcPitch: 46, tvcYaw: 47,
  orbitEnergy: 54, orbitHMagnitude: 55, apo: 56, peri: 57, ecc: 58, inc: 59, sma: 60,
  eventSeq: 61, range: 62,
});

export const FLAG = Object.freeze({
  ENGINE: 1, MECO: 2, SEP: 4, LANDED: 8, CRASHED: 16, MAX_Q: 32, SUPERSONIC: 64,
  HEATING: 128, TVC_SAT: 256, GUIDANCE: 512, TERMINAL: 1024,
});

export function flagOn(frame, bit) {
  return (Math.trunc(frame[SLOT.flags]) & bit) !== 0;
}

export function fmt(value, digits = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return formatNumber(n, digits);
}

export function fmtTime(seconds) {
  const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const whole = Math.floor(s);
  const m = Math.floor(whole / 60);
  const r = whole % 60;
  if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(r).padStart(2, '0')}s`;
  return `${s.toFixed(1)}s`;
}

// Display trail: view-only sample of inertial positions, never fed back into the engine.
export class Trail {
  constructor(maxPoints = 1200, minStep = 150) {
    this.maxPoints = maxPoints;
    this.minStep = minStep;
    this.points = [];
  }

  observe(frame) {
    const x = frame[SLOT.rx];
    const y = frame[SLOT.ry];
    const z = frame[SLOT.rz];
    if (!Number.isFinite(x + y + z)) return;
    const last = this.points[this.points.length - 1];
    if (last) {
      const dx = x - last[0];
      const dy = y - last[1];
      const dz = z - last[2];
      if (dx * dx + dy * dy + dz * dz < this.minStep * this.minStep) return;
    }
    this.points.push([x, y, z]);
    if (this.points.length > this.maxPoints) this.points.shift();
  }

  reset() {
    this.points.length = 0;
  }
}

export function liveRegion(host) {
  let el = host.querySelector('.rs-live');
  if (!el) {
    el = document.createElement('div');
    el.className = 'rs-live';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    host.appendChild(el);
  }
  return {
    el,
    say(message) {
      if (!message) return;
      el.textContent = '';
      window.setTimeout(() => { el.textContent = message; }, 30);
    },
  };
}

export function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name) => cs.getPropertyValue(name).trim();
  return {
    bg: v('--bg'), surface: v('--surface'), field: v('--field'), border: v('--border'),
    borderStrong: v('--border-strong'), ink: v('--ink'), muted: v('--muted'), faint: v('--faint'),
    accent: v('--accent'), info: v('--info'), warning: v('--warning'), success: v('--success'),
    danger: v('--danger'), chart1: v('--chart-1'), chart2: v('--chart-2'), chart3: v('--chart-3'), chart4: v('--chart-4'),
    earth: v('--scene-earth'), earthLine: v('--scene-earth-line'), vehicle: v('--scene-vehicle'),
    plume: v('--scene-plume'), heat: v('--scene-heat'), star: v('--scene-star'),
  };
}

// Human sentence for each engine event code, used by the polite live region.
export function eventSentence(row, frame) {
  const time = fmt(row.t, 1);
  const altKm = fmt((frame ? frame[SLOT.alt] : 0) / 1000, 1);
  switch (row.code) {
    case 1: return t('r.live.liftoff', { t: time });
    case 2: return t('r.live.maxq', { q: fmt(row.value, 0), t: time });
    case 3: return t('r.live.mach', { t: time });
    case 4: return t('r.live.meco', { t: time, alt: altKm });
    case 5: return t('r.live.sep', { t: time });
    case 6: return t('r.live.ses', { t: time });
    case 7: return t('r.live.seco', { t: time });
    case 8: return t('r.live.apo', { t: time });
    case 9: return t('r.live.peri', { t: time });
    case 10: return t('r.live.karman', { t: time });
    case 12: return t('r.live.touchdown', { t: time, vv: fmt(row.value, 2) });
    case 13: return t('r.live.crash', { t: time });
    case 15: return t('r.live.cutoff', { t: time });
    case 16: return t('r.live.burn', { t: time });
    default: return '';
  }
}

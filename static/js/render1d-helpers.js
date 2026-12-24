// 1D renderer helpers: layout constants, tape ceiling, readout formatting and derived quantities.
import { SLOT, fmt, fmtTime } from './renderer-contract.js';
import { t } from './i18n.js';

export const R_E = 6378137;
export const G0 = 9.80665;
export const TAPE_TOP = 18;
export const TAPE_BOT = 464;
export const KM_STEPS = [120, 160, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 5000];
export const READOUTS = [
  ['time', 'r.time'], ['alt', 'r.altitude'], ['vs', 'r.vspeed'], ['range', 'r.downrange'], ['mach', 'r.mach'], ['q', 'r.q'],
  ['accel', 'r.accel'], ['heat', 'r.heat'], ['stage', 'r.stage'], ['prop', 'r.prop'], ['thrust', 'r.thrust'], ['drag', 'r.drag'],
];
export const BARS = [['thrust', 'r.thrust'], ['drag', 'r.drag'], ['lift', 'r.lift'], ['weight', 'r.weight']];

export function niceTop(km) {
  if (!Number.isFinite(km) || km <= 0) return 120;
  for (const step of KM_STEPS) {
    if (km <= step) return step;
  }
  return Math.ceil(km / 1000) * 1000;
}

export function verticalSpeed(f) {
  const rl = Math.hypot(f[SLOT.rx], f[SLOT.ry], f[SLOT.rz]) || 1;
  return (f[SLOT.rx] * f[SLOT.vx] + f[SLOT.ry] * f[SLOT.vy] + f[SLOT.rz] * f[SLOT.vz]) / rl;
}

export function altOf(x, y, z) {
  return Math.hypot(x, y, z) - R_E;
}

export function valueText(id, f, st) {
  switch (id) {
    case 'time': return fmtTime(f[SLOT.t]);
    case 'alt': return `${fmt(f[SLOT.alt] / 1000, 2)} km`;
    case 'vs': return `${fmt(verticalSpeed(f), 1)} m/s`;
    case 'range': return `${fmt(f[SLOT.range] / 1000, 1)} km`;
    case 'mach': return fmt(f[SLOT.mach], 2);
    case 'q': return `${fmt(f[SLOT.q] / 1000, 1)} kPa`;
    case 'accel': return `${fmt(Math.hypot(f[SLOT.ax], f[SLOT.ay], f[SLOT.az]) / G0, 2)} g`;
    case 'heat': return `${fmt(f[SLOT.heat] / 1000, 1)} kW/m\u00B2`;
    case 'stage': {
      const idx = Math.trunc(f[SLOT.stage]);
      return idx >= 4 ? '-' : t('r.stage.count', { n: idx + 1 });
    }
    case 'prop': return `${fmt(st.propPct, 0)}%`;
    case 'thrust': return `${fmt(f[SLOT.thrust] / 1000, 1)} kN`;
    case 'drag': return `${fmt(f[SLOT.drag] / 1000, 1)} kN`;
    default: return '-';
  }
}

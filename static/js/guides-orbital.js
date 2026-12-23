// Orbital guide: mounts four closed-form sandboxes and wires the equations drawer trigger.
import { mountWidget, fmt, initGuideLevels } from './guides-common.js';
import { initEquationsDrawer } from './equations-drawer.js';

const MU = 398600.4418;
const R_EARTH = 6378;

function periodS(a) {
  return 2 * Math.PI * Math.sqrt((a * a * a) / MU);
}

export function mountOrbital() {
  mountWidget('obQuat', {
    inputs: [
      { name: 'theta', label: 'guide.ob.thetaLabel', unit: 'deg', min: 0, max: 360, step: 1, value: 90 },
      { name: 'axis', label: 'guide.ob.axis', options: [['x', '+x'], ['y', '+y'], ['z', '+z']], value: 'z' },
    ],
    outputs: [
      { name: 'qw', label: 'guide.ob.out.qw', unit: '' },
      { name: 'qx', label: 'guide.ob.out.qx', unit: '' },
      { name: 'qy', label: 'guide.ob.out.qy', unit: '' },
      { name: 'qz', label: 'guide.ob.out.qz', unit: '' },
      { name: 'qnorm', label: 'guide.ob.out.qnorm', unit: '' },
    ],
    compute: ({ theta, axis }) => {
      const half = (theta * Math.PI) / 360;
      const c = Math.cos(half);
      const s = Math.sin(half);
      const v = axis === 'x' ? [s, 0, 0] : axis === 'y' ? [0, s, 0] : [0, 0, s];
      return {
        qw: fmt(c, 4), qx: fmt(v[0], 4), qy: fmt(v[1], 4), qz: fmt(v[2], 4),
        qnorm: fmt(Math.hypot(c, v[0], v[1], v[2]), 6),
      };
    },
  });

  mountWidget('obElements', {
    inputs: [
      { name: 'peri', label: 'guide.ob.periAlt', unit: 'km', min: 150, max: 2000, step: 5, value: 200 },
      { name: 'apo', label: 'guide.ob.apoAlt', unit: 'km', min: 150, max: 4000, step: 5, value: 400 },
    ],
    outputs: [
      { name: 'a', label: 'guide.ob.out.a', unit: 'km' },
      { name: 'e', label: 'guide.ob.out.e', unit: '' },
      { name: 'periodS', label: 'guide.ob.out.periodS', unit: 's' },
      { name: 'periodMin', label: 'guide.ob.out.periodMin', unit: 'min' },
    ],
    compute: ({ peri, apo }) => {
      const rp = R_EARTH + peri;
      const ra = R_EARTH + Math.max(apo, peri);
      const a = (rp + ra) / 2;
      const T = periodS(a);
      return { a: fmt(a, 0), e: fmt((ra - rp) / (ra + rp), 5), periodS: fmt(T, 1), periodMin: fmt(T / 60, 2) };
    },
  });

  mountWidget('obVisViva', {
    inputs: [{ name: 'alt', label: 'guide.ob.alt', unit: 'km', min: 150, max: 36000, step: 10, value: 200 }],
    outputs: [
      { name: 'r', label: 'guide.ob.out.r', unit: 'km' },
      { name: 'v', label: 'guide.ob.out.v', unit: 'km/s' },
      { name: 'periodS', label: 'guide.ob.out.periodS', unit: 's' },
      { name: 'periodMin', label: 'guide.ob.out.periodMin', unit: 'min' },
      { name: 'eps', label: 'guide.ob.out.eps', unit: 'MJ/kg' },
    ],
    compute: ({ alt }) => {
      const r = R_EARTH + alt;
      const T = periodS(r);
      return {
        r: fmt(r, 0), v: fmt(Math.sqrt(MU / r), 3), periodS: fmt(T, 1),
        periodMin: fmt(T / 60, 2), eps: fmt(-MU / (2 * r), 2),
      };
    },
  });

  mountWidget('obHohmann', {
    inputs: [
      { name: 'alt1', label: 'guide.ob.alt1', unit: 'km', min: 150, max: 2000, step: 10, value: 300 },
      { name: 'alt2', label: 'guide.ob.alt2', unit: 'km', min: 2000, max: 40000, step: 1, value: 35786 },
    ],
    outputs: [
      { name: 'vc1', label: 'guide.ob.out.vc1', unit: 'km/s' },
      { name: 'vc2', label: 'guide.ob.out.vc2', unit: 'km/s' },
      { name: 'at', label: 'guide.ob.out.at', unit: 'km' },
      { name: 'dv1', label: 'guide.ob.out.dv1', unit: 'km/s' },
      { name: 'dv2', label: 'guide.ob.out.dv2', unit: 'km/s' },
      { name: 'total', label: 'guide.ob.out.total', unit: 'km/s' },
      { name: 'th', label: 'guide.ob.out.th', unit: 'h' },
    ],
    compute: ({ alt1, alt2 }) => {
      const r1 = R_EARTH + alt1;
      const r2 = R_EARTH + Math.max(alt2, alt1 + 10);
      const at = (r1 + r2) / 2;
      const vc1 = Math.sqrt(MU / r1);
      const vc2 = Math.sqrt(MU / r2);
      const dv1 = Math.sqrt(MU * (2 / r1 - 1 / at)) - vc1;
      const dv2 = vc2 - Math.sqrt(MU * (2 / r2 - 1 / at));
      return {
        vc1: fmt(vc1, 3), vc2: fmt(vc2, 3), at: fmt(at, 0),
        dv1: fmt(dv1, 3), dv2: fmt(dv2, 3), total: fmt(dv1 + dv2, 3),
        th: fmt((Math.PI * Math.sqrt((at * at * at) / MU)) / 3600, 2),
      };
    },
  });
}

mountOrbital();
initGuideLevels();
initEquationsDrawer('#equationsBtn');

// Rocketry guide: mounts six closed-form sandboxes and wires the equations drawer trigger.
import { t } from './i18n.js';
import { mountWidget, fmt, initGuideLevels } from './guides-common.js';
import { initEquationsDrawer } from './equations-drawer.js';

const G0 = 9.80665;

function staging(p) {
  const m0 = p.pay + 2 * (p.dry + p.prop);
  const single = p.ve * Math.log(m0 / Math.max(p.pay + 2 * p.dry, 1));
  const dv1 = p.ve * Math.log(m0 / Math.max(p.pay + p.dry + p.prop, 1));
  const dv2 = p.ve * Math.log(Math.max(p.pay + p.prop, 1) / Math.max(p.pay, 1));
  return { single, dv1, dv2, total: dv1 + dv2 };
}

function stability(sm) {
  if (sm < 0) return t('guide.rk.unstable');
  if (sm <= 1) return t('guide.rk.marginal');
  return t('guide.rk.stable');
}

export function mountRocketry() {
  mountWidget('rkDeltaV', {
    inputs: [
      { name: 'm0', label: 'guide.rk.m0', unit: 'kg', min: 100, max: 5000, step: 10, value: 550 },
      { name: 'mf', label: 'guide.rk.mf', unit: 'kg', min: 50, max: 3000, step: 5, value: 100 },
      { name: 'isp', label: 'guide.rk.isp', unit: 's', min: 150, max: 450, step: 1, value: 230 },
    ],
    outputs: [
      { name: 've', label: 'guide.rk.out.ve', unit: 'm/s' },
      { name: 'ratio', label: 'guide.rk.out.ratio', unit: '' },
      { name: 'dv', label: 'guide.rk.out.dv', unit: 'm/s' },
    ],
    compute: ({ m0, mf, isp }) => {
      const ve = isp * G0;
      const ratio = mf > 0 ? m0 / mf : 0;
      return { ve: fmt(ve, 2), ratio: fmt(ratio, 2), dv: fmt(ratio > 1 ? ve * Math.log(ratio) : 0, 2) };
    },
  });

  mountWidget('rkStaging', {
    inputs: [
      { name: 'pay', label: 'guide.rk.payload', unit: 'kg', min: 10, max: 1000, step: 5, value: 100 },
      { name: 'dry', label: 'guide.rk.stageDry', unit: 'kg', min: 10, max: 1000, step: 5, value: 100 },
      { name: 'prop', label: 'guide.rk.stageProp', unit: 'kg', min: 50, max: 3000, step: 10, value: 400 },
      { name: 've', label: 'guide.rk.veStaging', unit: 'm/s', min: 1500, max: 4500, step: 10, value: 2800 },
    ],
    outputs: [
      { name: 'single', label: 'guide.rk.out.single', unit: 'm/s' },
      { name: 'two', label: 'guide.rk.out.two', unit: 'm/s' },
      { name: 'd1', label: 'guide.rk.out.d1', unit: 'm/s' },
      { name: 'd2', label: 'guide.rk.out.d2', unit: 'm/s' },
    ],
    bars: [
      { name: 'd1', label: 'guide.rk.out.d1', tone: 'one' },
      { name: 'd2', label: 'guide.rk.out.d2', tone: 'two' },
    ],
    compute: (p) => {
      const s = staging(p);
      return { single: fmt(s.single, 1), two: fmt(s.total, 1), d1: fmt(s.dv1, 2), d2: fmt(s.dv2, 2) };
    },
    after: (root, p) => {
      const s = staging(p);
      const total = s.dv1 + s.dv2 || 1;
      const set = (name, pct) => {
        const bar = root.querySelector(`[data-bar="${name}"]`);
        if (bar) bar.style.inlineSize = `${pct.toFixed(1)}%`;
      };
      set('d1', (100 * s.dv1) / total);
      set('d2', (100 * s.dv2) / total);
    },
  });

  mountWidget('rkThrust', {
    inputs: [
      { name: 'fvac', label: 'guide.rk.fvac', unit: 'N', min: 1000, max: 500000, step: 500, value: 26000 },
      { name: 'isp', label: 'guide.rk.isp', unit: 's', min: 150, max: 450, step: 1, value: 230 },
      { name: 'ae', label: 'guide.rk.ae', unit: 'm²', min: 0.005, max: 2, step: 0.005, value: 0.09 },
      { name: 'pa', label: 'guide.rk.pa', unit: 'Pa', min: 0, max: 101325, step: 25, value: 101325 },
    ],
    outputs: [
      { name: 'mdot', label: 'guide.rk.out.mdot', unit: 'kg/s' },
      { name: 'thrust', label: 'guide.rk.out.thrust', unit: 'N' },
      { name: 'fsl', label: 'guide.rk.out.fsl', unit: 'N' },
      { name: 'f12', label: 'guide.rk.out.f12', unit: 'N' },
    ],
    compute: ({ fvac, isp, ae, pa }) => {
      const ve = isp * G0;
      return {
        mdot: fmt(ve > 0 ? fvac / ve : 0, 2),
        thrust: fmt(Math.max(0, fvac - pa * ae), 1),
        fsl: fmt(Math.max(0, fvac - 101325 * ae), 1),
        f12: fmt(Math.max(0, fvac - 19300 * ae), 1),
      };
    },
  });

  mountWidget('rkMargin', {
    inputs: [
      { name: 'pay', label: 'guide.rk.payload', unit: 'kg', min: 5, max: 200, step: 1, value: 20 },
      { name: 'prop', label: 'guide.rk.prop', unit: 'kg', min: 0, max: 1000, step: 5, value: 450 },
      { name: 'dry', label: 'guide.rk.dry', unit: 'kg', min: 10, max: 500, step: 5, value: 80 },
    ],
    outputs: [
      { name: 'com0', label: 'guide.rk.out.com0', unit: 'm' },
      { name: 'sm0', label: 'guide.rk.out.sm0', unit: 'cal' },
      { name: 'com1', label: 'guide.rk.out.com1', unit: 'm' },
      { name: 'sm1', label: 'guide.rk.out.sm1', unit: 'cal' },
      { name: 'status0', label: 'guide.rk.out.status0', unit: '' },
      { name: 'status1', label: 'guide.rk.out.status1', unit: '' },
    ],
    compute: ({ pay, prop, dry }) => {
      const com0 = (pay * 5.5 + prop * 1.6 + dry * 3.2) / Math.max(pay + prop + dry, 1);
      const com1 = (pay * 5.5 + dry * 3.2) / Math.max(pay + dry, 1);
      const sm0 = (4.1 - com0) / 0.45;
      const sm1 = (4.1 - com1) / 0.45;
      return {
        com0: fmt(com0, 3), sm0: fmt(sm0, 2), com1: fmt(com1, 3), sm1: fmt(sm1, 2),
        status0: stability(sm0), status1: stability(sm1),
      };
    },
  });

  mountWidget('rkGravityTurn', {
    inputs: [
      { name: 'v', label: 'guide.rk.v', unit: 'm/s', min: 50, max: 2000, step: 5, value: 300 },
      { name: 'kick', label: 'guide.rk.kick', unit: 'deg', min: 0, max: 45, step: 0.5, value: 3 },
    ],
    outputs: [
      { name: 'horizontal', label: 'guide.rk.out.horizontal', unit: 'm/s' },
      { name: 'vertical', label: 'guide.rk.out.vertical', unit: 'm/s' },
    ],
    compute: ({ v, kick }) => {
      const rad = (kick * Math.PI) / 180;
      return { horizontal: fmt(v * Math.sin(rad), 2), vertical: fmt(v * Math.cos(rad), 2) };
    },
  });

  mountWidget('rkMaxQ', {
    inputs: [
      { name: 'mach', label: 'guide.rk.mach', unit: '', min: 0.2, max: 5, step: 0.05, value: 1.2 },
      { name: 'rho', label: 'guide.rk.rho', unit: 'kg/m³', min: 0, max: 1.225, step: 0.0001, value: 0.3103 },
      { name: 'a', label: 'guide.rk.a', unit: 'm/s', min: 200, max: 400, step: 0.01, value: 295.07 },
    ],
    outputs: [
      { name: 'vq', label: 'guide.rk.out.vq', unit: 'm/s' },
      { name: 'q', label: 'guide.rk.out.q', unit: 'kPa' },
    ],
    compute: ({ mach, rho, a }) => {
      const v = mach * a;
      return { vq: fmt(v, 2), q: fmt((0.5 * rho * v * v) / 1000, 2) };
    },
  });
}

mountRocketry();
initGuideLevels();
initEquationsDrawer('#equationsBtn');

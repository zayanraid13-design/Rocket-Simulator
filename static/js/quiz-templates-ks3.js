// Numeric quiz templates 1 to 8: KS3 pool (shared into GCSE levels where tagged).
import { rnd, rndInt, num, pack, TOL_REL } from './quiz-templates-util.js';

export const KS3_TEMPLATES = [
  {
    id: 'speed_avg',
    tags: [
      { level: 'ks3', topic: 'motion' },
      { level: 'gcse-foundation', topic: 'motion' },
      { level: 'gcse-higher', topic: 'motion' },
    ],
    generate(rng) {
      const d = rndInt(rng, 60, 900);
      const t = rndInt(rng, 4, 40);
      const v = d / t;
      return pack({ params: { d, t }, unit: 'm/s', tol: TOL_REL, raw: v,
        promptVars: { d: num(d), t: num(t) },
        derive2Vars: { d: num(d), t: num(t) } });
    },
  },
  {
    id: 'distance_from_speed',
    tags: [{ level: 'ks3', topic: 'motion' }],
    generate(rng) {
      const v = rndInt(rng, 20, 400);
      const t = rndInt(rng, 5, 60);
      const d = v * t;
      return pack({ params: { v, t }, unit: 'm', tol: TOL_REL, raw: d,
        promptVars: { v: num(v), t: num(t) },
        derive2Vars: { v: num(v), t: num(t) } });
    },
  },
  {
    id: 'weight_gravity',
    tags: [
      { level: 'ks3', topic: 'forces' },
      { level: 'gcse-foundation', topic: 'forces' },
      { level: 'gcse-higher', topic: 'forces' },
    ],
    generate(rng) {
      const m = rndInt(rng, 10, 2000);
      const w = m * 9.8;
      return pack({ params: { m }, unit: 'N', tol: TOL_REL, raw: w,
        promptVars: { m: num(m) },
        derive2Vars: { m: num(m) } });
    },
  },
  {
    id: 'resultant_force',
    tags: [
      { level: 'ks3', topic: 'forces' },
      { level: 'gcse-foundation', topic: 'forces' },
    ],
    generate(rng) {
      const f2 = rndInt(rng, 5, 60);
      const f1 = f2 + rndInt(rng, 10, 120);
      const net = f1 - f2;
      return pack({ params: { f1, f2 }, unit: 'N', tol: TOL_REL, raw: net,
        promptVars: { f1: num(f1), f2: num(f2) },
        derive2Vars: { f1: num(f1), f2: num(f2) } });
    },
  },
  {
    id: 'kinetic_energy',
    tags: [
      { level: 'ks3', topic: 'energy' },
      { level: 'gcse-foundation', topic: 'energy' },
      { level: 'gcse-higher', topic: 'energy' },
    ],
    generate(rng) {
      const m = rndInt(rng, 2, 500);
      const v = rndInt(rng, 4, 80);
      const ke = 0.5 * m * v * v;
      return pack({ params: { m, v }, unit: 'J', tol: TOL_REL, raw: ke,
        promptVars: { m: num(m), v: num(v) },
        derive2Vars: { m: num(m), v: num(v) } });
    },
  },
  {
    id: 'gpe_calc',
    tags: [{ level: 'ks3', topic: 'energy' }],
    generate(rng) {
      const m = rndInt(rng, 2, 200);
      const h = rndInt(rng, 5, 200);
      const gpe = m * 9.8 * h;
      return pack({ params: { m, h }, unit: 'J', tol: TOL_REL, raw: gpe,
        promptVars: { m: num(m), h: num(h) },
        derive2Vars: { m: num(m), h: num(h) } });
    },
  },
  {
    id: 'ratio_mixture',
    tags: [{ level: 'ks3', topic: 'ratio' }],
    generate(rng) {
      const mt = rndInt(rng, 4, 20) * 100;
      const mp = Math.round(mt * rnd(rng, 0.3, 0.8));
      const fraction = mp / mt;
      return pack({ params: { mp, mt }, unit: '1', tol: TOL_REL, raw: fraction,
        promptVars: { mp: num(mp), mt: num(mt) },
        derive2Vars: { mp: num(mp), mt: num(mt) } });
    },
  },
  {
    id: 'scale_model',
    tags: [{ level: 'ks3', topic: 'ratio' }],
    generate(rng) {
      const s = [20, 25, 40, 50, 100, 200][Math.floor(rng() * 6)];
      const lr = s * rndInt(rng, 2, 18);
      const model = lr / s;
      return pack({ params: { lr, s }, unit: 'm', tol: TOL_REL, raw: model,
        promptVars: { lr: num(lr), s: num(s) },
        derive2Vars: { lr: num(lr), s: num(s) } });
    },
  },
];

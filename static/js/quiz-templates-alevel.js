// Numeric quiz templates 17 to 23: A-Level mechanics, orbits and atmosphere templates.
import { rndInt, pick, num, pack, TOL_REL, tolSf } from './quiz-templates-util.js';

const R_E_KM = 6371;
const MU = 3.986004418e14;
const G0 = 9.80665;
const G = 6.674e-11;
const M_E = 5.972e24;

export const ALEVEL_TEMPLATES = [
  {
    id: 'suvat_displacement',
    tags: [{ level: 'a-level', topic: 'mechanics' }],
    generate(rng) {
      const u = rndInt(rng, 0, 60);
      const a = rndInt(rng, 2, 20);
      const t = rndInt(rng, 2, 20);
      const s = u * t + 0.5 * a * t * t;
      return pack({ params: { u, a, t }, unit: 'm', tol: TOL_REL, raw: s,
        promptVars: { u: num(u), a: num(a), t: num(t) },
        derive2Vars: { u: num(u), a: num(a), t: num(t) } });
    },
  },
  {
    id: 'projectile_range',
    tags: [{ level: 'a-level', topic: 'mechanics' }],
    generate(rng) {
      const v = pick(rng, [25, 30, 35, 40, 45, 50, 60, 70]);
      const theta = pick(rng, [15, 20, 25, 30, 35, 40, 45, 55, 60, 65, 70, 75]);
      const two = 2 * theta;
      const range = (v * v * Math.sin((two * Math.PI) / 180)) / G0;
      return pack({ params: { v, theta }, unit: 'm', tol: TOL_REL, raw: range,
        promptVars: { v: num(v), theta: num(theta) },
        derive2Vars: { v: num(v), two: num(two) } });
    },
  },
  {
    id: 'circular_orbit_speed',
    tags: [{ level: 'a-level', topic: 'orbits' }],
    generate(rng) {
      const h = rndInt(rng, 250, 900);
      const r = (R_E_KM + h) * 1000;
      const v = Math.sqrt(MU / r);
      return pack({ params: { h }, unit: 'm/s', tol: tolSf(4), raw: v,
        promptVars: { h: num(h) },
        derive2Vars: { r: num(r) } });
    },
  },
  {
    id: 'gravity_force',
    tags: [{ level: 'a-level', topic: 'orbits' }],
    generate(rng) {
      const h = rndInt(rng, 200, 1200);
      const m = rndInt(rng, 100, 5000);
      const r = (R_E_KM + h) * 1000;
      const f = (G * M_E * m) / (r * r);
      return pack({ params: { h, m }, unit: 'N', tol: tolSf(3), raw: f,
        promptVars: { m: num(m), h: num(h) },
        derive2Vars: { r: num(r), m: num(m) } });
    },
  },
  {
    id: 'hohmann_delta_v',
    tags: [
      { level: 'a-level', topic: 'orbits' },
      { level: 'university', topic: 'orbits' },
    ],
    generate(rng) {
      const h1 = rndInt(rng, 250, 500);
      const h2 = h1 + pick(rng, [400, 600, 800, 1000, 1500]);
      const r1 = (R_E_KM + h1) * 1000;
      const r2 = (R_E_KM + h2) * 1000;
      const dv1 = Math.sqrt(MU / r1) * (Math.sqrt((2 * r2) / (r1 + r2)) - 1);
      const dv2 = Math.sqrt(MU / r2) * (1 - Math.sqrt((2 * r1) / (r1 + r2)));
      const total = dv1 + dv2;
      return pack({ params: { h1, h2 }, unit: 'm/s', tol: tolSf(4), raw: total,
        promptVars: { h1: num(h1), h2: num(h2) },
        derive2Vars: { dv1: num(dv1), dv2: num(dv2) } });
    },
  },
  {
    id: 'kepler_period',
    tags: [
      { level: 'a-level', topic: 'orbits' },
      { level: 'university', topic: 'orbits' },
    ],
    generate(rng) {
      const a = rndInt(rng, 6800, 42000);
      const am = a * 1000;
      const t = 2 * Math.PI * Math.sqrt((am * am * am) / MU);
      return pack({ params: { a }, unit: 's', tol: tolSf(4), raw: t,
        promptVars: { a: num(a) },
        derive2Vars: { am: num(am) } });
    },
  },
  {
    id: 'us76_scale_height',
    tags: [
      { level: 'a-level', topic: 'atmosphere' },
      { level: 'university', topic: 'atmosphere' },
    ],
    generate(rng) {
      const h = rndInt(rng, 1000, 12000);
      const p = 101325 * Math.exp(-h / 8500);
      return pack({ params: { h }, unit: 'Pa', tol: tolSf(3), raw: p,
        promptVars: { h: num(h) },
        derive2Vars: { h: num(h) } });
    },
  },
];

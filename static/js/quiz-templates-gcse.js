// Numeric quiz templates 9 to 16: GCSE Foundation and GCSE Higher pool templates.
import { rndInt, pick, num, pack, TOL_REL, tolSf } from './quiz-templates-util.js';

const R_E_KG = 6371;
const MU = 3.986004418e14;

export const GCSE_TEMPLATES = [
  {
    id: 'thrust_force',
    tags: [
      { level: 'gcse-foundation', topic: 'forces' },
      { level: 'gcse-foundation', topic: 'rocket' },
      { level: 'gcse-higher', topic: 'forces' },
    ],
    generate(rng) {
      const mdot = rndInt(rng, 5, 320);
      const ve = rndInt(rng, 15, 34) * 100;
      const f = mdot * ve;
      return pack({ params: { mdot, ve }, unit: 'N', tol: TOL_REL, raw: f,
        promptVars: { mdot: num(mdot), ve: num(ve) },
        derive2Vars: { mdot: num(mdot), ve: num(ve) } });
    },
  },
  {
    id: 'work_done',
    tags: [{ level: 'gcse-foundation', topic: 'energy' }],
    generate(rng) {
      const f = rndInt(rng, 50, 5000);
      const d = rndInt(rng, 2, 120);
      const w = f * d;
      return pack({ params: { f, d }, unit: 'J', tol: TOL_REL, raw: w,
        promptVars: { f: num(f), d: num(d) },
        derive2Vars: { f: num(f), d: num(d) } });
    },
  },
  {
    id: 'unit_speed_convert',
    tags: [{ level: 'gcse-foundation', topic: 'motion' }],
    generate(rng) {
      const kmh = rndInt(rng, 36, 360);
      const v = kmh / 3.6;
      return pack({ params: { kmh }, unit: 'm/s', tol: TOL_REL, raw: v,
        promptVars: { v: num(kmh) },
        derive2Vars: { v: num(kmh) } });
    },
  },
  {
    id: 'pressure_force_area',
    tags: [{ level: 'gcse-foundation', topic: 'forces' }],
    generate(rng) {
      const a = pick(rng, [0.02, 0.05, 0.1, 0.2, 0.25, 0.4, 0.5]);
      const f = rndInt(rng, 100, 9000);
      const p = f / a;
      return pack({ params: { f, a }, unit: 'Pa', tol: TOL_REL, raw: p,
        promptVars: { f: num(f), a: num(a) },
        derive2Vars: { f: num(f), a: num(a) } });
    },
  },
  {
    id: 'suvat_velocity',
    tags: [{ level: 'gcse-higher', topic: 'motion' }],
    generate(rng) {
      const u = rndInt(rng, 0, 80);
      const a = rndInt(rng, 2, 25);
      const t = rndInt(rng, 2, 30);
      const v = u + a * t;
      return pack({ params: { u, a, t }, unit: 'm/s', tol: TOL_REL, raw: v,
        promptVars: { u: num(u), a: num(a), t: num(t) },
        derive2Vars: { u: num(u), a: num(a), t: num(t) } });
    },
  },
  {
    id: 'momentum_collision',
    tags: [{ level: 'gcse-higher', topic: 'forces' }],
    generate(rng) {
      const m = rndInt(rng, 50, 5000);
      const v = rndInt(rng, 3, 90);
      const p = m * v;
      return pack({ params: { m, v }, unit: 'kg*m/s', tol: TOL_REL, raw: p,
        promptVars: { m: num(m), v: num(v) },
        derive2Vars: { m: num(m), v: num(v) } });
    },
  },
  {
    id: 'power_energy_time',
    tags: [{ level: 'gcse-higher', topic: 'energy' }],
    generate(rng) {
      const e = rndInt(rng, 500, 90000);
      const t = rndInt(rng, 2, 60);
      const p = e / t;
      return pack({ params: { e, t }, unit: 'W', tol: TOL_REL, raw: p,
        promptVars: { e: num(e), t: num(t) },
        derive2Vars: { e: num(e), t: num(t) } });
    },
  },
  {
    id: 'orbital_period',
    tags: [
      { level: 'gcse-higher', topic: 'orbits' },
      { level: 'a-level', topic: 'orbits' },
    ],
    generate(rng) {
      const h = rndInt(rng, 200, 1200);
      const r = (R_E_KG + h) * 1000;
      const t = 2 * Math.PI * Math.sqrt((r * r * r) / MU);
      return pack({ params: { h }, unit: 's', tol: tolSf(3), raw: t,
        promptVars: { h: num(h) },
        derive2Vars: { r: num(r) } });
    },
  },
];

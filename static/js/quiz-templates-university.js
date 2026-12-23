// Numeric quiz templates 24 to 32: university propulsion, orbits, atmosphere and stability.
import { rnd, rndInt, pick, num, pack, TOL_REL, tolSf } from './quiz-templates-util.js';

const R_E_M = 6371000;
const MU = 3.986004418e14;
const G0 = 9.80665;
const J2 = 1.08263e-3;

export const UNIVERSITY_TEMPLATES = [
  {
    id: 'tsiolkovsky_dv',
    tags: [
      { level: 'a-level', topic: 'rocket' },
      { level: 'university', topic: 'propulsion' },
    ],
    generate(rng) {
      const isp = pick(rng, [220, 250, 280, 311, 340, 380, 420, 450]);
      const mf = rndInt(rng, 800, 8000);
      const m0 = Math.round(mf * rnd(rng, 2.2, 6));
      const dv = isp * G0 * Math.log(m0 / mf);
      return pack({ params: { isp, m0, mf }, unit: 'm/s', tol: tolSf(4), raw: dv,
        promptVars: { isp: num(isp), m0: num(m0), mf: num(mf) },
        derive2Vars: { isp: num(isp), m0: num(m0), mf: num(mf) } });
    },
  },
  {
    id: 'staging_dv',
    tags: [{ level: 'university', topic: 'propulsion' }],
    generate(rng) {
      const i1 = pick(rng, [240, 260, 280, 300]);
      const i2 = pick(rng, [320, 340, 360, 380, 420]);
      const r1 = pick(rng, [3, 4, 5, 6]);
      const r2 = pick(rng, [2.5, 3, 3.5, 4, 5]);
      const dv = G0 * (i1 * Math.log(r1) + i2 * Math.log(r2));
      return pack({ params: { i1, i2, r1, r2 }, unit: 'm/s', tol: tolSf(4), raw: dv,
        promptVars: { i1: num(i1), i2: num(i2), r1: num(r1), r2: num(r2) },
        derive2Vars: { i1: num(i1), i2: num(i2), r1: num(r1), r2: num(r2) } });
    },
  },
  {
    id: 'isp_mass_flow',
    tags: [{ level: 'university', topic: 'propulsion' }],
    generate(rng) {
      const f = pick(rng, [120000, 180000, 260000, 420000, 760000, 1000000]);
      const isp = pick(rng, [280, 300, 320, 340, 360, 380]);
      const mdot = f / (isp * G0);
      return pack({ params: { f, isp }, unit: 'kg/s', tol: tolSf(4), raw: mdot,
        promptVars: { f: num(f), isp: num(isp) },
        derive2Vars: { f: num(f), isp: num(isp) } });
    },
  },
  {
    id: 'vis_viva_speed',
    tags: [{ level: 'university', topic: 'orbits' }],
    generate(rng) {
      const rkm = rndInt(rng, 6600, 7200);
      const akm = rkm + pick(rng, [200, 400, 600, 1000, 1500]);
      const rm = rkm * 1000;
      const am = akm * 1000;
      const v = Math.sqrt(MU * (2 / rm - 1 / am));
      return pack({ params: { rkm, akm }, unit: 'm/s', tol: tolSf(4), raw: v,
        promptVars: { r: num(rkm), a: num(akm) },
        derive2Vars: { rm: num(rm), am: num(am) } });
    },
  },
  {
    id: 'static_margin',
    tags: [{ level: 'university', topic: 'stability' }],
    generate(rng) {
      const xcop = rndInt(rng, 360, 450) / 100;
      const xcom = rndInt(rng, 140, 330) / 100;
      const d = pick(rng, [0.3, 0.4, 0.45, 0.5, 0.6]);
      const sm = (xcop - xcom) / d;
      return pack({ params: { xcop, xcom, d }, unit: '1', tol: TOL_REL, raw: sm,
        promptVars: { xcop: num(xcop), xcom: num(xcom), d: num(d) },
        derive2Vars: { xcop: num(xcop), xcom: num(xcom), d: num(d) } });
    },
  },
  {
    id: 'quaternion_rotation',
    tags: [{ level: 'university', topic: 'stability' }],
    generate(rng) {
      const theta = pick(rng, [30, 45, 60, 90, 120, 135, 150]);
      const half = theta / 2;
      const w = Math.cos(((theta / 2) * Math.PI) / 180);
      return pack({ params: { theta }, unit: '1', tol: TOL_REL, raw: w,
        promptVars: { theta: num(theta) },
        derive2Vars: { theta: num(theta), half: num(half) } });
    },
  },
  {
    id: 'heat_flux',
    tags: [{ level: 'university', topic: 'atmosphere' }],
    generate(rng) {
      const rho = pick(rng, [0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.6]);
      const v = pick(rng, [1500, 2000, 2500, 3000, 4000, 5500, 7000]);
      const qdot = 1.83e-4 * Math.sqrt(rho) * v * v * v;
      return pack({ params: { rho, v }, unit: 'W/m^2', tol: tolSf(3), raw: qdot,
        promptVars: { rho: num(rho), v: num(v) },
        derive2Vars: { rho: num(rho), v: num(v) } });
    },
  },
  {
    id: 'j2_nodal_rate',
    tags: [{ level: 'university', topic: 'orbits' }],
    generate(rng) {
      const h = rndInt(rng, 300, 900);
      const inc = pick(rng, [28.5, 35, 45, 51.6, 60, 65, 75, 98]);
      const r = (6371 + h) * 1000;
      const n = Math.sqrt(MU / (r * r * r));
      const rate = -1.5 * J2 * n * (R_E_M / r) * (R_E_M / r) * Math.cos((inc * Math.PI) / 180);
      return pack({ params: { h, inc }, unit: 'rad/s', tol: tolSf(3), raw: rate,
        promptVars: { h: num(h), i: num(inc) },
        derive2Vars: { r: num(r), i: num(inc) } });
    },
  },
  {
    id: 'nozzle_thrust',
    tags: [{ level: 'university', topic: 'propulsion' }],
    generate(rng) {
      const fvac = rndInt(rng, 400, 900) * 100;
      const ae = pick(rng, [0.05, 0.08, 0.1, 0.15, 0.2, 0.25]);
      const pa = pick(rng, [5000, 10000, 15000, 20000, 30000, 40000, 65000]);
      const f = fvac - pa * ae;
      return pack({ params: { fvac, ae, pa }, unit: 'N', tol: TOL_REL, raw: f,
        promptVars: { fvac: num(fvac), ae: num(ae), pa: num(pa) },
        derive2Vars: { fvac: num(fvac), ae: num(ae), pa: num(pa) } });
    },
  },
];

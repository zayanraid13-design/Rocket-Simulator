// Pure telemetry grading: streaming accumulator, live criteria states, R25 landing metrics and mission scores.
// No physics lives here. Orbital missions grade cutoff elements; suborbital and recovery missions use their own rules.
import { SLOT } from './renderer-contract.js';
const G0 = 9.80665; const RE = 6378137;
const F_WGS84 = 1 / 298.257223563;
const E2 = F_WGS84 * (2 - F_WGS84);
const OMEGA_E = 7.2921150e-5; const NA_LIMIT = -1e8; const RAD2DEG = 180 / Math.PI;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.sqrt(dot(a, a));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
function rotZ(angle, v) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}
function geodeticToEcef(latDeg, lonDeg, alt) {
  const lat = latDeg / RAD2DEG;
  const lon = lonDeg / RAD2DEG;
  const sl = Math.sin(lat);
  const cl = Math.cos(lat);
  const n = RE / Math.sqrt(1 - E2 * sl * sl);
  return [(n + alt) * cl * Math.cos(lon), (n + alt) * cl * Math.sin(lon), (n * (1 - E2) + alt) * sl];
}
// R25 and R6 landing metrics at frame f. Returns miss distance (m), v_v, v_h (m/s) and tilt (deg).
export function landingMetrics(f, ctx) {
  const t = f[SLOT.t];
  const theta = OMEGA_E * t;
  const rE = rotZ(-theta, [f[SLOT.rx], f[SLOT.ry], f[SLOT.rz]]);
  const vRot = rotZ(-theta, [f[SLOT.vx], f[SLOT.vy], f[SLOT.vz]]);
  const vE = [vRot[0] + OMEGA_E * rE[1], vRot[1] - OMEGA_E * rE[0], vRot[2]];
  const upRaw = [rE[0], rE[1], rE[2] / (1 - E2)];
  const upE = scale(upRaw, 1 / norm(upRaw));
  const vv = dot(vE, upE);
  const vh = norm(sub(vE, scale(upE, vv)));
  const lat = ctx.lat / RAD2DEG;
  const lon = ctx.lon / RAD2DEG;
  const upPad = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const dr = sub(rE, geodeticToEcef(ctx.lat, ctx.lon, ctx.padAlt));
  const miss = norm(sub(dr, scale(upPad, dot(dr, upPad))));
  const qw = f[SLOT.qw];
  const qx = f[SLOT.qx];
  const qy = f[SLOT.qy];
  const qz = f[SLOT.qz];
  // R(q) e_x, the body +X axis in inertial coordinates.
  const bx = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qw * qz), 2 * (qx * qz - qw * qy)];
  const upI = rotZ(theta, upE);
  const tilt = Math.acos(Math.min(1, Math.max(-1, dot(bx, upI)))) * RAD2DEG;
  return { miss, vv, vh, tilt };
}
function evalSuborbital(mission, st, done) {
  const out = {};
  if (mission.id === 'karman_hop') {
    const rawApo = st.last ? st.last[SLOT.apo] : NaN;
    const apo = Number.isFinite(rawApo) && rawApo > NA_LIMIT ? rawApo : null;
    const liveState = (ok, bad) => (bad ? 'notmet' : (done ? (ok ? 'met' : 'notmet') : (ok ? 'met' : 'pending')));
    out['karman.apo'] = { value: apo, state: liveState(apo !== null && apo >= 100000, false) };
    out['karman.maxn'] = { value: st.maxN, state: liveState(st.maxN <= 6, st.maxN > 6) };
  } else if (mission.id === 'max_q_survival') {
    const alive = st.reached50 && !st.crashed;
    const aliveState = st.crashed ? 'notmet' : (alive ? 'met' : (done ? 'notmet' : 'pending'));
    const qState = st.maxQ > 35000 ? 'notmet' : (done ? (st.maxQ <= 35000 ? 'met' : 'notmet') : 'pending');
    const aState = st.maxAlpha > 5 ? 'notmet' : (done ? (st.maxAlpha <= 5 ? 'met' : 'notmet') : 'pending');
    out['maxq.alt'] = { value: st.maxAlt, state: aliveState };
    out['maxq.q'] = { value: st.maxQ, state: qState };
    out['maxq.alpha'] = { value: st.maxAlpha, state: aState };
  }
  return out;
}
function leoRows(st, done) {
  const out = {};
  const f = st.seco;
  if (f) {
    const peri = f[SLOT.peri];
    const apo = f[SLOT.apo];
    const ecc = f[SLOT.ecc];
    const prop = f[SLOT.prop1] + f[SLOT.prop2] + f[SLOT.prop3];
    const bad = (Math.trunc(f[SLOT.flags]) & 16) !== 0;
    out['leo.peri'] = { value: peri, state: peri >= 180000 ? 'met' : 'notmet' };
    out['leo.apo'] = { value: apo, state: apo <= 250000 ? 'met' : 'notmet' };
    out['leo.ecc'] = { value: ecc, state: ecc < 0.01 ? 'met' : 'notmet' };
    out['leo.prop'] = { value: prop, state: prop > 0 ? 'met' : 'notmet' };
    out['leo.alive'] = { value: bad ? 0 : 1, state: bad ? 'notmet' : 'met' };
    return out;
  }
  const state = done ? 'notmet' : 'pending';
  for (const id of ['leo.peri', 'leo.apo', 'leo.ecc', 'leo.prop']) out[id] = { value: null, state };
  out['leo.alive'] = { value: done ? 0 : null, state };
  return out;
}
function recoverySnapshot(st, ctx, done) {
  const contact = (st.touchCode === 12 || st.touchCode === 13) && !!st.prev;
  const crashed = st.touchCode === 13 || st.crashed;
  const settled = contact || crashed || done;
  const frame = contact ? st.prev : st.last;
  const lm = frame ? landingMetrics(frame, ctx) : null;
  const vtd = contact && lm ? Math.abs(lm.vv) : null;
  return { contact, crashed, settled, lm, vtd };
}
function recoveryRows(st, ctx, done) {
  const { contact, settled, lm, vtd } = recoverySnapshot(st, ctx, done);
  const out = {};
  out['booster.mecoalt'] = {
    value: st.maxAlt,
    state: st.maxAlt >= 65000 ? 'met' : (settled ? 'notmet' : 'pending'),
  };
  out['booster.burn'] = {
    value: st.landingBurn ? 1 : 0,
    state: st.landingBurn ? 'met' : (settled ? 'notmet' : 'pending'),
  };
  const vtdState = contact && lm ? (vtd <= 15 ? 'met' : 'notmet') : (settled ? 'notmet' : 'pending');
  out['booster.vtd'] = { value: contact && lm ? vtd : null, state: vtdState };
  return out;
}
export function createAccumulator(mission, params) {
  const ctx = {
    initialProp: params[1] + params[7] + params[13],
    s1Prop: params[1],
    lat: params[50],
    lon: params[51],
    padAlt: params[52],
    target: params[48],
  };
  const st = {
    last: null, prev: null, maxN: 0, maxQ: 0, maxAlt: 0,
    maxAlpha: 0, reached50: false, crashed: false, terminal: false,
    seco: null, touchCode: 0, tEnd: 0, landingBurn: false,
  };
  function push(frame) {
    if (!frame) return;
    if (st.last) {
      if (!st.prev) st.prev = new Float64Array(64);
      st.prev.set(st.last);
    }
    if (!st.last) st.last = new Float64Array(64);
    st.last.set(frame);
    const f = st.last;
    const alt = f[SLOT.alt];
    const t = f[SLOT.t];
    const flags = Math.trunc(f[SLOT.flags]);
    st.tEnd = t;
    if (alt > st.maxAlt) st.maxAlt = alt;
    if (alt >= 50000) st.reached50 = true;
    const n = Math.hypot(f[SLOT.ax], f[SLOT.ay], f[SLOT.az]) / G0;
    if (Number.isFinite(n) && n > st.maxN) st.maxN = n;
    if (f[SLOT.q] > st.maxQ) st.maxQ = f[SLOT.q];
    if (alt < 50000 && t >= 0.5) {
      const a = Math.abs(f[SLOT.alpha]) * RAD2DEG;
      if (a > st.maxAlpha) st.maxAlpha = a;
    }
    if (flags & 16) st.crashed = true;
    if (flags & 1024) st.terminal = true;
  }
  function onEvents(events) {
    if (!Array.isArray(events)) return;
    for (const ev of events) {
      if (ev.code === 7 && !st.seco && st.last) st.seco = new Float64Array(st.last);
      if (ev.code === 16) st.landingBurn = true;
      if (ev.code === 12) st.touchCode = 12;
      if (ev.code === 13) st.touchCode = 13;
    }
  }
  function evalMap(done) {
    if (mission.kind === 'orbital') return leoRows(st, done);
    if (mission.kind === 'recovery') return recoveryRows(st, ctx, done);
    return evalSuborbital(mission, st, done);
  }
  function rows(done = false) {
    const map = evalMap(done);
    return mission.criteria.map((c) => Object.assign({}, c, map[c.id] || { value: null, state: 'pending' }));
  }
  function live() {
    const f = st.last;
    if (!f) return null;
    return {
      t: f[SLOT.t],
      alt: f[SLOT.alt],
      speed: Math.hypot(f[SLOT.vx], f[SLOT.vy], f[SLOT.vz]),
      mach: f[SLOT.mach],
      q: f[SLOT.q],
      maxN: st.maxN,
      prop: f[SLOT.prop1] + f[SLOT.prop2] + f[SLOT.prop3],
      stage: f[SLOT.stage],
    };
  }
  function suborbitalResult() {
    const metrics = {};
    let pass = false;
    let score = 0;
    if (mission.id === 'karman_hop') {
      const rawApo = st.last ? st.last[SLOT.apo] : NaN;
      const apo = Number.isFinite(rawApo) && rawApo > NA_LIMIT ? rawApo : null;
      const maxN = st.maxN;
      pass = apo !== null && apo >= 100000 && maxN <= 6;
      score = 50 * clamp01(((apo === null ? NA_LIMIT : apo) - 100000) / 50000) + 50 * clamp01((6 - maxN) / 3);
      metrics.apoapsis_alt_m = apo;
      metrics.max_n = maxN;
    } else if (mission.id === 'max_q_survival') {
      pass = st.reached50 && !st.crashed && st.maxQ <= 35000 && st.maxAlpha <= 5;
      score = 40 * clamp01((35000 - st.maxQ) / 35000) + 30 * clamp01((5 - st.maxAlpha) / 5)
        + 30 * clamp01((st.maxAlt - 50000) / 30000);
      metrics.max_q_pa = st.maxQ;
      metrics.max_alpha_deg = st.maxAlpha;
      metrics.max_alt_m = st.maxAlt;
    }
    return { pass, score, metrics };
  }
  function orbitalResult() {
    const metrics = {};
    const f = st.seco;
    let pass = false;
    let score = 0;
    let tEnd = st.tEnd;
    if (f) {
      const peri = f[SLOT.peri];
      const apo = f[SLOT.apo];
      const ecc = f[SLOT.ecc];
      const prop = f[SLOT.prop1] + f[SLOT.prop2] + f[SLOT.prop3];
      const bad = (Math.trunc(f[SLOT.flags]) & 16) !== 0;
      const target = ctx.target + 6378000;
      pass = !bad && peri >= 180000 && apo <= 250000 && ecc < 0.01 && prop > 0;
      score = 30 * clamp01(1 - Math.abs((apo + peri) / 2 - target) / 35000)
        + 25 * clamp01((0.01 - ecc) / 0.01)
        + (peri >= 180000 && apo <= 250000 ? 20 : 0)
        + 25 * clamp01(prop / (0.01 * ctx.initialProp));
      metrics.periapsis_alt_m = peri;
      metrics.apoapsis_alt_m = apo;
      metrics.ecc = ecc;
      metrics.prop_left_kg = prop;
      metrics.crashed = bad;
      tEnd = f[SLOT.t];
    }
    return { pass, score, metrics, tEnd };
  }
  function recoveryResult() {
    const { contact, lm, vtd } = recoverySnapshot(st, ctx, true);
    const mecoAlt = st.maxAlt;
    const burn = st.landingBurn;
    const speed = contact && lm ? vtd : Infinity;
    const pass = mecoAlt >= 65000 && burn && Number.isFinite(speed) && speed <= 15;
    const speedScore = Number.isFinite(speed) ? clamp01((15 - speed) / 15) : 0;
    const score = 40 * clamp01((mecoAlt - 60000) / 10000) + 30 * (burn ? 1 : 0) + 30 * speedScore;
    const fin = (x) => (Number.isFinite(x) ? x : null);
    return {
      pass,
      score,
      metrics: {
        meco_alt_m: mecoAlt,
        landing_burn: burn,
        touchdown_speed_ms: fin(speed),
        contact,
      },
    };
  }
  function result() {
    const finalRows = rows(true);
    const failed = finalRows.filter((r) => r.state === 'notmet').map((r) => `missions.criterion.${r.id}`);
    let graded;
    let tEnd = st.tEnd;
    if (mission.kind === 'orbital') graded = orbitalResult();
    else if (mission.kind === 'recovery') graded = recoveryResult();
    else graded = suborbitalResult();
    if (graded.tEnd !== undefined) tEnd = graded.tEnd;
    const { pass, score, metrics } = graded;
    const grade = pass ? (score >= 80 ? 'A' : score >= 60 ? 'B' : 'C') : 'fail';
    return {
      mission_id: mission.id,
      pass,
      grade,
      score: Math.round(score * 100) / 100,
      metrics,
      failed_criteria: failed,
      t_end_s: tEnd,
    };
  }
  return { push, onEvents, rows, live, result };
}

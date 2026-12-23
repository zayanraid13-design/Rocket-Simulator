// Canonical WASM engine bridge: Sim handles, 64-slot ring reader, events and Monte Carlo rows.
import { state, loadWasm, seedParts, f64View, errText, withPairs } from './sim-bridge-wasm.js';

export { loadWasm, validateParams } from './sim-bridge-wasm.js';

const FRAME_SLOTS = 64;
const MC_COLS = 16;
const MAX_MC_RUNS = 500;

export const CMD = Object.freeze({
  THROTTLE: 1, SEPARATE: 2, IGNITE: 3, CUTOFF: 4, GIMBAL_PITCH: 5, GIMBAL_YAW: 6, GUIDANCE: 7, LANDING_ALT: 8,
});

export const EVENT = Object.freeze({
  LIFTOFF: 1, MAX_Q: 2, MACH_1: 3, MECO: 4, SEP: 5, SES: 6, SECO: 7, APO: 8, PERI: 9,
  KARMAN_UP: 10, KARMAN_DOWN: 11, TOUCHDOWN: 12, CRASH: 13, HEATING: 14, CUTOFF: 15, LANDING_BURN: 16,
});

export const MC_METRIC = Object.freeze({
  run_index: 0, terminal_flags: 1, t_end: 2, apoapsis: 3, periapsis: 4, max_q: 5, max_mach: 6,
  max_g: 7, max_heat: 8, prop_remaining: 9, target_miss: 10, impact_v: 11, ecc: 12,
  inclination: 13, max_abs_alpha: 14,
});

export class Sim {
  constructor(handle, pairs = []) {
    const mod = state.mod;
    this.handle = handle;
    this._frame = new Float64Array(FRAME_SLOTS);
    this._lastSeq = 0;
    this._head = 0;
    this._destroyed = false;
    this._params = new Map();
    this._setPairs(pairs);
    this.ringCapacity = mod.ring_capacity();
    this.eventsCapacity = mod.events_capacity();
    this.ringStride = mod.ring_stride();
    this.eventsStride = mod.events_stride();
    this.adopt();
  }

  _setPairs(pairs) {
    this._params = new Map();
    const list = Array.isArray(pairs) ? pairs : Array.from(pairs || []);
    for (let i = 0; i + 1 < list.length; i += 2) {
      const sid = Math.trunc(Number(list[i]));
      const value = Number(list[i + 1]);
      if (Number.isFinite(sid) && Number.isFinite(value)) this._params.set(sid, value);
    }
  }

  static async create(pairs = [], seed = 1) {
    await loadWasm();
    const [hi, lo] = seedParts(seed);
    let handle = 0;
    try {
      handle = withPairs(pairs, (ptr, len) => state.mod.sim_create(ptr, len, hi, lo));
    } catch (err) {
      throw new Error(`${err.message}: ${errText()}`);
    }
    if (!handle) throw new Error(`sim_create failed: ${errText()}`);
    return new Sim(handle, pairs);
  }

  // Skip rows already present so a fresh or reset handle never replays stale events.
  adopt() {
    this._lastSeq = state.mod.events_head(this.handle);
    this._head = state.mod.ring_head(this.handle);
  }

  step(substeps = 1) {
    if (this._destroyed) return 0;
    const n = Math.max(1, Math.floor(Number(substeps) || 1));
    return state.mod.sim_step(this.handle, n);
  }

  command(cmd, value = 0) {
    if (this._destroyed) return -5;
    return state.mod.sim_command(this.handle, cmd, Number(value) || 0);
  }

  applyParams(pairs) {
    if (this._destroyed) return -5;
    const rc = withPairs(pairs, (ptr, len) => state.mod.sim_apply_params(this.handle, ptr, len));
    if (rc === 0) {
      this._setPairs(pairs);
      this.adopt();
    }
    return rc;
  }

  reset(seed = 1) {
    if (this._destroyed) return -5;
    const [hi, lo] = seedParts(seed);
    const rc = state.mod.sim_reset(this.handle, hi, lo);
    this.adopt();
    return rc;
  }

  head() {
    return this._destroyed ? 0 : state.mod.ring_head(this.handle);
  }

  eventsHead() {
    return this._destroyed ? 0 : state.mod.events_head(this.handle);
  }

  // Copy one 64-slot frame by sequence number, or the newest frame when seq is omitted.
  _copyFrame(seq, out) {
    const cap = this.ringCapacity;
    const idx = ((seq % cap) + cap) % cap;
    const off = state.mod.ring_offset() + idx * this.ringStride * 8;
    const view = f64View(off, FRAME_SLOTS);
    if (!view) return null;
    const target = out && out.length >= FRAME_SLOTS ? out : this._frame;
    target.set(view);
    return target;
  }

  snapshot(out) {
    if (this._destroyed) return null;
    const head = state.mod.ring_head(this.handle);
    if (!head) return null;
    this._head = head;
    return this._copyFrame(head - 1, out);
  }

  frameAt(seq, out) {
    if (this._destroyed) return null;
    const n = Math.floor(Number(seq));
    if (!Number.isFinite(n) || n < 0 || n >= state.mod.ring_head(this.handle)) return null;
    return this._copyFrame(n, out);
  }

  ringView() {
    if (this._destroyed) return null;
    return f64View(state.mod.ring_offset(), this.ringCapacity * this.ringStride);
  }

  // Fresh view plus chronological bounds: seq = startSeq .. startSeq + count - 1.
  ringWindow() {
    if (this._destroyed) return null;
    const head = state.mod.ring_head(this.handle);
    const view = this.ringView();
    if (!view) return null;
    const cap = this.ringCapacity;
    const count = Math.min(head, cap);
    return { view, capacity: cap, stride: this.ringStride, startSeq: Math.max(0, head - cap), count, head };
  }

  drainEvents() {
    if (this._destroyed) return [];
    const head = state.mod.events_head(this.handle);
    const cap = this.eventsCapacity;
    const stride = this.eventsStride;
    const n = Math.min(head, cap);
    const start = Math.max(head - n + 1, this._lastSeq + 1);
    const base = state.mod.events_offset();
    const rows = [];
    for (let seq = start; seq <= head; seq += 1) {
      const idx = (((seq - 1) % cap) + cap) % cap;
      const view = f64View(base + idx * stride * 8, 8);
      if (!view) break;
      rows.push({ seq: view[0], t: view[1], code: view[2], stage: view[3], value: view[4], x: view[5], y: view[6], z: view[7] });
    }
    this._lastSeq = Math.max(this._lastSeq, head);
    return rows;
  }

  // Live per-param sync: sim_apply_params validates the full set and resets t = 0 per ABI.
  setParam(sid, value) {
    if (this._destroyed) return -5;
    const id = Math.trunc(Number(sid));
    const v = Number(value);
    if (!Number.isFinite(id) || !Number.isFinite(v)) return -8;
    const next = new Map(this._params);
    next.set(id, v);
    const pairs = [];
    for (const key of Array.from(next.keys()).sort((a, b) => a - b)) pairs.push(key, next.get(key));
    const rc = withPairs(pairs, (ptr, len) => state.mod.sim_apply_params(this.handle, ptr, len));
    if (rc === 0) {
      this._params = next;
      this.adopt();
    }
    return rc;
  }

  getParams() {
    const out = {};
    for (const [sid, value] of this._params.entries()) out[sid] = value;
    return out;
  }

  loadState(state18) {
    if (this._destroyed) return -5;
    const arr = Array.from(state18 || []);
    if (arr.length !== 18) return -2;
    const rc = withPairs(arr, (ptr, len) => state.mod.sim_load_state(this.handle, ptr, len));
    if (rc === 0) this.adopt();
    return rc;
  }

  errorText() {
    return errText();
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    state.mod.sim_destroy(this.handle);
  }
}

export function runMonteCarlo(pairs, runs, seed = 0, metricId = MC_METRIC.apoapsis) {
  if (!state.mod || !state.rt) throw new Error('engine not loaded');
  const mod = state.mod;
  const n = Math.max(0, Math.min(MAX_MC_RUNS, Math.floor(Number(runs) || 0)));
  const col = Number.isInteger(metricId) && metricId >= 0 && metricId < MC_COLS ? metricId : MC_METRIC.apoapsis;
  if (n === 0) return { count: 0, rows: new Float64Array(0), values: new Float64Array(0), metricId: col };
  const list = Array.isArray(pairs) ? Array.from(pairs) : Array.from(pairs || []);
  const plen = list.length;
  const [hi, lo] = seedParts(seed);
  const outLen = n * MC_COLS;
  // Rust rejects ptr 0 even for len 0 params, so empty pairs use a valid dummy block.
  const palloc = plen || 2;
  let pptr = 0;
  let outPtr = 0;
  try {
    pptr = mod.alloc_f64(palloc);
    if (!pptr) throw new Error('alloc_f64 params failed');
    if (plen) {
      const pv = f64View(pptr, plen);
      if (!pv) throw new Error('bad params memory view');
      pv.set(list.map((v) => Number(v)));
    }
    outPtr = mod.alloc_f64(outLen);
    if (!outPtr) throw new Error('alloc_f64 output failed');
    const count = mod.mc_run(pptr, plen, n, hi, lo, outPtr, n);
    if (count < 0) throw new Error(`mc_run failed: ${errText()}`);
    // Reacquire the output view after mc_run in case memory grew.
    const view = f64View(outPtr, count * MC_COLS);
    if (!view) throw new Error('bad output memory view');
    const rows = new Float64Array(count * MC_COLS);
    rows.set(view);
    const values = new Float64Array(count);
    for (let i = 0; i < count; i += 1) values[i] = rows[i * MC_COLS + col];
    return { count, rows, values, metricId: col };
  } finally {
    if (pptr) mod.free_f64(pptr, palloc);
    if (outPtr) mod.free_f64(outPtr, outLen);
  }
}

export async function initEngine(options = {}) {
  await loadWasm(options.wasmUrl);
  const mod = state.mod;
  const abi = mod.abi_version();
  const schema = mod.schema_version();
  if (abi !== 1 || schema !== 1) throw new Error(`unsupported engine abi ${abi} schema ${schema}`);
  return {
    abiVersion: () => mod.abi_version(),
    schemaVersion: () => mod.schema_version(),
    layout: {
      ring: { offset: mod.ring_offset(), stride: mod.ring_stride(), capacity: mod.ring_capacity() },
      events: { offset: mod.events_offset(), stride: mod.events_stride(), capacity: mod.events_capacity() },
    },
    create: (pairs = [], seed = 1) => Sim.create(pairs, seed),
    runMonteCarlo,
    validateParams: (pairs) => withPairs(pairs, (ptr, len) => state.mod.sim_validate_params(ptr, len)),
  };
}

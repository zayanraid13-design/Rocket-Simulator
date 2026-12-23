// Module worker: runs dispersed Monte Carlo batches on one isolated WASM instance with reused buffers.
import { computeStats } from './mc-math.js';

const CHUNK = 5;
const MAX_RUNS = 500;
const MAX_SEED = 0xFFFFFFFF;
const MC_COLS = 16;
const MASK64 = (1n << 64n) - 1n;

let enginePromise = null;
let active = null;

function seedParts(seed) {
  const u = BigInt.asUintN(64, BigInt(seed) & MASK64);
  return [Number((u >> 32n) & 0xffffffffn), Number(u & 0xffffffffn)];
}

async function getEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const mod = await import(new URL('../wasm/rocket_sim.js', import.meta.url).href);
      const rt = await mod.default({ module_or_path: new URL('../wasm/rocket_sim_bg.wasm', import.meta.url) });
      return { mod, rt };
    })();
  }
  return enginePromise;
}

function f64View(rt, byteOffset, length) {
  const buf = rt.memory.buffer;
  if (!buf || byteOffset < 0 || byteOffset + length * 8 > buf.byteLength) return null;
  return new Float64Array(buf, byteOffset, length);
}

function validInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

function cancelCheck(token, msg, done) {
  if (active !== token) return true;
  if (!token.canceled) return false;
  self.postMessage({ type: 'canceled', id: msg.id, done, total: token.total });
  return true;
}

async function runJob(msg, token) {
  const total = Math.floor(Number(msg.runs));
  if (!Number.isInteger(total) || total < 1 || total > MAX_RUNS) throw new Error('invalid runs');
  token.total = total;
  const metricId = validInt(msg.metricId, 0, MC_COLS - 1, 3);
  const scale = Number.isFinite(msg.scale) && msg.scale > 0 ? msg.scale : 1;
  const pairs = Array.isArray(msg.pairs) ? msg.pairs.map(Number) : [];
  const chunk = validInt(msg.chunk, 1, 30, CHUNK);
  const offset = validInt(msg.runOffset, 0, MAX_SEED, 0);
  const { mod, rt } = await getEngine();
  if (cancelCheck(token, msg, 0)) return;
  const plen = pairs.length;
  const palloc = plen || 2;
  const outCap = chunk;
  const raw = new Float64Array(total);
  let done = 0;
  let pptr = 0;
  let outPtr = 0;
  try {
    pptr = mod.alloc_f64(palloc);
    if (!pptr) throw new Error('alloc_f64 params failed');
    if (plen) {
      const pv = f64View(rt, pptr, plen);
      if (!pv) throw new Error('bad params view');
      pv.set(pairs);
    }
    outPtr = mod.alloc_f64(outCap);
    if (!outPtr) throw new Error('alloc_f64 output failed');
    const [hi, lo] = seedParts(msg.seed);
    for (let start = 0; start < total; start += chunk) {
      if (cancelCheck(token, msg, done)) return;
      const len = Math.min(chunk, total - start);
      const count = mod.mc_batch_run(pptr, plen, len, hi, lo, (offset + start) >>> 0, metricId, outPtr, len);
      if (count !== len) throw new Error('mc_batch_run failed');
      const view = f64View(rt, outPtr, len);
      if (!view) throw new Error('bad output view');
      raw.set(view, start);
      done += len;
      self.postMessage({ type: 'progress', id: msg.id, done, total });
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (cancelCheck(token, msg, done)) return;
    }
  } finally {
    if (pptr) mod.free_f64(pptr, palloc);
    if (outPtr) mod.free_f64(outPtr, outCap);
  }
  if (active !== token) return;
  const stats = computeStats(raw, scale, total);
  self.postMessage({
    type: 'done', id: msg.id, done: total, total, stats, samples: stats.samples,
    values: raw, metricKey: msg.metricKey,
  }, [raw.buffer]);
}

getEngine().then(() => {
  self.postMessage({ type: 'ready' });
}).catch((err) => {
  self.postMessage({ type: 'fatal', message: String(err && err.message ? err.message : err) });
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'cancel') {
    if (active) active.canceled = true;
    return;
  }
  if (msg.type !== 'run') return;
  const token = { id: msg.id, canceled: false, total: 0 };
  active = token;
  runJob(msg, token).catch((err) => {
    if (active === token) {
      self.postMessage({ type: 'error', id: msg.id, message: String(err && err.message ? err.message : err) });
    }
  });
});

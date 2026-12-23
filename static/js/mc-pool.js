// Pre-warmed Monte Carlo worker pool with transferable results and main-thread fallback.
const CHUNK = 5;
const MAX_RUNS = 500;
const MC_COLS = 16;
const MASK64 = (1n << 64n) - 1n;
const READY_TIMEOUT_MS = 4000;

let directEngine = null;

function seedParts(seed) {
  const u = BigInt.asUintN(64, BigInt(seed) & MASK64);
  return [Number((u >> 32n) & 0xffffffffn), Number(u & 0xffffffffn)];
}

function f64View(rt, byteOffset, length) {
  const buf = rt.memory.buffer;
  if (!buf || byteOffset < 0 || byteOffset + length * 8 > buf.byteLength) return null;
  return new Float64Array(buf, byteOffset, length);
}

export function poolSize() {
  return Math.max(4, Math.min(8, Number(navigator.hardwareConcurrency) || 4));
}

async function loadDirectEngine() {
  if (!directEngine) {
    directEngine = (async () => {
      const mod = await import(new URL('../wasm/rocket_sim.js', import.meta.url).href);
      const rt = await mod.default({ module_or_path: new URL('../wasm/rocket_sim_bg.wasm', import.meta.url) });
      return { mod, rt };
    })();
  }
  return directEngine;
}

// Main-thread fallback used when Workers are blocked (file://) or a worker fails.
export async function runDirect(opts) {
  const total = Math.floor(Number(opts.total));
  if (!Number.isInteger(total) || total < 1 || total > MAX_RUNS) throw new Error('invalid runs');
  const metricId = Number.isInteger(opts.metricId) && opts.metricId >= 0 && opts.metricId < MC_COLS ? opts.metricId : 3;
  const pairs = Array.isArray(opts.pairs) ? opts.pairs.map(Number) : [];
  const { mod, rt } = await loadDirectEngine();
  const plen = pairs.length;
  const palloc = plen || 2;
  const outCap = CHUNK;
  const raw = new Float64Array(total);
  let pptr = 0;
  let outPtr = 0;
  let done = 0;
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
    const [hi, lo] = seedParts(opts.seed);
    for (let start = 0; start < total; start += CHUNK) {
      if (opts.isCanceled && opts.isCanceled()) return { values: raw, canceled: true, direct: true };
      const len = Math.min(CHUNK, total - start);
      const count = mod.mc_batch_run(pptr, plen, len, hi, lo, start >>> 0, metricId, outPtr, len);
      if (count !== len) throw new Error('mc_batch_run failed');
      const view = f64View(rt, outPtr, len);
      if (!view) throw new Error('bad output view');
      raw.set(view, start);
      done += len;
      if (opts.onProgress) opts.onProgress(done, total);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    if (pptr) mod.free_f64(pptr, palloc);
    if (outPtr) mod.free_f64(outPtr, outCap);
  }
  return { values: raw, canceled: false, direct: true };
}

function aggregate(current) {
  let sum = 0;
  for (const task of current.tasks) sum += task.done;
  return Math.min(current.total, sum);
}

export function createPool(count = poolSize()) {
  const slots = [];
  let job = null;
  let nextId = 1;
  let destroyed = false;
  let boosted = false;

  function settleSlot(slot) {
    if (!slot.markReady) return;
    const mark = slot.markReady;
    slot.markReady = null;
    mark();
  }

  function handle(slot, msg) {
    if (destroyed) return;
    if (msg.type === 'ready') {
      slot.ready = true;
      settleSlot(slot);
      return;
    }
    if (msg.type === 'fatal') {
      slot.failed = true;
      settleSlot(slot);
      if (job && slot.task) fail(job, new Error(msg.message || 'worker failed'));
      return;
    }
    const current = job;
    if (!current || msg.id !== current.id || !slot.task) return;
    const task = slot.task;
    if (msg.type === 'progress') {
      task.done = Math.min(task.runs, Math.max(0, Number(msg.done) || 0));
      if (current.opts.onProgress) current.opts.onProgress(aggregate(current), current.total);
      return;
    }
    if (msg.type === 'error') {
      fail(current, new Error(msg.message || 'worker error'));
      return;
    }
    if (msg.type === 'canceled') {
      slot.task = null;
      return;
    }
    if (msg.type !== 'done') return;
    slot.task = null;
    task.values = msg.values instanceof Float64Array ? msg.values : new Float64Array(Array.isArray(msg.values) ? msg.values : []);
    task.done = task.runs;
    if (current.opts.onProgress) current.opts.onProgress(aggregate(current), current.total);
    current.remaining -= 1;
    if (current.remaining <= 0) finish(current);
  }

  function finish(current) {
    if (current.settled) return;
    current.settled = true;
    if (job === current) job = null;
    const out = new Float64Array(current.total);
    for (const task of current.tasks) {
      if (!task.values) continue;
      out.set(task.values.subarray(0, Math.min(task.runs, task.values.length)), task.offset);
    }
    current.resolve({ values: out, canceled: false, direct: false });
  }

  function fail(current, err) {
    if (current.settled) return;
    current.settled = true;
    if (job === current) job = null;
    for (const slot of slots) slot.task = null;
    current.reject(err);
  }

  function spawn(index) {
    const slot = { index, worker: null, ready: false, failed: false, task: null, markReady: null };
    slot.readyPromise = new Promise((resolve) => {
      slot.markReady = resolve;
      setTimeout(() => {
        if (!slot.ready) {
          slot.failed = true;
          settleSlot(slot);
        }
      }, READY_TIMEOUT_MS);
    });
    try {
      const worker = new Worker(new URL('./mc-worker.js', import.meta.url), { type: 'module' });
      slot.worker = worker;
      worker.onmessage = (event) => handle(slot, event.data || {});
      worker.onerror = (event) => handle(slot, { type: 'fatal', message: event && event.message ? event.message : '' });
      worker.onmessageerror = () => handle(slot, { type: 'fatal', message: 'worker message error' });
    } catch (err) {
      slot.failed = true;
      slot.worker = null;
      settleSlot(slot);
    }
    return slot;
  }

  for (let i = 0; i < count; i += 1) slots.push(spawn(i));

  // Idle hardware lanes beyond the pre-warmed pool spin up once when a drawer opens or a run starts.
  function boost() {
    if (boosted || destroyed) return;
    boosted = true;
    const hc = Number(navigator.hardwareConcurrency) || 4;
    const target = Math.max(count, Math.min(12, hc));
    while (slots.length < target) slots.push(spawn(slots.length));
  }

  async function run(opts) {
    if (destroyed) throw new Error('pool destroyed');
    const total = Math.floor(Number(opts.total));
    if (!Number.isInteger(total) || total < 1 || total > MAX_RUNS) throw new Error('invalid runs');
    boost();
    await Promise.all(slots.map((s) => s.readyPromise));
    const live = slots.filter((s) => s.worker && !s.failed);
    if (!live.length) return runDirect(opts);
    const id = nextId;
    nextId += 1;
    const base = Math.floor(total / live.length);
    const rem = total % live.length;
    const tasks = [];
    let offset = 0;
    for (let i = 0; i < live.length; i += 1) {
      const runs = base + (i < rem ? 1 : 0);
      if (!runs) continue;
      const seed = (((Number(opts.seed) >>> 0) + live[i].index * 10007) >>> 0);
      tasks.push({ slot: live[i], runs, offset, done: 0, values: null, seed });
      offset += runs;
    }
    return new Promise((resolve, reject) => {
      const current = { id, total, tasks, opts, resolve, reject, remaining: tasks.length, settled: false };
      job = current;
      for (const task of tasks) {
        task.slot.task = task;
        try {
          task.slot.worker.postMessage({
            type: 'run', id, pairs: opts.pairs || [], runs: task.runs, seed: task.seed,
            runOffset: task.offset, metricId: opts.metricId, scale: opts.scale,
            metricKey: opts.metricKey, chunk: CHUNK,
          });
        } catch (err) {
          fail(current, err);
          return;
        }
      }
    });
  }

  function cancel() {
    const current = job;
    if (!current) return;
    current.settled = true;
    job = null;
    for (const slot of slots) {
      slot.task = null;
      if (slot.worker && !slot.failed) {
        try { slot.worker.postMessage({ type: 'cancel' }); } catch (err) { /* worker closed */ }
      }
    }
    current.resolve({ values: new Float64Array(0), canceled: true, direct: false });
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    const current = job;
    job = null;
    if (current && !current.settled) {
      current.settled = true;
      current.resolve({ values: new Float64Array(0), canceled: true, direct: false });
    }
    for (const slot of slots) {
      slot.task = null;
      if (!slot.worker) continue;
      slot.worker.onmessage = null;
      slot.worker.onerror = null;
      slot.worker.onmessageerror = null;
      try { slot.worker.terminate(); } catch (err) { /* already gone */ }
    }
    slots.length = 0;
  }

  return { run, cancel, destroy, boost };
}

// Pre-warmed Monte Carlo worker pool with transferable results and main-thread fallback.
const CHUNK = 5, MAX_RUNS = 500, MC_COLS = 16, READY_TIMEOUT_MS = 4000;
const MASK64 = (1n << 64n) - 1n;
let directEngine = null;

function seedParts(seed) {
  const u = BigInt.asUintN(64, BigInt(seed) & MASK64);
  return [Number((u >> 32n) & 0xffffffffn), Number(u & 0xffffffffn)];
}

function f64View(rt, byteOffset, length) {
  const buf = rt.memory.buffer;
  return !buf || byteOffset < 0 || byteOffset + length * 8 > buf.byteLength ? null : new Float64Array(buf, byteOffset, length);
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
  const plen = pairs.length, palloc = plen || 2, outCap = CHUNK, raw = new Float64Array(total);
  let pptr = 0, outPtr = 0, done = 0;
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
      if (mod.mc_batch_run(pptr, plen, len, hi, lo, start >>> 0, metricId, outPtr, len) !== len) throw new Error('mc_batch_run failed');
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
  let slots = [], job = null, nextId = 1, destroyed = false, boosted = false, target = count;

  function settleReady(slot) {
    if (!slot.markReady) return;
    const mark = slot.markReady;
    slot.markReady = null;
    if (slot.timer) { clearTimeout(slot.timer); slot.timer = null; }
    mark();
  }

  function handle(slot, msg) {
    if (destroyed || slot.dead) return;
    if (msg.type === 'ready') { slot.ready = true; settleReady(slot); return; }
    if (msg.type === 'fatal') {
      slot.failed = true;
      settleReady(slot);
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
    if (msg.type === 'error') { fail(current, new Error(msg.message || 'worker error')); return; }
    if (msg.type === 'canceled') { slot.task = null; return; }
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
      if (task.values) out.set(task.values.subarray(0, Math.min(task.runs, task.values.length)), task.offset);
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
    const slot = { index, worker: null, ready: false, failed: false, task: null, markReady: null, timer: null, dead: false };
    slot.readyPromise = new Promise((resolve) => {
      slot.markReady = resolve;
      slot.timer = setTimeout(() => {
        slot.timer = null;
        if (slot.dead || slot.ready) return;
        slot.failed = true;
        settleReady(slot);
      }, READY_TIMEOUT_MS);
    });
    try {
      const worker = new Worker(new URL('./mc-worker.js', import.meta.url), { type: 'module' });
      slot.worker = worker;
      worker.onmessage = (event) => { if (!slot.dead) handle(slot, event.data || {}); };
      worker.onerror = (event) => { if (!slot.dead) handle(slot, { type: 'fatal', message: event && event.message ? event.message : '' }); };
      worker.onmessageerror = () => { if (!slot.dead) handle(slot, { type: 'fatal', message: 'worker message error' }); };
    } catch (err) {
      slot.failed = true;
      slot.worker = null;
      settleReady(slot);
    }
    return slot;
  }

  function kill(slot) {
    slot.dead = true;
    slot.task = null;
    settleReady(slot);
    if (!slot.worker) return;
    slot.worker.onmessage = null;
    slot.worker.onerror = null;
    slot.worker.onmessageerror = null;
    try { slot.worker.terminate(); } catch (err) { /* already gone */ }
  }

  function launchSlots() {
    for (let i = 0; i < Math.max(1, target); i += 1) slots.push(spawn(i));
  }

  function resetSlots() {
    const old = slots;
    slots = [];
    for (const slot of old) kill(slot);
    launchSlots();
  }

  launchSlots();

  // Idle hardware lanes beyond the pre-warmed pool spin up once when a drawer opens or a run starts.
  function boost() {
    if (boosted || destroyed) return;
    boosted = true;
    target = Math.max(count, Math.min(12, Number(navigator.hardwareConcurrency) || 4));
    while (slots.length < target) slots.push(spawn(slots.length));
  }

  async function start(current, mySlots) {
    await Promise.all(mySlots.map((s) => s.readyPromise));
    if (current.settled || destroyed) return;
    const live = mySlots.filter((s) => !s.dead && s.worker && !s.failed);
    if (!live.length) {
      const opts = current.opts;
      const directOpts = { ...opts, isCanceled: () => current.settled || destroyed || (opts.isCanceled && opts.isCanceled()) };
      try {
        const outcome = await runDirect(directOpts);
        if (!current.settled) { current.settled = true; if (job === current) job = null; current.resolve(outcome); }
      } catch (err) { fail(current, err); }
      return;
    }
    const { total, opts } = current;
    const base = Math.floor(total / live.length), rem = total % live.length, tasks = [];
    let offset = 0;
    for (let i = 0; i < live.length; i += 1) {
      const runs = base + (i < rem ? 1 : 0);
      if (!runs) continue;
      const seed = (((Number(opts.seed) >>> 0) + live[i].index * 10007) >>> 0);
      tasks.push({ slot: live[i], runs, offset, done: 0, values: null, seed });
      offset += runs;
    }
    current.tasks = tasks;
    current.remaining = tasks.length;
    for (const task of tasks) {
      task.slot.task = task;
      try {
        task.slot.worker.postMessage({
          type: 'run', id: current.id, pairs: opts.pairs || [], runs: task.runs, seed: task.seed,
          runOffset: task.offset, metricId: opts.metricId, scale: opts.scale,
          metricKey: opts.metricKey, chunk: CHUNK,
        });
      } catch (err) { fail(current, err); return; }
    }
  }

  function run(opts) {
    if (destroyed) return Promise.reject(new Error('pool destroyed'));
    const total = Math.floor(Number(opts.total));
    if (!Number.isInteger(total) || total < 1 || total > MAX_RUNS) return Promise.reject(new Error('invalid runs'));
    if (job) return Promise.reject(new Error('pool busy'));
    boost();
    const id = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      const current = { id, total, tasks: [], opts, resolve, reject, remaining: 0, settled: false };
      job = current;
      start(current, slots.slice()).catch((err) => fail(current, err));
    });
  }

  function settleCanceled(current) {
    if (!current || current.settled) return;
    current.settled = true;
    if (job === current) job = null;
    current.resolve({ values: new Float64Array(0), canceled: true, direct: false });
  }

  // Cancel stops blocked WASM batches at once by terminating and re-warming the pool.
  function cancel() {
    if (destroyed || !job) return;
    settleCanceled(job);
    resetSlots();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    const current = job;
    job = null;
    settleCanceled(current);
    const old = slots;
    slots = [];
    for (const slot of old) kill(slot);
  }

  return { run, cancel, destroy, boost };
}

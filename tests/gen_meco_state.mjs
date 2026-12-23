// Regenerates the frozen Falcon 9 MECO state for missions-data.js from the built WASM engine.
// Run: node tests/gen_meco_state.mjs
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schema = JSON.parse(readFileSync(resolve(ROOT, 'schema/parameters.json'), 'utf8'));
const falcon = JSON.parse(readFileSync(resolve(ROOT, 'schema/presets/falcon9.json'), 'utf8'));
const mod = await import(pathToFileURL(resolve(ROOT, 'static/wasm/rocket_sim.js')).href);
const wasm = await mod.default({ module_or_path: readFileSync(resolve(ROOT, 'static/wasm/rocket_sim_bg.wasm')) });

const values = {};
for (const p of schema.parameters) values[p.id] = Number(p.default);
for (const [k, v] of Object.entries(falcon.overrides || {})) {
  const p = schema.parameters.find((q) => String(q.sid) === k || q.id === k);
  if (p) values[p.id] = Number(v);
}
function pairsFor(over = {}) {
  const v = { ...values, ...over };
  const out = [];
  for (const p of schema.parameters) out.push(Number(p.sid), Number(v[p.id]));
  return out;
}
function allocPairs(mod, pairs) {
  const ptr = mod.alloc_f64(pairs.length);
  const view = new Float64Array(wasm.memory.buffer, ptr, pairs.length);
  view.set(pairs);
  return ptr;
}
function readFrame(mod, ringOffset, stride, head, out) {
  const idx = ((head - 1) % mod.ring_capacity() + mod.ring_capacity()) % mod.ring_capacity();
  const off = ringOffset + idx * stride * 8;
  out.set(new Float64Array(wasm.memory.buffer, off, 64));
}
function readEvents(mod, evOffset, evStride, from, head) {
  const cap = mod.events_capacity();
  const out = [];
  for (let seq = from + 1; seq <= head; seq += 1) {
    const idx = (((seq - 1) % cap) + cap) % cap;
    const off = evOffset + idx * evStride * 8;
    const v = new Float64Array(wasm.memory.buffer, off, 8);
    out.push({ seq: v[0], t: v[1], code: v[2], stage: v[3], value: v[4] });
  }
  return out;
}
const ringOffset = mod.ring_offset();
const evOffset = mod.events_offset();
const stride = mod.ring_stride();
const evStride = mod.events_stride();
const frame = new Float64Array(64);

// Ascent: Falcon 9 preset, seed 0, guidance mode 2, target 200 km.
let ptr = allocPairs(mod, pairsFor());
let h = mod.sim_create(ptr, 58 * 2, 0, 0);
mod.free_f64(ptr, 58 * 2);
if (!h) throw new Error('sim_create failed');
let state = null;
let t = 0;
for (let i = 0; i < 400000 && state === null; i += 1) {
  const rc = mod.sim_step(h, 1);
  if (rc <= 0) break;
  const eh = mod.events_head(h);
  const evs = readEvents(mod, evOffset, evStride, t, eh);
  t = eh;
  readFrame(mod, ringOffset, stride, mod.ring_head(h), frame);
  for (const ev of evs) {
    if (ev.code === 4 && ev.stage === 0) {
      state = [frame[1], frame[12], frame[13], frame[14], frame[15], frame[16], frame[17],
        frame[21], frame[22], frame[23], frame[24], frame[25], frame[26], frame[27],
        frame[8], frame[9], frame[10], frame[11]];
      console.log(`MECO event t=${ev.t.toFixed(6)} alt=${(frame[30] / 1000).toFixed(3)} km prop1=${frame[8].toFixed(3)} kg`);
      break;
    }
  }
}
mod.sim_destroy(h);
if (!state) throw new Error('no MECO');
const buf = Buffer.alloc(18 * 8);
state.forEach((v, i) => buf.writeDoubleLE(v, i * 8));
const sha256 = createHash('sha256').update(buf).digest('hex');
console.log('values=' + JSON.stringify(state));
console.log('sha256=' + sha256);

// Landing: same preset with guidance_mode 3, load frozen state, step to touchdown or crash.
ptr = allocPairs(mod, pairsFor({ guidance_mode: 3 }));
h = mod.sim_create(ptr, 58 * 2, 0, 0);
mod.free_f64(ptr, 58 * 2);
if (!h) throw new Error('sim_create landing failed');
const sptr = mod.alloc_f64(18);
new Float64Array(wasm.memory.buffer, sptr, 18).set(state);
const lrc = mod.sim_load_state(h, sptr, 18);
mod.free_f64(sptr, 18);
console.log('load_state rc=' + lrc);
t = 0;
let code = 0;
for (let i = 0; i < 400000; i += 1) {
  if (mod.sim_step(h, 1) <= 0) break;
  const eh = mod.events_head(h);
  const evs = readEvents(mod, evOffset, evStride, t, eh);
  t = eh;
  for (const ev of evs) if (ev.code === 12 || ev.code === 13) { code = ev.code; break; }
  if (code) break;
}
readFrame(mod, ringOffset, stride, mod.ring_head(h), frame);
console.log(`landing code=${code} t=${frame[1].toFixed(2)} alt=${frame[30].toFixed(2)} flags=${frame[2]} prop=${(frame[8] + frame[9] + frame[10]).toFixed(2)}`);
console.log(`frame r=${frame[12].toFixed(1)},${frame[13].toFixed(1)},${frame[14].toFixed(1)} v=${frame[15].toFixed(2)},${frame[16].toFixed(2)},${frame[17].toFixed(2)}`);
mod.sim_destroy(h);

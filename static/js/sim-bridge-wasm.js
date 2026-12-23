// WASM runtime layer for the engine bridge: load module, fresh memory views, param scratch calls.
const WASM_BIN_URL = new URL('../wasm/rocket_sim_bg.wasm', import.meta.url).href;

export const state = { mod: null, rt: null, lastErr: '' };

export async function loadWasm(url = WASM_BIN_URL) {
  if (state.rt) return state.rt;
  state.mod = await import('../wasm/rocket_sim.js');
  state.rt = await state.mod.default({ module_or_path: url });
  return state.rt;
}

// Number or BigInt seed -> unsigned 64-bit hi/lo word pair.
export function seedParts(seed) {
  let s = 0n;
  try {
    s = typeof seed === 'bigint' ? seed : BigInt(Math.max(0, Math.floor(Number(seed) || 0)));
  } catch (err) {
    s = 0n;
  }
  const u = BigInt.asUintN(64, s);
  return [Number((u >> 32n) & 0xffffffffn), Number(u & 0xffffffffn)];
}

// Always build a fresh view: old views detach or go stale after WASM memory growth.
export function f64View(byteOffset, length) {
  const rt = state.rt;
  if (!state.mod || !rt) return null;
  const buf = rt.memory.buffer;
  if (!buf || buf.byteLength === 0) return null;
  if (byteOffset < 0 || byteOffset + length * 8 > buf.byteLength) return null;
  return new Float64Array(buf, byteOffset, length);
}

export function readErrRaw() {
  const { mod, rt } = state;
  if (!mod || !rt) return '';
  try {
    const len = mod.last_error_len();
    if (!len) return '';
    const off = mod.last_error_offset();
    const buf = rt.memory.buffer;
    if (!buf || off + len > buf.byteLength) return '';
    return new TextDecoder().decode(new Uint8Array(buf, off, len));
  } catch (err) {
    return 'unreadable engine error';
  }
}

export function errText() {
  if (!state.mod || !state.rt) return 'engine not loaded';
  const live = readErrRaw();
  return live || state.lastErr || 'unknown engine error';
}

// Copy pairs into WASM scratch memory, run fn(ptr, len), and preserve the engine error text.
export function withPairs(pairs, fn) {
  const list = Array.isArray(pairs) ? pairs : Array.from(pairs || []);
  const len = list.length;
  const { mod } = state;
  // Rust rejects ptr 0 even for len 0, so empty pairs still need a valid aligned scratch block.
  const allocLen = len || 2;
  const ptr = mod.alloc_f64(allocLen);
  if (!ptr) throw new Error('alloc_f64 failed');
  try {
    if (len) {
      const view = f64View(ptr, len);
      if (!view) throw new Error('bad params memory view');
      view.set(list.map((v) => Number(v)));
    }
    const rc = fn(ptr, len);
    // free_f64 clears the engine error buffer, so capture the message before returning.
    const msg = readErrRaw();
    if (msg) state.lastErr = msg;
    return rc;
  } finally {
    mod.free_f64(ptr, allocLen);
  }
}

export function validateParams(pairs) {
  if (!state.rt) return -1;
  return withPairs(pairs, (ptr, len) => state.mod.sim_validate_params(ptr, len));
}

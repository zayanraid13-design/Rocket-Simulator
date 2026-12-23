/* @ts-self-types="./rocket_sim.d.ts" */

/**
 * @returns {number}
 */
export function abi_version() {
    const ret = wasm.abi_version();
    return ret >>> 0;
}

/**
 * @param {number} len
 * @returns {number}
 */
export function alloc_f64(len) {
    const ret = wasm.alloc_f64(len);
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function events_capacity() {
    const ret = wasm.events_capacity();
    return ret >>> 0;
}

/**
 * @param {number} handle
 * @returns {number}
 */
export function events_head(handle) {
    const ret = wasm.events_head(handle);
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function events_offset() {
    const ret = wasm.events_offset();
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function events_stride() {
    const ret = wasm.events_stride();
    return ret >>> 0;
}

/**
 * @param {number} ptr
 * @param {number} len
 */
export function free_f64(ptr, len) {
    wasm.free_f64(ptr, len);
}

/**
 * @returns {number}
 */
export function last_error_len() {
    const ret = wasm.last_error_len();
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function last_error_offset() {
    const ret = wasm.last_error_offset();
    return ret >>> 0;
}

/**
 * @param {number} params_ptr
 * @param {number} params_len
 * @param {number} n_runs
 * @param {number} seed_hi
 * @param {number} seed_lo
 * @param {number} run_offset
 * @param {number} metric_id
 * @param {number} out_ptr
 * @param {number} out_capacity
 * @returns {number}
 */
export function mc_batch_run(params_ptr, params_len, n_runs, seed_hi, seed_lo, run_offset, metric_id, out_ptr, out_capacity) {
    const ret = wasm.mc_batch_run(params_ptr, params_len, n_runs, seed_hi, seed_lo, run_offset, metric_id, out_ptr, out_capacity);
    return ret;
}

/**
 * @param {number} params_ptr
 * @param {number} params_len
 * @param {number} n_runs
 * @param {number} seed_hi
 * @param {number} seed_lo
 * @param {number} out_ptr
 * @param {number} out_capacity_frames
 * @returns {number}
 */
export function mc_run(params_ptr, params_len, n_runs, seed_hi, seed_lo, out_ptr, out_capacity_frames) {
    const ret = wasm.mc_run(params_ptr, params_len, n_runs, seed_hi, seed_lo, out_ptr, out_capacity_frames);
    return ret;
}

/**
 * @returns {number}
 */
export function ring_capacity() {
    const ret = wasm.ring_capacity();
    return ret >>> 0;
}

/**
 * @param {number} handle
 * @returns {number}
 */
export function ring_head(handle) {
    const ret = wasm.ring_head(handle);
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function ring_offset() {
    const ret = wasm.ring_offset();
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function ring_stride() {
    const ret = wasm.ring_stride();
    return ret >>> 0;
}

/**
 * @returns {number}
 */
export function schema_version() {
    const ret = wasm.schema_version();
    return ret >>> 0;
}

/**
 * @param {number} handle
 * @param {number} ptr
 * @param {number} len
 * @returns {number}
 */
export function sim_apply_params(handle, ptr, len) {
    const ret = wasm.sim_apply_params(handle, ptr, len);
    return ret;
}

/**
 * @param {number} handle
 * @param {number} cmd
 * @param {number} value
 * @returns {number}
 */
export function sim_command(handle, cmd, value) {
    const ret = wasm.sim_command(handle, cmd, value);
    return ret;
}

/**
 * @param {number} params_ptr
 * @param {number} params_len
 * @param {number} seed_hi
 * @param {number} seed_lo
 * @returns {number}
 */
export function sim_create(params_ptr, params_len, seed_hi, seed_lo) {
    const ret = wasm.sim_create(params_ptr, params_len, seed_hi, seed_lo);
    return ret >>> 0;
}

/**
 * @param {number} handle
 */
export function sim_destroy(handle) {
    wasm.sim_destroy(handle);
}

/**
 * @param {number} handle
 * @param {number} ptr
 * @param {number} len
 * @returns {number}
 */
export function sim_load_state(handle, ptr, len) {
    const ret = wasm.sim_load_state(handle, ptr, len);
    return ret;
}

/**
 * @param {number} handle
 * @param {number} seed_hi
 * @param {number} seed_lo
 * @returns {number}
 */
export function sim_reset(handle, seed_hi, seed_lo) {
    const ret = wasm.sim_reset(handle, seed_hi, seed_lo);
    return ret;
}

/**
 * @param {number} handle
 * @param {number} substeps
 * @returns {number}
 */
export function sim_step(handle, substeps) {
    const ret = wasm.sim_step(handle, substeps);
    return ret;
}

/**
 * @param {number} ptr
 * @param {number} len
 * @returns {number}
 */
export function sim_validate_params(ptr, len) {
    const ret = wasm.sim_validate_params(ptr, len);
    return ret;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./rocket_sim_bg.js": import0,
    };
}

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('rocket_sim_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };

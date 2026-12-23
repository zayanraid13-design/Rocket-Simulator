/* tslint:disable */
/* eslint-disable */

export function abi_version(): number;

export function alloc_f64(len: number): number;

export function events_capacity(): number;

export function events_head(handle: number): number;

export function events_offset(): number;

export function events_stride(): number;

export function free_f64(ptr: number, len: number): void;

export function last_error_len(): number;

export function last_error_offset(): number;

export function mc_batch_run(params_ptr: number, params_len: number, n_runs: number, seed_hi: number, seed_lo: number, run_offset: number, metric_id: number, out_ptr: number, out_capacity: number): number;

export function mc_run(params_ptr: number, params_len: number, n_runs: number, seed_hi: number, seed_lo: number, out_ptr: number, out_capacity_frames: number): number;

export function ring_capacity(): number;

export function ring_head(handle: number): number;

export function ring_offset(): number;

export function ring_stride(): number;

export function schema_version(): number;

export function sim_apply_params(handle: number, ptr: number, len: number): number;

export function sim_command(handle: number, cmd: number, value: number): number;

export function sim_create(params_ptr: number, params_len: number, seed_hi: number, seed_lo: number): number;

export function sim_destroy(handle: number): void;

export function sim_load_state(handle: number, ptr: number, len: number): number;

export function sim_reset(handle: number, seed_hi: number, seed_lo: number): number;

export function sim_step(handle: number, substeps: number): number;

export function sim_validate_params(ptr: number, len: number): number;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly abi_version: () => number;
    readonly alloc_f64: (a: number) => number;
    readonly events_capacity: () => number;
    readonly events_head: (a: number) => number;
    readonly events_offset: () => number;
    readonly events_stride: () => number;
    readonly free_f64: (a: number, b: number) => void;
    readonly last_error_len: () => number;
    readonly last_error_offset: () => number;
    readonly mc_batch_run: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => number;
    readonly mc_run: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly ring_capacity: () => number;
    readonly ring_head: (a: number) => number;
    readonly ring_offset: () => number;
    readonly ring_stride: () => number;
    readonly schema_version: () => number;
    readonly sim_apply_params: (a: number, b: number, c: number) => number;
    readonly sim_command: (a: number, b: number, c: number) => number;
    readonly sim_create: (a: number, b: number, c: number, d: number) => number;
    readonly sim_destroy: (a: number) => void;
    readonly sim_load_state: (a: number, b: number, c: number) => number;
    readonly sim_reset: (a: number, b: number, c: number) => number;
    readonly sim_step: (a: number, b: number) => number;
    readonly sim_validate_params: (a: number, b: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;

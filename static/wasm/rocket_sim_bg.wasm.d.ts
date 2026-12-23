/* tslint:disable */
/* eslint-disable */
export const memory: WebAssembly.Memory;
export const abi_version: () => number;
export const alloc_f64: (a: number) => number;
export const events_capacity: () => number;
export const events_head: (a: number) => number;
export const events_offset: () => number;
export const events_stride: () => number;
export const free_f64: (a: number, b: number) => void;
export const last_error_len: () => number;
export const last_error_offset: () => number;
export const mc_batch_run: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => number;
export const mc_run: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
export const ring_capacity: () => number;
export const ring_head: (a: number) => number;
export const ring_offset: () => number;
export const ring_stride: () => number;
export const schema_version: () => number;
export const sim_apply_params: (a: number, b: number, c: number) => number;
export const sim_command: (a: number, b: number, c: number) => number;
export const sim_create: (a: number, b: number, c: number, d: number) => number;
export const sim_destroy: (a: number) => void;
export const sim_load_state: (a: number, b: number, c: number) => number;
export const sim_reset: (a: number, b: number, c: number) => number;
export const sim_step: (a: number, b: number) => number;
export const sim_validate_params: (a: number, b: number) => number;
export const __wbindgen_externrefs: WebAssembly.Table;
export const __wbindgen_start: () => void;

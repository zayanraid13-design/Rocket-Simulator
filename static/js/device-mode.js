// Device capability probe, render mode classification, persistence and rs:devicemodechange events.
import { readSetting, writeSetting, removeSetting } from './storage-keys.js';

export const MODES = Object.freeze(['1d', '2d', '3d']);
const VALID = new Set(MODES);

const state = {
  signals: null,
  recommended: '2d',
  reasons: [],
  mode: null,
};

function webglRenderer(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) return String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || 'unknown');
    return String(gl.getParameter(gl.RENDERER) || 'unknown');
  } catch (err) {
    return 'unknown';
  }
}

export function probeDevice() {
  let webgl2 = false;
  let renderer = 'unknown';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (gl) {
      webgl2 = true;
      renderer = webglRenderer(gl);
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch (err) {
    webgl2 = false;
  }
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null;
  const memory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const touch = (nav.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  let reducedMotion = false;
  try {
    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (err) {
    reducedMotion = false;
  }
  const software = /swiftshader|llvmpipe|software|basic render/i.test(renderer);
  return { webgl2, renderer, software, cores, memory, touch, reducedMotion, dpr: window.devicePixelRatio || 1 };
}

export function classifyDevice(signals) {
  if (signals.reducedMotion) return { mode: '1d', reasons: ['device.why.rm'] };
  if (!signals.webgl2) {
    if (signals.software) return { mode: '1d', reasons: ['device.why.software', 'device.why.webgl1'] };
    if (signals.cores !== null && signals.cores <= 2) return { mode: '1d', reasons: ['device.why.lowmem', 'device.why.webgl1'] };
    if (signals.memory !== null && signals.memory <= 2) return { mode: '1d', reasons: ['device.why.lowmem', 'device.why.webgl1'] };
    return { mode: '2d', reasons: ['device.why.webgl1'] };
  }
  if (signals.software) return { mode: '1d', reasons: ['device.why.software'] };
  if (signals.touch) return { mode: '2d', reasons: ['device.why.touch'] };
  if (signals.cores !== null && signals.cores <= 2) return { mode: '1d', reasons: ['device.why.lowmem'] };
  if (signals.memory !== null && signals.memory <= 2) return { mode: '1d', reasons: ['device.why.lowmem'] };
  return { mode: '3d', reasons: ['device.why.webgl2'] };
}

function emit(mode, previous, reason) {
  window.dispatchEvent(
    new CustomEvent('rs:devicemodechange', { detail: { mode, previous, reason } })
  );
}

export function initDeviceMode() {
  state.signals = probeDevice();
  const verdict = classifyDevice(state.signals);
  state.recommended = verdict.mode;
  state.reasons = verdict.reasons;
  const stored = readSetting('deviceMode', null);
  state.mode = VALID.has(stored) ? stored : null;
  return state;
}

export function refreshDeviceMode() {
  const previous = state.mode;
  state.signals = probeDevice();
  const verdict = classifyDevice(state.signals);
  state.recommended = verdict.mode;
  state.reasons = verdict.reasons;
  const stored = readSetting('deviceMode', null);
  state.mode = VALID.has(stored) ? stored : null;
  if (state.mode !== previous) emit(state.mode, previous, 'refresh');
  return state;
}

export function getSignals() {
  if (!state.signals) initDeviceMode();
  return state.signals;
}

export function getRecommended() {
  if (!state.signals) initDeviceMode();
  return state.recommended;
}

export function getReasons() {
  if (!state.signals) initDeviceMode();
  return [...state.reasons];
}

export function getMode() {
  if (!state.signals) initDeviceMode();
  return state.mode;
}

export function isFirstVisit() {
  if (!state.signals) initDeviceMode();
  return readSetting('deviceMode', null) === null;
}

export function setMode(mode, options = {}) {
  if (!state.signals) initDeviceMode();
  if (!VALID.has(mode)) return state.mode;
  const previous = state.mode;
  const reason = options.reason || 'user';
  const persist = options.persist !== false;
  state.mode = mode;
  if (persist) writeSetting('deviceMode', mode, { source: 'device-mode' });
  if (previous !== mode || reason === 'first') emit(mode, previous, reason);
  return mode;
}

export function clearDeviceMode() {
  const previous = state.mode;
  removeSetting('deviceMode', { silent: true });
  state.mode = null;
  if (previous !== null) emit(null, previous, 'cleared');
  return state;
}

export function onDeviceModeChange(handler) {
  const listener = (event) => handler(event.detail);
  window.addEventListener('rs:devicemodechange', listener);
  return () => window.removeEventListener('rs:devicemodechange', listener);
}

// Reduced-motion changes can move the recommendation while no explicit mode is stored yet.
const rmQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
if (rmQuery) {
  const onMotionChange = () => {
    if (!state.signals) return;
    const wasRecommended = state.recommended;
    state.signals = probeDevice();
    const verdict = classifyDevice(state.signals);
    state.recommended = verdict.mode;
    state.reasons = verdict.reasons;
    if (wasRecommended !== state.recommended) {
      window.dispatchEvent(new CustomEvent('rs:devicemoderecommend', { detail: { recommended: state.recommended } }));
    }
  };
  if (rmQuery.addEventListener) rmQuery.addEventListener('change', onMotionChange);
  else if (rmQuery.addListener) rmQuery.addListener(onMotionChange);
}

// Synthesized Web Audio effects: filtered-noise engine rumble plus short event cues. Off by default.
import { readSetting, onSettingChange } from './storage-keys.js';

const state = {
  ctx: null,
  master: null,
  engineGain: null,
  engineFilter: null,
  noise: null,
  flight: { engineOn: false, throttle: 0, rho: 0, speed: 0 },
  enabled: readSetting('sfxOn') === 'on',
  volume: clampVolume(readSetting('sfxVol')),
};

function clampVolume(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5;
}

function makeNoise(ctx) {
  const length = Math.floor(ctx.sampleRate * 1.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 2147483648 - 1) * 0.6;
  }
  return buffer;
}

function ensureContext() {
  if (state.ctx) return state.ctx;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = state.enabled ? state.volume * 0.6 : 0;
    master.connect(ctx.destination);
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 200;
    engineFilter.Q.value = 0.7;
    const noise = ctx.createBufferSource();
    noise.buffer = makeNoise(ctx);
    noise.loop = true;
    noise.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    noise.start();
    state.ctx = ctx;
    state.master = master;
    state.engineGain = engineGain;
    state.engineFilter = engineFilter;
    state.noise = noise;
  } catch (err) {
    state.ctx = null;
  }
  return state.ctx;
}

function applyMaster() {
  if (!state.master || !state.ctx) return;
  const target = state.enabled ? state.volume * 0.6 : 0;
  state.master.gain.setTargetAtTime(target, state.ctx.currentTime, 0.03);
}

function ensure() {
  const ctx = ensureContext();
  if (ctx && ctx.state === 'suspended' && state.enabled) {
    ctx.resume().catch(() => {});
  }
  applyMaster();
  return ctx;
}

function setEnabled(on) {
  state.enabled = on === true;
  if (state.enabled) ensure();
  applyMaster();
  if (!state.enabled && state.ctx) state.ctx.suspend().catch(() => {});
}

function setVolume(value) {
  state.volume = clampVolume(value);
  applyMaster();
}

function suspend() {
  if (state.ctx && state.ctx.state === 'running') state.ctx.suspend().catch(() => {});
}

function setFlight(flight) {
  state.flight = Object.assign({}, state.flight, flight);
  if (!state.ctx || !state.engineGain || !state.enabled || state.ctx.state !== 'running') return;
  const { engineOn, throttle, rho, speed } = state.flight;
  const pressure = Math.min(1, Math.max(0.04, Math.sqrt(Math.max(0, rho) / 1.225)));
  const target = engineOn ? Math.min(0.85, Math.max(0.05, throttle) * pressure * 0.8) : 0;
  const now = state.ctx.currentTime;
  state.engineGain.gain.setTargetAtTime(target, now, 0.06);
  const freq = 110 + throttle * 180 + Math.min(4, Math.abs(speed) / 900) * 70;
  state.engineFilter.frequency.setTargetAtTime(freq, now, 0.08);
}

function blip(freq, duration, type, gainValue, startOffset = 0) {
  if (!state.enabled) return;
  const ctx = ensureContext();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainValue), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(state.master);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

// Event codes mirror the engine event table: 1 LIFTOFF, 4 MECO, 5 SEP, 6 SES, 7 SECO, 12 TOUCHDOWN, 13 CRASH, 16 LANDING_BURN.
export function eventCue(code) {
  switch (code) {
    case 1:
      blip(160, 0.35, 'sawtooth', 0.18);
      blip(240, 0.3, 'triangle', 0.12, 0.05);
      break;
    case 4:
    case 7:
      blip(130, 0.28, 'triangle', 0.2);
      break;
    case 5:
      blip(80, 0.22, 'square', 0.16);
      blip(110, 0.2, 'triangle', 0.1, 0.06);
      break;
    case 6:
    case 16:
      blip(200, 0.22, 'sawtooth', 0.15);
      break;
    case 12:
      blip(330, 0.16, 'triangle', 0.16);
      blip(494, 0.24, 'triangle', 0.14, 0.12);
      break;
    case 13:
      blip(70, 0.5, 'sawtooth', 0.24);
      blip(52, 0.6, 'square', 0.14, 0.04);
      break;
    default:
      blip(440, 0.08, 'sine', 0.07);
  }
}

export function uiTick() {
  blip(620, 0.05, 'triangle', 0.06);
}

onSettingChange((detail) => {
  if (detail.name === 'sfxOn') setEnabled(detail.value === 'on');
  if (detail.name === 'sfxVol') setVolume(detail.value);
});

export const AudioFX = Object.freeze({
  ensure,
  setEnabled,
  setVolume,
  setFlight,
  suspend,
  event: eventCue,
  ui: uiTick,
  get enabled() {
    return state.enabled;
  },
});

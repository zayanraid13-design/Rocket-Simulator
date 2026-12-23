// 3D renderer factory: WebGL2 scene lifecycle, render loop entry, resize, cameras and full disposal.
import { createWorld, R_E_KM } from './render3d-world.js';
import { createVehicle } from './render3d-vehicle.js';
import { createCameraRig } from './render3d-cameras.js';
import { SLOT } from './renderer-contract.js';
import { eciToThree, finiteNum } from './render3d-math.js';

const PIXEL_BUDGET = 3.2e6;
const pos = [0, 0, 0];

function probeWebGL2() {
  try {
    if (typeof document === 'undefined' || typeof window === 'undefined' || !window.WebGL2RenderingContext) return false;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch (err) {
    return false;
  }
}

function readTokens(ctx) {
  try {
    if (ctx && typeof ctx.getThemeTokens === 'function') return ctx.getThemeTokens() || {};
  } catch (err) { /* fall back to empty tokens */ }
  return {};
}

function notifyFallback(ctx, reason) {
  try {
    if (ctx && typeof ctx.onFallback === 'function') ctx.onFallback(reason);
  } catch (err) { /* host listener failed */ }
}

export function create3DRenderer() {
  let mounted = false;
  let container = null;
  let ctxRef = null;
  let world = null;
  let vehicle = null;
  let rig = null;
  let observer = null;
  let settingHandler = null;
  let lostHandler = null;
  let lastFrame = null;

  function updateTheme() {
    if (!world) return;
    const tokens = readTokens(ctxRef);
    world.applyTheme(tokens);
    if (vehicle) vehicle.setTheme(tokens);
  }

  function resize() {
    if (!mounted || !world || !container) return;
    const w = Math.max(1, Math.round(container.clientWidth || 640));
    const h = Math.max(1, Math.round(container.clientHeight || 360));
    let dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    if (w * h * dpr * dpr > PIXEL_BUDGET) dpr = Math.sqrt(PIXEL_BUDGET / (w * h));
    dpr = Math.max(0.5, dpr);
    world.resize(w, h, dpr);
  }

  function unmount() {
    mounted = false;
    if (settingHandler) window.removeEventListener('rs:settingchange', settingHandler);
    settingHandler = null;
    if (observer) observer.disconnect();
    observer = null;
    if (world && lostHandler) world.canvas.removeEventListener('webglcontextlost', lostHandler);
    lostHandler = null;
    if (rig) rig.detach();
    rig = null;
    if (world && vehicle) world.scene.remove(vehicle.root);
    if (vehicle) vehicle.dispose();
    vehicle = null;
    if (world) world.dispose();
    world = null;
    container = null;
    ctxRef = null;
    lastFrame = null;
  }

  function onLost(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    const ctx = ctxRef;
    unmount();
    notifyFallback(ctx, 'context-lost');
  }

  function mount(el, ctx) {
    if (mounted || world) unmount();
    if (!el) throw new Error('3D renderer needs a container');
    if (!probeWebGL2()) {
      notifyFallback(ctx, 'init-failed');
      throw new Error('WebGL2 unavailable');
    }
    const tokens = readTokens(ctx);
    let w = null;
    let v = null;
    let r = null;
    try {
      w = createWorld(el, tokens);
      v = createVehicle(ctx, tokens);
      w.scene.add(v.root);
      r = createCameraRig(w.camera);
      r.attach(w.canvas);
    } catch (err) {
      if (r) r.detach();
      if (w && v) w.scene.remove(v.root);
      if (v) v.dispose();
      if (w) w.dispose();
      notifyFallback(ctx, 'init-failed');
      throw err;
    }
    container = el;
    ctxRef = ctx || {};
    world = w;
    vehicle = v;
    rig = r;
    mounted = true;
    lostHandler = onLost;
    world.canvas.addEventListener('webglcontextlost', lostHandler, false);
    settingHandler = () => updateTheme();
    window.addEventListener('rs:settingchange', settingHandler);
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => updateTheme());
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-hc', 'data-colorblind'] });
    }
    resize();
    updateTheme();
    rig.update(null);
    world.render();
  }

  function render(telemetry, state) {
    if (!mounted || !world) return;
    if (telemetry && telemetry.length >= 64) lastFrame = telemetry;
    const paused = !!(state && state.paused);
    const frame = lastFrame;
    const t = frame ? finiteNum(frame[SLOT.t]) : 0;
    const alt = frame ? finiteNum(frame[SLOT.alt]) : 0;
    let hasPos = false;
    const padPos = [0, R_E_KM, 0];
    if (frame && frame.length >= 64) {
      const rx = finiteNum(frame[SLOT.rx]);
      const ry = finiteNum(frame[SLOT.ry]);
      const rz = finiteNum(frame[SLOT.rz]);
      if (rx !== 0 || ry !== 0 || rz !== 0) {
        eciToThree(rx, ry, rz, pos);
        padPos[0] = pos[0];
        padPos[1] = pos[1];
        padPos[2] = pos[2];
        hasPos = true;
      }
    }
    if (hasPos) world.updatePad(padPos[0], padPos[1], padPos[2], t);
    world.updateScene(t, ctxRef ? ctxRef.trail : null);
    vehicle.update(frame, paused);
    rig.update(frame);
    world.setHud(`ALT ${(alt * 0.001).toFixed(1)} km  T ${t.toFixed(1)} s`);
    world.render();
  }

  function setCamera(modeId) {
    if (rig) rig.setCamera(modeId);
  }

  return { mount, render, resize, unmount, setCamera };
}

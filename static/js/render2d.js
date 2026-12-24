// 2D renderer: canvas trajectory views (downrange, plane), HUD, navball inset, legend and telemetry table.
import { SLOT, FLAG, flagOn, fmt, fmtTime, liveRegion, readTheme } from './renderer-contract.js';
import { t, applyI18n } from './i18n.js';
import { drawTrajectory } from './render2d-trajectory.js';
import { resetAxis } from './render2d-trajectory-helpers.js';
import { drawNavball, attitudeAngles } from './render2d-navball.js';

const G0 = 9.80665;
const HUD_ROWS = [['alt', 'r.altitude'], ['mach', 'r.mach'], ['q', 'r.q'], ['accel', 'r.accel'], ['vs', 'r.vspeed']];
const TABLE_ROWS = [
  ['time', 'r.time'], ['alt', 'r.altitude'], ['mach', 'r.mach'], ['q', 'r.q'], ['accel', 'r.accel'],
  ['pitch', 'r.pitch'], ['roll', 'r.roll'], ['thrust', 'r.thrust'], ['drag', 'r.drag'],
];

function verticalSpeed(f) {
  const rl = Math.hypot(f[SLOT.rx], f[SLOT.ry], f[SLOT.rz]) || 1;
  return (f[SLOT.rx] * f[SLOT.vx] + f[SLOT.ry] * f[SLOT.vy] + f[SLOT.rz] * f[SLOT.vz]) / rl;
}

function values(f) {
  const vs = verticalSpeed(f);
  const acc = Math.hypot(f[SLOT.ax], f[SLOT.ay], f[SLOT.az]) / G0;
  const ang = attitudeAngles(f);
  const deg = 180 / Math.PI;
  return {
    time: fmtTime(f[SLOT.t]),
    alt: `${fmt(f[SLOT.alt] / 1000, 1)} km`,
    mach: fmt(f[SLOT.mach], 2),
    q: `${fmt(f[SLOT.q] / 1000, 1)} kPa`,
    accel: fmt(acc, 2),
    vs: `${fmt(vs, 1)} m/s`,
    pitch: `${fmt(ang.pitch * deg, 1)}\u00B0`,
    roll: `${fmt(ang.roll * deg, 1)}\u00B0`,
    thrust: `${fmt(f[SLOT.thrust] / 1000, 1)} kN`,
    drag: `${fmt(f[SLOT.drag] / 1000, 1)} kN`,
  };
}

function markup() {
  const hud = HUD_ROWS.map(([id, key]) =>
    `<div class="rs-hud-row"><span class="rs-hud-label" data-i18n="${key}"></span><span class="rs-hud-value" data-hud="${id}">-</span></div>`).join('');
  const rows = TABLE_ROWS.map(([id, key]) =>
    `<tr><th scope="row" data-i18n="${key}"></th><td class="tnum mono" data-cell="${id}">-</td></tr>`).join('');
  return `<div class="rs-2d-wrap" dir="ltr">
    <canvas class="rs-canvas-2d" aria-hidden="true"></canvas>
    <div class="rs-2d-overlay"><div class="rs-hud">${hud}</div></div>
    <div class="rs-navball-frame"><canvas width="96" height="96" data-navball aria-hidden="true"></canvas></div>
    <p class="rs-paused-tag" data-paused hidden data-i18n="r.paused"></p>
  </div>
  <div class="rs-2d-legend">
    <span><i class="leg-trail"></i><span data-i18n="r.2d.legend.trail"></span></span>
    <span><i class="leg-vehicle"></i><span data-i18n="r.2d.legend.vehicle"></span></span>
    <span><i class="leg-pad"></i><span data-i18n="r.2d.legend.pad"></span></span>
    <span><i class="leg-pred"></i><span data-i18n="r.2d.legend.pred"></span></span>
  </div>
  <div class="rs-2d-data"><table class="data-table dys-table"><caption data-i18n="r.2d.table"></caption><tbody>${rows}</tbody></table></div>`;
}

export function mount(el, sim, options = {}) {
  el.classList.add('rs-2d');
  el.innerHTML = markup();
  applyI18n(el);
  const live = liveRegion(el);
  const wrap = el.querySelector('.rs-2d-wrap');
  const canvas = el.querySelector('.rs-canvas-2d');
  const nbCanvas = el.querySelector('[data-navball]');
  const pauseTag = el.querySelector('[data-paused]');
  const hudNodes = {};
  for (const [id] of HUD_ROWS) hudNodes[id] = el.querySelector(`[data-hud="${id}"]`);
  const cellNodes = {};
  for (const [id] of TABLE_ROWS) cellNodes[id] = el.querySelector(`[data-cell="${id}"]`);
  const trail = options.trail || { points: [] };
  const gimbalLimitRad = Number(options.gimbalLimitRad) || 0.15;
  const axes = { downrange: resetAxis(), plane: resetAxis() };

  let ctx = canvas.getContext('2d');
  let nctx = nbCanvas.getContext('2d');
  let size = { w: 0, h: 0 };
  let view = 'downrange';
  let theme = readTheme();
  let frame = new Float64Array(64);
  let events = [];
  let paused = true;
  let first = true;
  let lastT = -1;
  let lastPaused = null;
  let lastTableT = -1;
  let liveT = -1;
  let livePaused = null;
  let liveTerm = false;
  let liveLastNow = -1;
  let liveHasData = false;

  function draw() {
    if (!ctx || !size.w) return;
    drawTrajectory(ctx, size.w, size.h, view, { frame, trail, events, theme, axis: axes[view] });
    if (nctx) drawNavball(nctx, 96, frame, theme, gimbalLimitRad);
  }

  function resize() {
    const w = Math.max(240, Math.round(wrap.clientWidth || 640));
    const h = Math.max(220, Math.round(wrap.clientHeight || 380));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    size = { w, h };
    nbCanvas.width = Math.round(96 * dpr);
    nbCanvas.height = Math.round(96 * dpr);
    nctx = nbCanvas.getContext('2d');
    if (nctx) nctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function updateHud(v) {
    for (const [id] of HUD_ROWS) hudNodes[id].textContent = v[id];
  }

  function updateTable(v) {
    for (const [id] of TABLE_ROWS) cellNodes[id].textContent = v[id];
  }

  function summary(f) {
    return `${fmtTime(f[SLOT.t])}. ${t('r.altitude')} ${fmt(f[SLOT.alt] / 1000, 1)} km. ${t('r.mach')} ${fmt(f[SLOT.mach], 2)}.`;
  }

  function resetLive() {
    liveT = -1;
    livePaused = null;
    liveTerm = false;
    liveLastNow = -1;
    liveHasData = false;
  }

  function updateLive(f, pausedNow) {
    const now = f[SLOT.t];
    const zero = f[SLOT.seq] <= 0 && now <= 0;
    if (zero) {
      if (liveHasData || liveTerm || livePaused !== null) resetLive();
      return;
    }
    if (liveHasData && now < liveLastNow - 1e-6) resetLive();
    liveHasData = true;
    liveLastNow = now;
    const terminal = flagOn(f, FLAG.LANDED) || flagOn(f, FLAG.CRASHED);
    if (livePaused === null) {
      livePaused = pausedNow;
      liveT = now;
      live.say(summary(f));
      return;
    }
    if (terminal && !liveTerm) {
      liveTerm = true;
      livePaused = pausedNow;
      liveT = now;
      const key = flagOn(f, FLAG.LANDED) ? 'r.live.touchdown' : 'r.live.crash';
      live.say(t(key, { t: fmt(now, 1), vv: fmt(verticalSpeed(f), 2) }));
      return;
    }
    if (pausedNow !== livePaused) {
      livePaused = pausedNow;
      liveT = now;
      live.say(t(pausedNow ? 'r.live.paused' : 'r.live.resumed', { t: fmt(now, 1) }));
      return;
    }
    if (!pausedNow && now - liveT >= 2) {
      liveT = now;
      live.say(summary(f));
    }
  }

  function render(nextFrame, meta = {}) {
    if (nextFrame && nextFrame.length >= 64) frame.set(nextFrame.subarray(0, 64));
    if (meta.events) events = meta.events;
    paused = !!meta.paused;
    pauseTag.hidden = !paused;
    draw();
    const now = frame[SLOT.t];
    const force = first || paused !== lastPaused || now < lastT - 1e-6;
    if (force || now - lastT >= 0.1 || now - lastTableT >= 0.5) {
      const v = values(frame);
      if (force || now - lastT >= 0.1) {
        updateHud(v);
        lastT = now;
      }
      if (force || now - lastTableT >= 0.5) {
        updateTable(v);
        lastTableT = now;
      }
    }
    updateLive(frame, paused);
    lastPaused = paused;
    first = false;
  }

  function setView(id) {
    view = id === 'plane' ? 'plane' : 'downrange';
    draw();
  }

  function setPaused(value) {
    paused = !!value;
    pauseTag.hidden = !paused;
  }

  function onLang() {
    applyI18n(el);
    lastT = -1;
    lastPaused = !paused;
  }

  const mo = new MutationObserver(() => {
    theme = readTheme();
    draw();
  });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-hc', 'data-colorblind'] });
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(wrap);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('rs:langchange', onLang);
  resize();

  function destroy() {
    mo.disconnect();
    if (ro) ro.disconnect();
    canvas.width = 0;
    canvas.height = 0;
    nbCanvas.width = 0;
    nbCanvas.height = 0;
    window.removeEventListener('resize', resize);
    window.removeEventListener('rs:langchange', onLang);
    el.classList.remove('rs-2d');
    el.replaceChildren();
  }

  void sim;
  return {
    mode: '2d',
    views: () => ['downrange', 'plane'],
    setView,
    setPaused,
    render,
    resize,
    destroy,
  };
}

// Playground boot: WASM sim lifecycle, toolbar, mode and camera switching, presets, panels and tutorial.
import { Sim, CMD } from './sim-bridge.js';
import { mountRenderer } from './renderer-registry.js';
import { Trail, SLOT, fmt, readTheme } from './renderer-contract.js';
import { initPresets } from './presets.js';
import { readSetting } from './storage-keys.js';
import { t, applyI18n } from './i18n.js';
import { announce } from './shell.js';
import { AudioFX } from './audio.js';
import { getMode, getRecommended, setMode } from './device-mode.js';
import { notifyFallback } from './device-mode-modal.js';
import { createLoop } from './playground-loop.js';
import { setupPanels, fillPresetSelect } from './playground-panels.js';
import { attachUi, maybeOpenTutorial } from './playground-ui.js';
import { initPlaygroundWorkspace } from './playground-workspace.js';
const WARP_STEPS = [1, 2, 5, 10, 25, 50, 100];
const MODE_ORDER = ['1d', '2d', '3d'];
const CAMERAS = { '1d': ['tape'], '2d': ['downrange', 'plane'], '3d': ['pad', 'orbit', 'earth', 'vehicle'] };
const MODE_BTN = { '1d': 'modeBtn1d', '2d': 'modeBtn2d', '3d': 'modeBtn3d' };
const $ = (id) => document.getElementById(id);
const app = {
  sim: null, schema: null, presetStore: null, presetId: 'falcon9', defaults: {},
  renderer: null, mode: '1d', paused: true, terminal: false, warp: 1,
  trail: new Trail(), frame: new Float64Array(64), events: [],
  charts: null, deck: null, mc: null, loop: null,
  camera: { '1d': 'tape', '2d': 'downrange', '3d': 'pad' },
  stageCount: 2, gimbalLimitRad: 0.14,
  statusKey: 'pg.loading', statusVars: null,
  viewport: $('viewportContainer'), cameraSelect: $('cameraSelect'),
  playPauseBtn: $('playPauseBtn'), resetBtn: $('resetBtn'), stageBtn: $('stageBtn'),
  warpDownBtn: $('warpDownBtn'), warpUpBtn: $('warpUpBtn'), warpValue: $('warpValue'),
  presetSelect: $('presetSelect'), deckContainer: $('paramDeckContainer'),
  chartsContainer: $('telemetryChartsContainer'), mcOpenBtn: $('mcOpenBtn'),
  mcDrawer: $('mcDrawer'), tutorialModal: $('tutorialModal'),
  statusEl: $('pgStatus'), notice: $('pgNotice'), tutorialTimer: 0, tutorialTries: 0,
};
attachUi(app);
let mountToken = 0;
let fallbackBusy = false;
async function applyMode(mode, opts = {}) {
  if (!CAMERAS[mode]) return;
  app.mode = mode;
  document.documentElement.dataset.rsMode = mode;
  app.syncModeButtons();
  app.fillCameras(mode);
  const token = ++mountToken;
  if (app.renderer) {
    try { app.renderer.destroy(); } catch (err) { /* old viewport already gone */ }
    app.renderer = null;
  }
  if (!app.sim || !app.viewport) return;
  const mounted = await mountRenderer(mode, app.viewport, app.sim, {
    trail: app.trail,
    stageCount: app.stageCount,
    gimbalLimitRad: app.gimbalLimitRad,
    getThemeTokens: readTheme,
    onFallback: handleFallback,
    isCurrent: () => token === mountToken,
  });
  if (token !== mountToken) {
    if (mounted && typeof mounted.destroy === 'function') mounted.destroy();
    return;
  }
  if (!mounted) return;
  app.renderer = mounted;
  if (typeof mounted.setView === 'function') mounted.setView(app.camera[mode] || CAMERAS[mode][0]);
  if (typeof mounted.setPaused === 'function') mounted.setPaused(app.paused);
  app.renderOnce();
  app.syncHooks();
  if (!app.paused && !app.terminal) app.loop.schedule();
  if (!opts.silent) announce(t('pg.mode.changed', { mode: t(`mode.${mode}`) }));
}
function requestMode(mode, reason = 'toolbar') {
  if (!CAMERAS[mode]) return;
  const before = getMode();
  setMode(mode, { persist: true, reason });
  if (before === mode && app.mode !== mode) applyMode(mode);
}
function cycleMode() {
  const idx = MODE_ORDER.indexOf(app.mode);
  requestMode(MODE_ORDER[(idx + 1) % MODE_ORDER.length], 'shortcut');
}
function handleFallback(reason, failedMode) {
  if (failedMode !== '3d' || fallbackBusy) return;
  fallbackBusy = true;
  notifyFallback(reason === 'context-lost' ? 'device.fallback.ctx' : 'device.fallback');
  setMode('2d', { persist: false, reason: reason || 'init-failed' });
  if (app.mode !== '2d') applyMode('2d', { silent: true });
  fallbackBusy = false;
}
function setPaused(next) {
  const want = !!next;
  if (want === app.paused || (!want && app.terminal)) return;
  app.paused = want;
  app.updatePlayButton();
  if (app.renderer && app.renderer.setPaused) app.renderer.setPaused(app.paused);
  if (app.paused) {
    app.loop.stop();
    AudioFX.setFlight({ engineOn: false });
    app.setStatus('pg.status.paused');
    announce(t('r.live.paused', { t: fmt(app.frame[SLOT.t], 1) }));
    app.renderOnce();
  } else {
    if (app.sim && app.frame[SLOT.t] <= 0) app.sim.command(CMD.IGNITE, 0);
    app.setStatus('pg.status.running');
    announce(t('r.live.resumed', { t: fmt(app.frame[SLOT.t], 1) }));
    app.loop.schedule();
  }
  app.syncHooks();
}
function resetSim() {
  if (!app.sim) return;
  app.loop.stop();
  app.paused = true;
  app.terminal = false;
  app.sim.reset(1);
  app.trail.reset();
  app.events.length = 0;
  app.frame.fill(0);
  if (app.charts) app.charts.reset();
  if (app.updateTelemetry) app.updateTelemetry(app.frame);
  AudioFX.setFlight({ engineOn: false });
  if (app.renderer) {
    if (app.renderer.setPaused) app.renderer.setPaused(true);
    if (app.renderer.setView) app.renderer.setView(app.camera[app.mode]);
  }
  if (app.deck) app.deck.syncFromSim();
  app.updatePlayButton();
  const name = app.presetName(app.presetId);
  app.setStatus('pg.reset.done', { preset: name });
  announce(t('pg.reset.done', { preset: name }));
  app.renderOnce();
  app.syncHooks();
}
function commandStage() {
  if (!app.sim || app.terminal) return;
  const rc = app.sim.command(CMD.SEPARATE, 0);
  AudioFX.ui();
  const key = rc === 0 ? 'pg.stage.done' : 'pg.stage.none';
  app.setStatus(key);
  announce(t(key));
}
function setWarp(value, quiet) {
  const n = Number(value);
  app.warp = WARP_STEPS.includes(n) ? n : 1;
  if (app.warpValue) app.warpValue.textContent = `${app.warp}x`;
  if (!quiet) {
    app.setStatus('pg.warp.done', { x: app.warp });
    announce(t('pg.warp.done', { x: app.warp }));
  }
}
function stepWarp(dir) {
  const idx = WARP_STEPS.indexOf(app.warp);
  setWarp(WARP_STEPS[Math.max(0, Math.min(WARP_STEPS.length - 1, idx + dir))]);
}
function onCameraChange() {
  if (!app.cameraSelect) return;
  const id = app.cameraSelect.value;
  app.camera[app.mode] = id;
  if (app.renderer && app.renderer.setView) {
    app.renderer.setView(id);
    app.renderOnce();
  }
}
function onParamChange() {
  app.loop.stop();
  app.paused = true;
  app.terminal = false;
  app.trail.reset();
  app.events.length = 0;
  app.frame.fill(0);
  if (app.charts) app.charts.reset();
  if (app.updateTelemetry) app.updateTelemetry(app.frame);
  app.refreshVehicle();
  app.updatePlayButton();
  app.setStatus('pg.status.paused');
  announce(t('pg.status.paused'));
  app.remountStage();
  app.syncHooks();
}
function bindChrome() {
  for (const mode of Object.keys(MODE_BTN)) {
    const btn = $(MODE_BTN[mode]);
    if (btn) btn.addEventListener('click', () => requestMode(mode));
  }
  if (app.cameraSelect) app.cameraSelect.addEventListener('change', onCameraChange);
  if (app.playPauseBtn) app.playPauseBtn.addEventListener('click', () => setPaused(!app.paused));
  if (app.resetBtn) app.resetBtn.addEventListener('click', resetSim);
  if (app.stageBtn) app.stageBtn.addEventListener('click', commandStage);
  if (app.warpDownBtn) app.warpDownBtn.addEventListener('click', () => stepWarp(-1));
  if (app.warpUpBtn) app.warpUpBtn.addEventListener('click', () => stepWarp(1));
  window.addEventListener('rs:devicemodechange', (event) => {
    const mode = event.detail && event.detail.mode;
    if (mode && CAMERAS[mode]) applyMode(mode);
  });
  window.addEventListener('rs:command', (event) => {
    const d = (event && event.detail) || {};
    if (d.action === 'playpause') setPaused(!app.paused);
    else if (d.action === 'stage') commandStage();
    else if (d.action === 'warpdown') stepWarp(-1);
    else if (d.action === 'warpup') stepWarp(1);
    else if (d.action === 'reset') resetSim();
    else if (d.action === 'cycleview') cycleMode();
    else if (d.action === 'montecarlo') { if (app.openMonteCarlo) app.openMonteCarlo(); }
    else if (d.action === 'toggleshowall') { const btn = $('deckShowAllToggle'); if (btn) btn.click(); }
  });
  window.addEventListener('rs:langchange', () => {
    if (app.statusEl) app.statusEl.textContent = t(app.statusKey, app.statusVars);
    app.updatePlayButton();
    app.fillCameras(app.mode);
    fillPresetSelect(app);
  });
  window.addEventListener('rs:mode-changed', () => maybeOpenTutorial(app));
}
function failBoot() {
  app.setStatus('pg.loadfail');
  app.showNotice(t('pg.loadfail'));
  app.syncHooks();
}
async function boot() {
  if (!app.viewport) return;
  applyI18n(document);
  app.loop = createLoop(app);
  app.remountStage = () => applyMode(app.mode, { silent: true });
  app.onParamChange = onParamChange;
  app.mode = getMode() || getRecommended() || '1d';
  setWarp(1, true);
  app.updatePlayButton();
  app.syncModeButtons();
  app.fillCameras(app.mode);
  app.syncHooks();
  app.setStatus('pg.loading');
  bindChrome();
  try {
    const res = await fetch('/schema/parameters.json');
    if (!res.ok) throw new Error('schema');
    app.schema = await res.json();
    app.defaults = {};
    for (const p of app.schema.parameters || []) app.defaults[p.sid] = p.default;
    app.presetStore = initPresets(app.schema);
  } catch (err) {
    failBoot();
    return;
  }
  let id = readSetting('preset', 'falcon9');
  if (!app.presetStore.get(id)) id = 'falcon9';
  const items = app.presetStore.list();
  app.presetId = app.presetStore.get(id) ? id : ((items[0] && items[0].id) || 'falcon9');
  const applied = app.presetStore.applyPreset(app.presetId, null);
  try {
    app.sim = await Sim.create((applied && applied.pairs) || [], 1);
  } catch (err) {
    failBoot();
    return;
  }
  app.refreshVehicle();
  setupPanels(app);
  initPlaygroundWorkspace(app);
  app.fillCameras(app.mode);
  app.syncHooks();
  await applyMode(app.mode, { silent: true });
  app.setStatus('pg.status.ready');
  app.syncHooks();
  document.documentElement.dataset.rsReady = 'true';
  maybeOpenTutorial(app);
}
if (app.viewport) boot();

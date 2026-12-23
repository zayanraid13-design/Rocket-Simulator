// Playground UI helpers: status text, play button, mode buttons, camera options, vehicle sizing and dataset hooks.
import { SLOT } from './renderer-contract.js';
import { t } from './i18n.js';
import { Layers } from './modals.js';
import { readSetting, writeSetting } from './storage-keys.js';
import { announce } from './shell.js';

const CAMERAS = {
  '1d': ['tape'],
  '2d': ['downrange', 'plane'],
  '3d': ['pad', 'orbit', 'earth', 'vehicle'],
};
const MODE_BTN = { '1d': 'modeBtn1d', '2d': 'modeBtn2d', '3d': 'modeBtn3d' };
const $ = (id) => document.getElementById(id);

function currentValue(app, sid) {
  const params = app.sim && typeof app.sim.getParams === 'function' ? app.sim.getParams() : null;
  const raw = params && params[sid] !== undefined && params[sid] !== null ? params[sid] : app.defaults[sid];
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function attachUi(app) {
  app.setStatus = (key, vars) => {
    app.statusKey = key;
    app.statusVars = vars || null;
    if (app.statusEl) app.statusEl.textContent = t(key, vars);
  };

  app.syncHooks = (frame) => {
    const root = document.documentElement;
    const f = frame || app.frame;
    const time = f && Number.isFinite(f[SLOT.t]) && f[SLOT.t] > 0 ? f[SLOT.t].toFixed(3) : '0.000';
    root.dataset.rsTime = time;
    root.dataset.rsPaused = app.paused ? 'true' : 'false';
    root.dataset.rsMode = app.mode;
  };

  app.updatePlayButton = () => {
    const btn = app.playPauseBtn;
    if (!btn) return;
    const label = btn.querySelector('span');
    const use = btn.querySelector('use');
    const key = app.paused ? 'pg.play' : 'pg.pause';
    if (label) label.textContent = t(key);
    if (use) use.setAttribute('href', app.paused ? '/static/icons.svg#ico-play' : '/static/icons.svg#ico-pause');
    btn.setAttribute('aria-label', t(key));
  };

  app.syncModeButtons = () => {
    for (const mode of Object.keys(MODE_BTN)) {
      const btn = $(MODE_BTN[mode]);
      if (!btn) continue;
      const on = mode === app.mode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };

  app.fillCameras = (mode) => {
    const select = app.cameraSelect;
    if (!select) return;
    const list = CAMERAS[mode] || CAMERAS['1d'];
    select.replaceChildren();
    for (const id of list) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = t(`camera.${id}`);
      select.appendChild(opt);
    }
    select.value = app.camera[mode] || list[0];
    select.disabled = mode === '1d';
  };

  app.showNotice = (text) => {
    if (!app.notice) return;
    app.notice.textContent = text;
    app.notice.hidden = false;
  };

  app.refreshVehicle = () => {
    let stages = 0;
    for (const base of [1, 7, 13]) {
      if (currentValue(app, base) > 0 || currentValue(app, base + 1) > 0) stages += 1;
    }
    app.stageCount = Math.max(1, Math.min(3, stages || 2));
    const gimbal = currentValue(app, 40);
    app.gimbalLimitRad = gimbal > 0 ? gimbal : 0.14;
  };

  app.renderOnce = () => {
    if (!app.renderer || typeof app.renderer.render !== 'function') return;
    app.renderer.render(app.frame, { events: app.events, paused: app.terminal ? true : app.paused, warp: app.warp });
  };

  app.presetName = (id) => {
    const preset = app.presetStore ? app.presetStore.get(id) : null;
    if (!preset) return id;
    return preset.builtin ? t(`presets.${preset.id}.name`) : preset.name;
  };

  return app;
}

export function maybeOpenTutorial(app) {
  if (readSetting('tutorialSeen', 'off') === 'on' || !app.tutorialModal || Layers.isOpen('tutorialModal')) return;
  if (Layers.top() !== null) {
    if ((app.tutorialTries || 0) < 60) {
      app.tutorialTries = (app.tutorialTries || 0) + 1;
      window.clearTimeout(app.tutorialTimer);
      app.tutorialTimer = window.setTimeout(() => maybeOpenTutorial(app), 300);
    }
    return;
  }
  app.tutorialTries = 0;
  const opener = $('modeBtn1d') || app.viewport;
  Layers.open('tutorialModal', opener, {
    onDismiss() {
      writeSetting('tutorialSeen', 'on', { source: 'playground' });
      announce(t('tutorial.done'));
    },
  });
}

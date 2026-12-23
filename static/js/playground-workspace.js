// Playground workspace: lower panel tabs, level-aware telemetry summary and Monte Carlo launcher.
import { t } from './i18n.js';
import { SLOT } from './renderer-contract.js';
import { getLevel } from './curriculum.js';

const OMEGA_E = 7.2921150e-5;
const TABS = ['telemetry', 'mc', 'equations'];
const TAB = { telemetry: 'pgTabTelemetry', mc: 'pgTabMc', equations: 'pgTabEquations' };
const PANEL = { telemetry: 'pgPanelTelemetry', mc: 'pgPanelMc', equations: 'pgPanelEquations' };
const $ = (id) => document.getElementById(id);

const num = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '-');
const vec = (v, d = 1) => `[${num(v[0], d)}, ${num(v[1], d)}, ${num(v[2], d)}]`;
const isFull = (level) => level === 'a-level' || level === 'university';

function ecefOf(f) {
  const theta = OMEGA_E * (f ? f[SLOT.t] : 0);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const x = f ? f[SLOT.rx] : 0;
  const y = f ? f[SLOT.ry] : 0;
  return [c * x + s * y, -s * x + c * y, f ? f[SLOT.rz] : 0];
}

function plainRows() {
  return [
    ['missions.live.time', (f) => `${num(f[SLOT.t], 1)} s`],
    ['missions.live.alt', (f) => `${num(f[SLOT.alt] / 1000, 1)} km`],
    ['missions.live.speed', (f) => `${num(Math.hypot(f[SLOT.vx], f[SLOT.vy], f[SLOT.vz]), 0)} m/s`],
    ['missions.live.stage', (f) => String(Math.trunc(f[SLOT.stage]) + 1)],
    ['missions.live.prop', (f) => `${num(f[SLOT.prop1] + f[SLOT.prop2] + f[SLOT.prop3], 0)} kg`],
  ];
}

function fullRows() {
  return [
    ['missions.live.time', (f) => `${num(f[SLOT.t], 2)} s`],
    ['missions.live.alt', (f) => `${num(f[SLOT.alt] / 1000, 2)} km`],
    ['pg.tel.eciPos', (f) => `${vec([f[SLOT.rx], f[SLOT.ry], f[SLOT.rz]], 0)} m`],
    ['pg.tel.eciVel', (f) => `${vec([f[SLOT.vx], f[SLOT.vy], f[SLOT.vz]], 1)} m/s`],
    ['pg.tel.ecefPos', (f) => `${vec(ecefOf(f), 0)} m`],
    ['pg.tel.quat', (f) => `[${num(f[SLOT.qw], 4)}, ${num(f[SLOT.qx], 4)}, ${num(f[SLOT.qy], 4)}, ${num(f[SLOT.qz], 4)}]`],
    ['pg.tel.ecc', (f) => (f[SLOT.ecc] > -1e8 ? num(f[SLOT.ecc], 4) : '-')],
  ];
}

export function initPlaygroundWorkspace(app) {
  function setTab(name) {
    const active = TABS.includes(name) ? name : 'telemetry';
    for (const tab of TABS) {
      const btn = $(TAB[tab]);
      const panel = $(PANEL[tab]);
      const on = tab === active;
      if (btn) {
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
        btn.classList.toggle('is-active', on);
      }
      if (panel) panel.hidden = !on;
    }
    document.documentElement.dataset.pgTab = active;
  }

  const tabsRoot = $('playgroundWorkspaceTabs');
  if (tabsRoot) {
    tabsRoot.addEventListener('click', (event) => {
      const btn = event.target instanceof Element ? event.target.closest('[data-pg-tab]') : null;
      if (btn) setTab(btn.getAttribute('data-pg-tab'));
    });
  }
  const mcOpen = $('mcOpenBtn');
  if (mcOpen) mcOpen.addEventListener('click', () => setTab('mc'));
  const eqBtn = $('equationsBtn');
  if (eqBtn) eqBtn.addEventListener('click', () => setTab('equations'));
  const mcTabBtn = $('pgMcTabBtn');
  if (mcTabBtn) mcTabBtn.addEventListener('click', () => { if (app.mc && app.mc.open) app.mc.open(); });
  app.openMonteCarlo = () => {
    setTab('mc');
    if (app.mc && app.mc.open) app.mc.open();
  };
  setTab('telemetry');

  const summary = $('pgTelemetrySummary');
  const list = $('pgTelemetryList');
  let mode = '';
  let cells = [];

  function render(frame) {
    if (!summary || !list) return;
    const full = isFull(getLevel());
    const want = full ? 'full' : 'plain';
    if (want !== mode) {
      mode = want;
      summary.dataset.telMode = want;
      list.replaceChildren();
      const defs = full ? fullRows() : plainRows();
      cells = defs.map(([key, fn]) => {
        const row = document.createElement('div');
        row.className = 'spec-row';
        const dt = document.createElement('dt');
        dt.textContent = t(key);
        const dd = document.createElement('dd');
        dd.className = 'mono tnum pg-tel-value';
        row.append(dt, dd);
        list.appendChild(row);
        return { dd, fn };
      });
    }
    const f = frame || app.frame;
    for (const cell of cells) cell.dd.textContent = cell.fn(f);
  }

  app.updateTelemetry = (frame) => render(frame || app.frame);

  window.addEventListener('rs:levelchange', () => {
    mode = '';
    render(app.frame);
  });
  window.addEventListener('rs:langchange', () => {
    mode = '';
    render(app.frame);
  });
  render(app.frame);
}

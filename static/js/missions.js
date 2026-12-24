// Missions page boot: schema load, mission cards, tune and live controls, live WASM grading hooks and the debrief.
import { t, formatNumber } from './i18n.js';
import { announce } from './shell.js';
import { SLOT } from './renderer-contract.js';
import { MISSIONS, REFERENCE_PRESETS } from './missions-data.js';
import { mergeDefaults, buildPairs } from './presets-schema.js';
import { createRunner } from './missions-runner.js';
import { initEquationsDrawer } from './equations-drawer.js';
import { buildCriteriaRows, renderCriteriaRows, showDebrief, renderMissionCards } from './missions-view.js';
import { mountTunePanel, mountLiveControls } from './mission-controls.js';
import { registerShortcuts } from './shortcuts.js';
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const app = {
  schema: null, mission: MISSIONS[0], rows: [], running: false, pendingPause: false, lastUi: 0, runSeq: 0,
  stageCalls: 0, tune: null, live: null,
  statusKey: 'missions.status.idle', statusVars: null,
  el: {
    select: $('missionSelect'), run: $('missionRunBtn'), reset: $('missionResetBtn'), status: $('missionStatus'),
    bodies: [$('msCriteriaBody'), $('msCriteriaDysBody')],
    briefTitle: $('msBriefMission'), objective: $('msObjective'), setup: $('msSetup'),
    limits: $('msLimits'), hint: $('msHint'), result: $('missionResult'),
    cards: $('missionCards'), tune: $('missionTunePanel'), live: $('missionLiveControls'),
    liveRows: {
      time: $('msLiveTime'), alt: $('msLiveAlt'), speed: $('msLiveSpeed'), mach: $('msLiveMach'),
      q: $('msLiveQ'), maxN: $('msLiveMaxN'), prop: $('msLiveProp'), stage: $('msLiveStage'),
    },
  },
};
function setStatus(key, vars) {
  app.statusKey = key;
  app.statusVars = vars || null;
  if (app.el.status) app.el.status.textContent = t(key, vars);
}
function setState(state) { root.dataset.rsState = state; }
function setText(el, value) { if (el) el.textContent = value; }

function baseValues(mission) {
  const base = REFERENCE_PRESETS[mission.presetId] || {};
  return mergeDefaults(app.schema, Object.assign({}, base, mission.overrides || {}));
}
function paramsFor(mission) {
  const values = app.tune ? app.tune.values() : baseValues(mission);
  return { pairs: buildPairs(app.schema, values), values };
}
function renderBrief() {
  const m = app.mission;
  setText(app.el.briefTitle, t(m.nameKey));
  setText(app.el.objective, t(m.objectiveKey));
  setText(app.el.setup, t(m.setupKey));
  setText(app.el.limits, t(m.criteriaKey));
  setText(app.el.hint, t(m.hintKey));
}
function renderSelect() {
  const sel = app.el.select;
  if (!sel) return;
  sel.replaceChildren();
  for (const m of MISSIONS) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = t(m.nameKey);
    sel.appendChild(opt);
  }
  sel.value = app.mission.id;
}
function resetLive() {
  const l = app.el.liveRows;
  for (const key of ['time', 'alt', 'speed', 'mach', 'q', 'maxN', 'prop', 'stage']) {
    if (l[key]) l[key].textContent = '0';
  }
  root.dataset.rsTime = '0.000';
}
function updateLive(live) {
  const l = app.el.liveRows;
  setText(l.time, `${live.t.toFixed(1)} s`);
  setText(l.alt, `${(live.alt / 1000).toFixed(2)} km`);
  setText(l.speed, `${live.speed.toFixed(1)} m/s`);
  setText(l.mach, live.mach.toFixed(2));
  setText(l.q, `${(live.q / 1000).toFixed(2)} kPa`);
  setText(l.maxN, `${live.maxN.toFixed(2)} g`);
  setText(l.prop, `${live.prop.toFixed(1)} kg`);
  setText(l.stage, live.stage < 4 ? t('missions.stage', { n: Math.trunc(live.stage) + 1 }) : t('missions.stage.none'));
}
function renderRows(rows) {
  app.rows = rows;
  renderCriteriaRows(app.el.bodies, rows);
}
const runner = createRunner({
  onTick(frame, acc) {
    const s = frame[SLOT.t];
    root.dataset.rsTime = Number.isFinite(s) ? s.toFixed(3) : '0.000';
    const now = performance.now();
    if (now - app.lastUi < 100) return;
    app.lastUi = now;
    renderRows(acc.rows(false));
    const live = acc.live();
    if (live) updateLive(live);
  },
  onDone(result, acc) {
    app.running = false;
    app.pendingPause = false;
    root.dataset.rsPaused = 'false';
    if (app.el.run) app.el.run.disabled = false;
    setState('done');
    renderRows(acc.rows(true));
    showDebrief(app.el.result, app.rows, result);
    const vars = { grade: result.grade, score: formatNumber(result.score, 1) };
    const key = result.pass ? 'missions.status.donePass' : 'missions.status.doneFail';
    setStatus(key, vars); announce(t(key, vars));
  },
});
function resetMission() {
  app.runSeq += 1;
  app.pendingPause = false;
  runner.stop();
  app.running = false;
  root.dataset.rsPaused = 'false';
  if (app.el.run) app.el.run.disabled = false;
  setState('idle');
  if (app.el.result) app.el.result.hidden = true;
  resetLive();
  if (app.live && typeof app.live.reset === 'function') app.live.reset();
  buildCriteriaRows(app.el.bodies, app.mission);
  app.rows = app.mission.criteria.map((c) => Object.assign({}, c, { value: null, state: 'pending' }));
  setStatus('missions.status.idle');
}
function selectMission(id, updateHash = true) {
  const next = MISSIONS.find((m) => m.id === id);
  if (!next) return;
  app.mission = next;
  root.dataset.rsMission = next.id;
  if (updateHash) {
    try { history.replaceState(null, '', `#${next.id}`); } catch (err) { /* URL update is optional */ }
  }
  renderBrief();
  renderMissionCards(app.el.cards, MISSIONS, app.mission.id);
  if (app.schema && app.tune) app.tune.setValues(baseValues(next));
  resetMission();
}
function stageMission() {
  const rc = runner.command(2, 0);
  app.stageCalls += 1;
  root.dataset.rsStageCalls = String(app.stageCalls);
  const key = rc === 0 ? 'pg.stage.done' : 'pg.stage.none';
  setStatus(key);
  announce(t(key));
}
function reportPause(paused) {
  root.dataset.rsPaused = paused ? 'true' : 'false';
  const key = paused ? 'pg.status.paused' : 'missions.status.running';
  setStatus(key);
  announce(t(key));
}

function toggleLaunchPause() {
  if (!app.running) {
    if (app.el.run && !app.el.run.disabled) app.el.run.click();
    return;
  }
  // Space can arrive while the WASM engine is still loading. Queue that pause for runner.start.
  if (!runner.isActive()) {
    app.pendingPause = !app.pendingPause;
    reportPause(app.pendingPause);
    return;
  }
  app.pendingPause = false;
  reportPause(runner.togglePause());
}
function onThrottle(percent) {
  root.dataset.rsThrottle = String(percent);
  if (app.running) runner.command(1, percent / 100);
}
function onPitch(deg) {
  root.dataset.rsPitch = String(deg);
  if (app.running) runner.command(5, Math.max(-1, Math.min(1, (deg * Math.PI) / 180)));
}
async function runMission() {
  if (app.running || !app.schema) return;
  const seq = ++app.runSeq;
  app.running = true;
  app.pendingPause = false;
  app.lastUi = 0;
  root.dataset.rsPaused = 'false';
  if (app.el.run) app.el.run.disabled = true;
  if (app.el.result) app.el.result.hidden = true;
  resetLive();
  buildCriteriaRows(app.el.bodies, app.mission);
  setState('running');
  setStatus('missions.status.running');
  const mission = app.mission;
  const { pairs, values } = paramsFor(mission);
  if (app.tune && app.tune.container) app.tune.container.dataset.lastApplied = app.tune.appliedText();
  const started = await runner.start(mission, pairs, values);
  if (seq !== app.runSeq) { runner.stop(); return; }
  if (!started.ok) {
    if (started.canceled) return;
    app.running = false; if (app.el.run) app.el.run.disabled = false; setState('idle');
    const errKey = started.error || 'missions.status.loadFail';
    setStatus(errKey); announce(t(errKey));
    return;
  }
  if (app.live && runner.isActive()) {
    const throttle = app.live.throttle();
    const pitch = app.live.pitch();
    root.dataset.rsThrottle = String(throttle);
    root.dataset.rsPitch = String(pitch);
    if (throttle !== 100) runner.command(1, throttle / 100);
    if (pitch !== 0) runner.command(5, Math.max(-1, Math.min(1, (pitch * Math.PI) / 180)));
  }
  if (app.pendingPause && runner.isActive()) {
    const paused = runner.togglePause(); app.pendingPause = false;
    root.dataset.rsPaused = paused ? 'true' : 'false';
  }
}
async function boot() {
  initEquationsDrawer('#equationsBtn');
  const hash = (location.hash || '').replace('#', '');
  const fromHash = MISSIONS.find((m) => m.id === hash);
  if (fromHash) app.mission = fromHash;
  root.dataset.rsMission = app.mission.id;
  root.dataset.rsStageCalls = '0';
  renderSelect();
  renderBrief();
  renderMissionCards(app.el.cards, MISSIONS, app.mission.id);
  buildCriteriaRows(app.el.bodies, app.mission);
  app.rows = app.mission.criteria.map((c) => Object.assign({}, c, { value: null, state: 'pending' }));
  setState('idle');
  resetLive();
  setStatus('missions.status.idle');
  app.live = mountLiveControls(app.el.live, { onThrottle, onPitch, onStage: stageMission });
  root.dataset.rsThrottle = '100';
  root.dataset.rsPitch = '0';
  registerShortcuts('shortcuts.group.missions', [
    { keys: 'Space', descriptionKey: 'shortcuts.ms.launchPause', handler: toggleLaunchPause },
    { keys: 'r', descriptionKey: 'shortcuts.ms.reset', handler: () => { const b = $('missionResetBtn'); if (b) b.click(); } },
    { keys: 's', descriptionKey: 'shortcuts.ms.stage', handler: () => { const b = $('missionStageBtn'); if (b) b.click(); } },
    { keys: 'w', descriptionKey: 'shortcuts.ms.throttleUp', handler: () => app.live.adjustThrottle(5) },
    { keys: 'ArrowUp', descriptionKey: 'shortcuts.ms.throttleUp', handler: () => app.live.adjustThrottle(5) },
    { keys: 'x', descriptionKey: 'shortcuts.ms.throttleDown', handler: () => app.live.adjustThrottle(-5) },
    { keys: 'ArrowDown', descriptionKey: 'shortcuts.ms.throttleDown', handler: () => app.live.adjustThrottle(-5) },
    { keys: 'ArrowLeft', descriptionKey: 'shortcuts.ms.pitchDown', handler: () => app.live.adjustPitch(-1) },
    { keys: 'ArrowRight', descriptionKey: 'shortcuts.ms.pitchUp', handler: () => app.live.adjustPitch(1) },
  ]);
  if (app.el.cards) app.el.cards.addEventListener('click', (event) => {
    const card = event.target instanceof Element ? event.target.closest('[data-mission-card]') : null;
    if (card) selectMission(card.getAttribute('data-mission-card'));
  });
  if (app.el.select) app.el.select.addEventListener('change', () => selectMission(app.el.select.value));
  if (app.el.run) app.el.run.addEventListener('click', runMission);
  if (app.el.reset) app.el.reset.addEventListener('click', () => {
    resetMission();
    announce(t('missions.status.aborted'));
  });
  const replay = $('msReplayBtn');
  const next = $('msNextBtn');
  if (replay) replay.addEventListener('click', runMission);
  if (next) next.addEventListener('click', () => {
    const i = MISSIONS.findIndex((m) => m.id === app.mission.id);
    selectMission(MISSIONS[(i + 1) % MISSIONS.length].id);
  });
  window.addEventListener('rs:langchange', () => {
    renderSelect();
    renderBrief();
    renderMissionCards(app.el.cards, MISSIONS, app.mission.id);
    if (app.rows.length) renderRows(app.rows);
    if (app.statusKey) setStatus(app.statusKey, app.statusVars);
  });
  try {
    const res = await fetch('/schema/parameters.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('schema');
    app.schema = await res.json();
    app.tune = mountTunePanel(app.el.tune, app.schema);
    app.tune.setValues(baseValues(app.mission));
  } catch (err) {
    setStatus('missions.status.loadFail');
    if (app.el.run) app.el.run.disabled = true;
  }
}
boot();

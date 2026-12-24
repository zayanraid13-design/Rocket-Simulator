// Mission controls: level-filtered parameter tune panel and live throttle, pitch and stage controls.
import { applyI18n } from './i18n.js';
import { isParamVisible, getLevel } from './curriculum.js';
import { defaultsMap, paramList } from './presets-schema.js';

export function mountTunePanel(container, schema, options = {}) {
  if (!container) return { values: () => ({}), setValues() {}, appliedText: () => '', container: null };
  const params = paramList(schema);
  const values = defaultsMap(schema);
  const rows = new Map();
  const inputs = new Map();
  const outs = new Map();
  const dirty = new Set();
  container.innerHTML =
    '<div class="panel-head"><h2 data-i18n="missions.tune.title">Tune parameters</h2></div>' +
    '<div class="panel-body"><p class="field-hint" data-i18n="missions.tune.hint"></p>' +
    '<div class="ms-tune-list" role="group" data-i18n-aria="missions.tune.title"></div></div>';
  const list = container.querySelector('.ms-tune-list');
  for (const p of params) {
    const sid = Number(p.sid);
    const id = `mission-tune-${sid}`;
    const row = document.createElement('div');
    row.className = 'ms-tune-row';
    row.setAttribute('data-tune-row', String(sid));
    const label = document.createElement('label');
    label.setAttribute('for', id);
    label.setAttribute('data-i18n', `param.${p.id}.label`);
    const ctl = document.createElement('div');
    ctl.className = 'ms-tune-control';
    const range = document.createElement('input');
    range.type = 'range';
    range.id = id;
    range.setAttribute('data-tune-slider', String(sid));
    range.min = String(p.min);
    range.max = String(p.max);
    range.step = String(p.step);
    range.value = String(values[sid]);
    range.setAttribute('data-i18n-aria', `param.${p.id}.label`);
    const out = document.createElement('output');
    out.className = 'mono tnum';
    out.setAttribute('for', id);
    out.setAttribute('data-tune-out', String(sid));
    out.textContent = String(values[sid]);
    ctl.append(range, out);
    row.append(label, ctl);
    list.appendChild(row);
    rows.set(sid, row);
    inputs.set(sid, range);
    outs.set(sid, out);
    range.addEventListener('input', () => {
      const n = Number(range.value);
      if (!Number.isFinite(n)) return;
      values[sid] = n;
      out.textContent = String(n);
      dirty.add(sid);
      container.dataset.tuneDirty = 'true';
      if (typeof options.onEdit === 'function') options.onEdit(sid, n);
    });
  }

  function markLevel() {
    const lvl = getLevel();
    let visible = 0;
    for (const p of params) {
      const sid = Number(p.sid);
      const row = rows.get(sid);
      const hide = !isParamVisible(sid, lvl);
      if (row) {
        if (hide) row.setAttribute('data-tier-hidden', 'true');
        else row.removeAttribute('data-tier-hidden');
      }
      if (!hide) visible += 1;
    }
    container.dataset.tuneVisible = String(visible);
    container.dataset.tuneLevel = lvl;
  }

  function setValues(next) {
    for (const p of params) {
      const sid = Number(p.sid);
      if (next && next[sid] !== undefined && Number.isFinite(Number(next[sid]))) values[sid] = Number(next[sid]);
      const range = inputs.get(sid);
      const out = outs.get(sid);
      if (range) range.value = String(values[sid]);
      if (out) out.textContent = String(values[sid]);
    }
    dirty.clear();
    delete container.dataset.tuneDirty;
    delete container.dataset.lastApplied;
  }

  function appliedText() {
    const parts = [];
    for (const sid of Array.from(dirty).sort((a, b) => a - b)) parts.push(`${sid}=${values[sid]}`);
    return parts.join(';');
  }

  window.addEventListener('rs:levelchange', markLevel);
  window.addEventListener('rs:langchange', () => {
    applyI18n(container);
    markLevel();
  });
  applyI18n(container);
  markLevel();
  return {
    values: () => Object.assign({}, values),
    setValues,
    appliedText,
    markLevel,
    container,
  };
}

export function mountLiveControls(container, handlers = {}) {
  if (!container) return { adjustThrottle() {}, adjustPitch() {}, throttle: () => 100, pitch: () => 0, reset() {} };
  let throttle = 100;
  let pitch = 0;
  container.innerHTML =
    '<div class="panel-head"><h2 data-i18n="missions.liveControls.title">Live controls</h2></div>' +
    '<div class="panel-body ms-live-controls">' +
    '<div class="ms-control-row"><label for="missionThrottleSlider" data-i18n="missions.liveControls.throttle">Throttle</label>' +
    '<input type="range" id="missionThrottleSlider" min="0" max="100" step="5" value="100">' +
    '<output id="missionThrottleOut" for="missionThrottleSlider" class="mono tnum">100%</output></div>' +
    '<div class="ms-control-row"><label for="missionPitchSlider" data-i18n="missions.liveControls.pitch">Pitch</label>' +
    '<input type="range" id="missionPitchSlider" min="-15" max="15" step="1" value="0">' +
    '<output id="missionPitchOut" for="missionPitchSlider" class="mono tnum">0 deg</output></div>' +
    '<div class="ms-actions"><button type="button" class="btn btn-secondary" id="missionStageBtn" data-i18n="missions.liveControls.stage">Stage</button></div>' +
    '</div>';
  applyI18n(container);
  const throttleEl = container.querySelector('#missionThrottleSlider');
  const pitchEl = container.querySelector('#missionPitchSlider');
  const throttleOut = container.querySelector('#missionThrottleOut');
  const pitchOut = container.querySelector('#missionPitchOut');
  const stageBtn = container.querySelector('#missionStageBtn');

  function paintThrottle() {
    if (throttleOut) throttleOut.textContent = `${throttle}%`;
    if (throttleEl && Number(throttleEl.value) !== throttle) throttleEl.value = String(throttle);
  }
  function paintPitch() {
    if (pitchOut) pitchOut.textContent = `${pitch} deg`;
    if (pitchEl && Number(pitchEl.value) !== pitch) pitchEl.value = String(pitch);
  }
  function setThrottle(value) {
    const n = Math.max(0, Math.min(100, Math.round(Number(value) / 5) * 5));
    throttle = Number.isFinite(n) ? n : 100;
    paintThrottle();
    if (typeof handlers.onThrottle === 'function') handlers.onThrottle(throttle);
  }
  function setPitch(value) {
    const n = Math.max(-15, Math.min(15, Math.round(Number(value))));
    pitch = Number.isFinite(n) ? n : 0;
    paintPitch();
    if (typeof handlers.onPitch === 'function') handlers.onPitch(pitch);
  }
  if (throttleEl) throttleEl.addEventListener('input', () => setThrottle(throttleEl.value));
  if (pitchEl) pitchEl.addEventListener('input', () => setPitch(pitchEl.value));
  if (stageBtn) stageBtn.addEventListener('click', () => {
    if (typeof handlers.onStage === 'function') handlers.onStage();
  });
  window.addEventListener('rs:langchange', () => applyI18n(container));
  paintThrottle();
  paintPitch();
  function reset() {
    throttle = 100;
    pitch = 0;
    paintThrottle();
    paintPitch();
    if (typeof handlers.onThrottle === 'function') handlers.onThrottle(throttle);
    if (typeof handlers.onPitch === 'function') handlers.onPitch(pitch);
  }
  return {
    adjustThrottle(delta) { setThrottle(throttle + Number(delta || 0)); },
    adjustPitch(delta) { setPitch(pitch + Number(delta || 0)); },
    throttle: () => throttle,
    pitch: () => pitch,
    reset,
  };
}

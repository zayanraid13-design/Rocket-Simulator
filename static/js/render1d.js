// 1D renderer: SVG altitude tape, tabular readouts, force bars, stage strip and an HTML telemetry table.
import { SLOT, FLAG, flagOn, fmt, fmtTime, liveRegion } from './renderer-contract.js';
import { t, applyI18n } from './i18n.js';

const R_E = 6378137;
const G0 = 9.80665;
const TAPE_TOP = 18;
const TAPE_BOT = 464;
const KM_STEPS = [120, 160, 200, 250, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 5000];
const READOUTS = [
  ['time', 'r.time'], ['alt', 'r.altitude'], ['vs', 'r.vspeed'], ['range', 'r.downrange'], ['mach', 'r.mach'], ['q', 'r.q'],
  ['accel', 'r.accel'], ['heat', 'r.heat'], ['stage', 'r.stage'], ['prop', 'r.prop'], ['thrust', 'r.thrust'], ['drag', 'r.drag'],
];
const BARS = [['thrust', 'r.thrust'], ['drag', 'r.drag'], ['lift', 'r.lift'], ['weight', 'r.weight']];

function niceTop(km) {
  if (!Number.isFinite(km) || km <= 0) return 120;
  for (const step of KM_STEPS) {
    if (km <= step) return step;
  }
  return Math.ceil(km / 1000) * 1000;
}

function verticalSpeed(f) {
  const rl = Math.hypot(f[SLOT.rx], f[SLOT.ry], f[SLOT.rz]) || 1;
  return (f[SLOT.rx] * f[SLOT.vx] + f[SLOT.ry] * f[SLOT.vy] + f[SLOT.rz] * f[SLOT.vz]) / rl;
}

function altOf(x, y, z) {
  return Math.hypot(x, y, z) - R_E;
}

function valueText(id, f, st) {
  switch (id) {
    case 'time': return fmtTime(f[SLOT.t]);
    case 'alt': return `${fmt(f[SLOT.alt] / 1000, 2)} km`;
    case 'vs': return `${fmt(verticalSpeed(f), 1)} m/s`;
    case 'range': return `${fmt(f[SLOT.range] / 1000, 1)} km`;
    case 'mach': return fmt(f[SLOT.mach], 2);
    case 'q': return `${fmt(f[SLOT.q] / 1000, 1)} kPa`;
    case 'accel': return `${fmt(Math.hypot(f[SLOT.ax], f[SLOT.ay], f[SLOT.az]) / G0, 2)} g`;
    case 'heat': return `${fmt(f[SLOT.heat] / 1000, 1)} kW/m\u00B2`;
    case 'stage': {
      const idx = Math.trunc(f[SLOT.stage]);
      return idx >= 4 ? '-' : t('r.stage.count', { n: idx + 1 });
    }
    case 'prop': return `${fmt(st.propPct, 0)}%`;
    case 'thrust': return `${fmt(f[SLOT.thrust] / 1000, 1)} kN`;
    case 'drag': return `${fmt(f[SLOT.drag] / 1000, 1)} kN`;
    default: return '-';
  }
}

function markup(uid) {
  const readouts = READOUTS.map(([id, key]) =>
    `<div class="rs-readout"><span class="rs-readout-label" data-i18n="${key}"></span><span class="rs-readout-value" data-ro="${id}">-</span></div>`).join('');
  const bars = BARS.map(([force, key]) =>
    `<li class="rs-bar" data-force="${force}"><span class="rs-bar-label" data-i18n="${key}"></span>` +
    `<span class="rs-bar-track"><span class="rs-bar-fill"></span></span><span class="rs-bar-value">-</span></li>`).join('');
  const rows = READOUTS.map(([id, key]) =>
    `<tr><th scope="row" data-i18n="${key}"></th><td class="tnum mono" data-cell="${id}">-</td></tr>`).join('');
  return `<svg class="rs-tape" viewBox="0 0 160 480" role="img" aria-labelledby="${uid}-title ${uid}-desc">
    <title id="${uid}-title" data-i18n="r.tape"></title>
    <desc id="${uid}-desc" data-i18n="r.tape.desc"></desc>
    <rect class="rs-tape-atmo" data-tape="atmo" x="0" y="${TAPE_BOT}" width="160" height="0"></rect>
    <line class="rs-tape-line" x1="122" y1="${TAPE_TOP}" x2="122" y2="${TAPE_BOT}"></line>
    <g data-tape="grid"></g>
    <line class="rs-tape-line" data-tape="karman" x1="6" y1="0" x2="122" y2="0" stroke-dasharray="4 3"></line>
    <text data-tape="karmanText" x="8" y="0">100 km</text>
    <line class="rs-tape-pad" x1="6" y1="${TAPE_BOT}" x2="122" y2="${TAPE_BOT}"></line>
    <line class="rs-tape-mark-apo" data-tape="apo" x1="110" y1="0" x2="122" y2="0" stroke-width="3" visibility="hidden"></line>
    <circle class="rs-tape-mark" data-tape="mach" cx="118" cy="0" r="2.5" visibility="hidden"></circle>
    <circle class="rs-tape-mark-q" data-tape="maxq" cx="110" cy="0" r="2.5" visibility="hidden"></circle>
    <use class="rs-tape-rocket" data-tape="rocket" href="/static/icons.svg#ico-rocket-up" x="16" y="440" width="28" height="28"></use>
  </svg>
  <div class="rs-1d-main">
    <div class="rs-readout-grid">${readouts}</div>
    <ul class="rs-bars">${bars}</ul>
    <ul class="rs-stage-strip" data-stage-strip></ul>
    <div class="table-wrap"><table class="data-table dys-table rs-1d-table"><caption data-i18n="r.1d.table"></caption><tbody>${rows}</tbody></table></div>
  </div>
  <p class="rs-paused-tag" data-paused hidden data-i18n="r.paused"></p>`;
}

export function mount(el, sim, options = {}) {
  const uid = 'rs1dTape';
  const stageCount = Math.max(1, Math.min(4, Number(options.stageCount) || 2));
  const live = liveRegion(el);
  el.classList.add('rs-1d');
  el.innerHTML = markup(uid);
  applyI18n(el);
  const tape = el.querySelector('.rs-tape');
  const grid = tape.querySelector('[data-tape="grid"]');
  const atmo = tape.querySelector('[data-tape="atmo"]');
  const karman = tape.querySelector('[data-tape="karman"]');
  const karmanText = tape.querySelector('[data-tape="karmanText"]');
  const apoEl = tape.querySelector('[data-tape="apo"]');
  const machEl = tape.querySelector('[data-tape="mach"]');
  const maxqEl = tape.querySelector('[data-tape="maxq"]');
  const rocketEl = tape.querySelector('[data-tape="rocket"]');
  const strip = el.querySelector('[data-stage-strip]');
  const pauseTag = el.querySelector('[data-paused]');
  const roNodes = {};
  for (const [id] of READOUTS) roNodes[id] = el.querySelector(`[data-ro="${id}"]`);
  const cellNodes = {};
  for (const [id] of READOUTS) cellNodes[id] = el.querySelector(`[data-cell="${id}"]`);
  const barNodes = {};
  for (const [force] of BARS) {
    const li = el.querySelector(`.rs-bar[data-force="${force}"]`);
    barNodes[force] = { fill: li.querySelector('.rs-bar-fill'), value: li.querySelector('.rs-bar-value') };
  }
  let stageNodes = [];
  function buildStages() {
    strip.innerHTML = Array.from({ length: stageCount }, (_, i) =>
      `<li class="rs-stage" data-stage="${i}"><span class="rs-stage-name"></span><span class="rs-stage-stat"></span></li>`).join('');
    stageNodes = Array.from(strip.children);
  }
  buildStages();

  const st = { maxProp: 0, maxStage: [0, 0, 0, 0], propPct: 0 };
  let top = 120;
  let lastTop = 0;
  let paused = true;
  let first = true;
  let lastT = -1;
  let lastPaused = null;
  let liveT = -1;
  let livePaused = null;
  let liveTerm = false;

  function rebuildGrid() {
    const stepKm = top <= 200 ? 20 : top <= 500 ? 50 : 100;
    let html = '';
    for (let km = 0; km <= top; km += stepKm) {
      const y = (TAPE_BOT - (km / top) * (TAPE_BOT - TAPE_TOP)).toFixed(1);
      html += `<line class="rs-tape-grid" x1="114" y1="${y}" x2="122" y2="${y}"></line>`;
      if (km > 0) html += `<text x="154" y="${(Number(y) + 3).toFixed(1)}" text-anchor="end">${km}</text>`;
    }
    grid.innerHTML = html;
  }

  function updateTape(f, events) {
    const alt = Number.isFinite(f[SLOT.alt]) ? f[SLOT.alt] : 0;
    const apo = f[SLOT.apo];
    const apoM = Number.isFinite(apo) && apo > 0 ? apo : 0;
    top = niceTop(Math.max(alt, apoM) / 1000);
    if (top !== lastTop) {
      lastTop = top;
      rebuildGrid();
    }
    const yAt = (m) => Math.max(TAPE_TOP - 14, Math.min(TAPE_BOT - 16, TAPE_BOT - (Math.max(0, m) / 1000 / top) * (TAPE_BOT - TAPE_TOP)));
    const y100 = yAt(100000);
    atmo.setAttribute('y', y100.toFixed(1));
    atmo.setAttribute('height', Math.max(0, TAPE_BOT - y100).toFixed(1));
    karman.setAttribute('y1', y100.toFixed(1));
    karman.setAttribute('y2', y100.toFixed(1));
    karmanText.setAttribute('y', (y100 - 3).toFixed(1));
    if (apoM > 0 && apoM <= top * 1000) {
      const y = yAt(apoM).toFixed(1);
      apoEl.setAttribute('y1', y);
      apoEl.setAttribute('y2', y);
      apoEl.setAttribute('visibility', 'visible');
    } else {
      apoEl.setAttribute('visibility', 'hidden');
    }
    let machAlt = NaN;
    let maxqAlt = NaN;
    for (const ev of events) {
      if (ev.code === 3 && Number.isNaN(machAlt)) machAlt = altOf(ev.x, ev.y, ev.z);
      if (ev.code === 2 && Number.isNaN(maxqAlt)) maxqAlt = altOf(ev.x, ev.y, ev.z);
    }
    const place = (node, altM) => {
      if (Number.isFinite(altM) && altM >= 0 && altM <= top * 1000) {
        node.setAttribute('cy', yAt(altM).toFixed(1));
        node.setAttribute('visibility', 'visible');
      } else {
        node.setAttribute('visibility', 'hidden');
      }
    };
    place(machEl, machAlt);
    place(maxqEl, maxqAlt);
    rocketEl.setAttribute('y', (yAt(alt) - 14).toFixed(1));
  }

  function updateStats(f) {
    let total = 0;
    for (let i = 0; i < 4; i += 1) {
      const raw = f[SLOT.prop1 + i];
      const p = Number.isFinite(raw) && raw > 0 ? raw : 0;
      total += p;
      if (p > st.maxStage[i]) st.maxStage[i] = p;
    }
    if (total > st.maxProp) st.maxProp = total;
    st.propPct = st.maxProp > 0 ? (100 * total) / st.maxProp : 0;
  }

  function updateReadouts(f) {
    for (const [id] of READOUTS) {
      const text = valueText(id, f, st);
      roNodes[id].textContent = text;
      cellNodes[id].textContent = text;
    }
    const mag = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    const mags = { thrust: mag(f[SLOT.thrust]), drag: mag(f[SLOT.drag]), lift: mag(f[SLOT.lift]), weight: mag(f[SLOT.mass] * f[SLOT.gravity]) };
    const maxMag = Math.max(mags.thrust, mags.drag, mags.lift, mags.weight, 1000);
    for (const [force] of BARS) {
      barNodes[force].fill.style.inlineSize = `${((100 * mags[force]) / maxMag).toFixed(1)}%`;
      barNodes[force].value.textContent = `${fmt(mags[force] / 1000, 1)} kN`;
    }
    const active = Math.trunc(f[SLOT.stage]);
    stageNodes.forEach((li, i) => {
      const rawProp = f[SLOT.prop1 + i];
      const prop = Number.isFinite(rawProp) && rawProp > 0 ? rawProp : 0;
      const pct = st.maxStage[i] > 0 ? Math.round((100 * prop) / st.maxStage[i]) : 0;
      const isActive = i === active;
      const spent = i < active || active >= 4;
      li.classList.toggle('is-active', isActive);
      li.classList.toggle('is-spent', spent && !isActive);
      li.querySelector('.rs-stage-name').textContent = t('r.stage.count', { n: i + 1 });
      const stateKey = isActive ? 'r.stage.active' : spent ? 'r.stage.spent' : 'r.stage.standby';
      li.querySelector('.rs-stage-stat').textContent = `${t(stateKey)} ${pct}%`;
    });
  }

  function summary(f) {
    return `${fmtTime(f[SLOT.t])}. ${t('r.altitude')} ${fmt(f[SLOT.alt] / 1000, 1)} km. ${t('r.mach')} ${fmt(f[SLOT.mach], 2)}.`;
  }

  function updateLive(f, pausedNow) {
    if (f[SLOT.seq] <= 0 && f[SLOT.t] <= 0) return;
    const now = f[SLOT.t];
    const terminal = flagOn(f, FLAG.LANDED) || flagOn(f, FLAG.CRASHED);
    if (livePaused === null) {
      livePaused = pausedNow;
      liveT = now;
      live.say(summary(f));
      return;
    }
    if (pausedNow !== livePaused) {
      livePaused = pausedNow;
      live.say(t(pausedNow ? 'r.live.paused' : 'r.live.resumed', { t: fmt(now, 1) }));
      return;
    }
    if (terminal && !liveTerm) {
      liveTerm = true;
      live.say(t(flagOn(f, FLAG.LANDED) ? 'r.live.touchdown' : 'r.live.crash', { t: fmt(now, 1), vv: fmt(verticalSpeed(f), 2) }));
      return;
    }
    if (!pausedNow && now - liveT >= 2) {
      liveT = now;
      live.say(summary(f));
    }
  }

  function render(frame, meta = {}) {
    const f = frame;
    const events = meta.events || [];
    paused = !!meta.paused;
    pauseTag.hidden = !paused;
    updateStats(f);
    const now = f[SLOT.t];
    if (first || paused !== lastPaused || now < lastT - 1e-6 || now - lastT >= 0.2) {
      updateTape(f, events);
      updateReadouts(f);
      lastT = now;
    }
    updateLive(f, paused);
    lastPaused = paused;
    first = false;
  }

  function setPaused(value) { paused = !!value; pauseTag.hidden = !paused; }

  function onLang() {
    applyI18n(el);
    lastT = -1;
    lastPaused = !paused;
  }

  function destroy() {
    window.removeEventListener('rs:langchange', onLang);
    el.classList.remove('rs-1d');
    el.replaceChildren();
  }

  window.addEventListener('rs:langchange', onLang);
  void sim;
  return {
    mode: '1d',
    views: () => ['tape'],
    setView: () => {},
    setPaused,
    render,
    resize: () => {},
    destroy,
  };
}

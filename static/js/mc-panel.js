// Monte Carlo panel: pre-warmed worker pool, progress, cancel, stats table and histogram.
import { t, applyI18n } from './i18n.js';
import { readSetting, writeSetting } from './storage-keys.js';
import { Layers } from './modals.js';
import { readTheme } from './renderer-contract.js';
import { formatStat } from './mc-stats.js';
import { drawHistogram } from './mc-histogram.js';
import { computeStats } from './mc-math.js';
import { createPool, poolSize, runDirect } from './mc-pool.js';

const MAX_RUNS = 500;
const MAX_SEED = 0xFFFFFFFF;
const DEFAULT_CFG = Object.freeze({ runs: 100, seed: 0, metric: 'apoapsis' });
const METRICS = Object.freeze({
  apoapsis: { id: 3, scale: 0.001, unitKey: 'mc.unit.apoapsis' },
  periapsis: { id: 4, scale: 0.001, unitKey: 'mc.unit.periapsis' },
  max_q: { id: 5, scale: 0.001, unitKey: 'mc.unit.max_q' },
  max_mach: { id: 6, scale: 1, unitKey: 'mc.unit.max_mach' },
  max_g: { id: 7, scale: 1, unitKey: 'mc.unit.max_g' },
  max_heat: { id: 8, scale: 0.001, unitKey: 'mc.unit.max_heat' },
  prop_remaining: { id: 9, scale: 1, unitKey: 'mc.unit.prop_remaining' },
  target_miss: { id: 10, scale: 1, unitKey: 'mc.unit.target_miss' },
});
const hasMetric = (key) => Object.prototype.hasOwnProperty.call(METRICS, key);

function loadCfg() {
  let stored = null;
  try { stored = readSetting('mcConfig', null); } catch (err) { stored = null; }
  const src = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  const runs = Number(src.runs);
  const seed = Number(src.seed);
  return {
    runs: Number.isInteger(runs) && runs >= 1 && runs <= MAX_RUNS ? runs : DEFAULT_CFG.runs,
    seed: Number.isInteger(seed) && seed >= 0 && seed <= MAX_SEED ? seed : DEFAULT_CFG.seed,
    metric: hasMetric(src.metric) ? src.metric : DEFAULT_CFG.metric,
  };
}

function readInputs(els, cfg) {
  const runs = Number(els.runs ? String(els.runs.value).trim() : cfg.runs);
  const seed = Number(els.seed ? String(els.seed.value).trim() : cfg.seed);
  const metric = els.metric ? els.metric.value : cfg.metric;
  if (!Number.isInteger(runs) || runs < 1 || runs > MAX_RUNS) return { ok: false, field: 'runs' };
  if (!Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) return { ok: false, field: 'seed' };
  if (!hasMetric(metric)) return { ok: false, field: 'metric' };
  return { ok: true, runs, seed, metric };
}

function markField(el, invalid) {
  if (!el) return;
  if (invalid) el.setAttribute('aria-invalid', 'true');
  else el.removeAttribute('aria-invalid');
}

function paramsPairs(bridge, schema) {
  const pairs = [];
  const current = bridge && typeof bridge.getParams === 'function' ? bridge.getParams() : null;
  if (current && typeof current === 'object') {
    const keys = Object.keys(current).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    for (const sid of keys) {
      const value = Number(current[sid]);
      if (Number.isFinite(value)) pairs.push(sid, value);
    }
    if (pairs.length) return pairs;
  }
  for (const p of schema && Array.isArray(schema.parameters) ? schema.parameters : []) {
    if (Number.isFinite(p.sid) && Number.isFinite(p.default)) pairs.push(p.sid, p.default);
  }
  return pairs;
}

export function mountMonteCarloPanel(container, { bridge, schema, getThemeTokens } = {}) {
  const els = {
    run: container.querySelector('#mcRunBtn'), cancel: container.querySelector('#mcCancelBtn'),
    progress: container.querySelector('#mcProgressBar'), progressText: container.querySelector('#mcProgressText'),
    table: container.querySelector('#mcStatsTable'), canvas: container.querySelector('#mcCanvas'),
    legacy: container.querySelector('#mcHistogramCanvas'), runs: container.querySelector('#mcRuns'),
    seed: container.querySelector('#mcSeed'), metric: container.querySelector('#mcMetric'),
    status: container.querySelector('#mcStatus'),
  };
  const cfg = loadCfg();
  if (els.runs) els.runs.value = String(cfg.runs);
  if (els.seed) els.seed.value = String(cfg.seed);
  if (els.metric) els.metric.value = cfg.metric;
  const abort = new AbortController();
  const pool = createPool(poolSize());
  let destroyed = false, running = false, token = 0;
  let lastResult = null, lastSeed = cfg.seed;
  let lastProgress = { done: 0, total: 0 };

  function tokensOf() {
    try {
      if (typeof getThemeTokens === 'function') {
        const tokens = getThemeTokens();
        if (tokens && typeof tokens === 'object') return tokens;
      }
    } catch (err) { /* shared reader below */ }
    try { return readTheme(); } catch (err) { return {}; }
  }
  function setStatus(text) { if (els.status) els.status.textContent = text; }
  function setProgress(done, total) {
    lastProgress = { done: done || 0, total: total || 0 };
    if (els.progress) {
      els.progress.max = String(Math.max(1, total || 0));
      els.progress.value = String(done || 0);
    }
    if (els.progressText) {
      els.progressText.textContent = total ? t('mc.progress', { done: done || 0, total }) : '0 / 0';
    }
  }
  function setRunning(on) {
    running = !!on;
    if (els.run) els.run.disabled = running;
    if (els.cancel) els.cancel.disabled = !running;
  }
  function renderStats(result) {
    lastResult = result;
    if (!els.table) return;
    const body = els.table.tBodies && els.table.tBodies.length ? els.table.tBodies[0] : els.table;
    body.replaceChildren();
    const meta = METRICS[result.metricKey] || METRICS.apoapsis;
    const unit = t(meta.unitKey);
    const rows = [
      [t('mc.runsLabel'), String(result.completed), false],
      [t('mc.p5'), formatStat(result.stats.p5), true],
      [t('mc.p50'), formatStat(result.stats.p50), true],
      [t('mc.p95'), formatStat(result.stats.p95), true],
      [t('mc.min'), formatStat(result.stats.min), true],
      [t('mc.max'), formatStat(result.stats.max), true],
    ];
    for (const [label, value, withUnit] of rows) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.setAttribute('scope', 'row');
      th.textContent = label;
      const td = document.createElement('td');
      td.className = 'tnum mono';
      td.textContent = withUnit ? `${value} ${unit}` : value;
      tr.append(th, td);
      body.appendChild(tr);
    }
  }
  function redraw(tokens) {
    if (!lastResult) return;
    const samples = lastResult.stats.samples;
    if (els.canvas) drawHistogram(els.canvas, samples, tokens);
    if (els.legacy) drawHistogram(els.legacy, samples, tokens);
  }
  function finishError(detail, runId) {
    if (destroyed || (runId !== undefined && runId !== token)) return;
    setRunning(false);
    setStatus(`${t('mc.error')}${detail ? ` ${detail}` : ''}`);
  }
  function complete(runId, picked, metric, metricKey, values, runStart) {
    if (destroyed || runId !== token) return;
    const stats = computeStats(values, metric.scale, picked.runs);
    if (!(stats && stats.n > 0)) { setStatus(t('mc.empty')); setRunning(false); return; }
    setProgress(picked.runs, picked.runs);
    const tokens = tokensOf();
    renderStats({
      stats, completed: picked.runs, metricKey, seed: picked.seed, runs: picked.runs, tokens,
    });
    redraw(tokens);
    setStatus(t('mc.done', { n: picked.runs, total: picked.runs }));
    setRunning(false);
    window.requestAnimationFrame(() => {
      if (!destroyed) window.__lastMcDurationMs = performance.now() - runStart;
    });
  }
  async function execute(runId, picked, metric, pairs) {
    const runStart = performance.now();
    const opts = {
      total: picked.runs, seed: picked.seed, pairs, metricId: metric.id,
      scale: metric.scale, metricKey: picked.metric,
      onProgress: (done, total) => { if (!destroyed && runId === token) setProgress(done, total); },
      isCanceled: () => destroyed || runId !== token,
    };
    let outcome = null;
    try {
      outcome = await pool.run(opts);
    } catch (err) {
      if (destroyed || runId !== token) return;
      try {
        outcome = await runDirect(opts);
      } catch (err2) {
        finishError(err2 && err2.message ? err2.message : '', runId);
        return;
      }
    }
    if (destroyed || runId !== token || !outcome || outcome.canceled) return;
    const values = outcome.values instanceof Float64Array ? outcome.values : Float64Array.from(outcome.values || []);
    complete(runId, picked, metric, picked.metric, values, runStart);
  }
  function onRun() {
    if (destroyed || running) return;
    const picked = readInputs(els, cfg);
    markField(els.runs, picked.field === 'runs');
    markField(els.seed, picked.field === 'seed');
    markField(els.metric, picked.field === 'metric');
    if (!picked.ok) { setStatus(t('mc.invalid')); return; }
    const runId = ++token;
    const metric = METRICS[picked.metric];
    lastSeed = picked.seed;
    setRunning(true);
    setStatus(t('mc.running'));
    setProgress(0, picked.runs);
    try { writeSetting('mcConfig', { runs: picked.runs, seed: picked.seed, metric: picked.metric }, { source: 'mc-panel' }); } catch (err) { /* blocked storage */ }
    const pairs = paramsPairs(bridge, schema);
    execute(runId, picked, metric, pairs);
  }
  function onCancel() {
    if (destroyed || !running) return;
    token += 1;
    pool.cancel();
    setRunning(false);
    setStatus(t('mc.canceled'));
  }
  function open() {
    if (destroyed) return false;
    pool.boost();
    const ok = Layers.open('mcDrawer', document.getElementById('mcOpenBtn'));
    window.requestAnimationFrame(() => { if (!destroyed && lastResult) redraw(tokensOf()); });
    return ok;
  }
  function onSetting(event) {
    const detail = event && event.detail ? event.detail : {};
    if (detail.name && !['theme', 'hc', 'colorblind'].includes(detail.name)) return;
    if (lastResult) { lastResult.tokens = tokensOf(); redraw(lastResult.tokens); }
  }
  function onLang() {
    if (destroyed) return;
    applyI18n(container);
    if (lastProgress.total > 0) setProgress(lastProgress.done, lastProgress.total);
    if (lastResult) {
      renderStats(lastResult);
      redraw(tokensOf());
      setStatus(t('mc.done', { n: lastResult.completed, total: lastResult.runs }));
    } else {
      setStatus(running ? t('mc.running') : t('mc.status.idle'));
    }
  }
  function onResize() { if (!destroyed && lastResult) redraw(tokensOf()); }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    token += 1;
    pool.destroy();
    setRunning(false);
    abort.abort();
    lastResult = null;
  }

  if (els.run) els.run.addEventListener('click', onRun, { signal: abort.signal });
  if (els.cancel) els.cancel.addEventListener('click', onCancel, { signal: abort.signal });
  window.addEventListener('rs:settingchange', onSetting, { signal: abort.signal });
  window.addEventListener('rs:langchange', onLang, { signal: abort.signal });
  window.addEventListener('resize', onResize, { signal: abort.signal });
  setRunning(false);
  setProgress(0, 0);
  setStatus(t('mc.status.idle'));
  return { open, destroy };
}

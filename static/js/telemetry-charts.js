// Telemetry line charts (Chart.js) over the chronological WASM ring, with dyscalculia table fallback.
import { t, applyI18n } from './i18n.js';
import { readTheme } from './renderer-contract.js';
import { CHART_SERIES, sampleTelemetry } from './telemetry-series.js';
import { createChartTable } from './telemetry-chart-table.js';

function panelMarkup() {
  const panels = CHART_SERIES.map((series) =>
    `<figure class="rs-chart-panel"><figcaption data-i18n="${series.labelKey}"></figcaption>` +
    `<div class="rs-chart-box"><canvas data-chart="${series.key}" role="img" data-i18n-aria="${series.labelKey}"></canvas></div></figure>`
  ).join('');
  return `<div class="rs-charts">
    <h2 class="rs-charts-title" data-i18n="charts.title"></h2>
    <p class="rs-charts-empty field-hint" data-charts-empty data-i18n="charts.empty"></p>
    <div class="rs-charts-grid">${panels}</div>
    <div class="rs-chart-table" data-chart-table></div>
  </div>`;
}

function themeOf(getThemeTokens) {
  try {
    if (typeof getThemeTokens === 'function') {
      const tokens = getThemeTokens();
      if (tokens && typeof tokens === 'object') return tokens;
    }
  } catch (err) {
    // fall through to the shared reader
  }
  try {
    return readTheme();
  } catch (err) {
    return {};
  }
}

function colorFor(series, tokens) {
  return tokens[series.colorKey] || tokens.accent || tokens.ink || '';
}

function makeChart(canvas, series, tokens) {
  const Ctor = globalThis.Chart;
  if (!canvas || typeof Ctor !== 'function') return null;
  let chart = null;
  try {
    chart = new Ctor(canvas, {
      type: 'line',
      data: {
        datasets: [{
          label: t(series.labelKey),
          data: [],
          borderColor: colorFor(series, tokens),
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          pointRadius: 0,
          tension: 0,
          spanGaps: false,
        }],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        parsing: false,
        normalized: true,
        interaction: { mode: 'nearest', intersect: false },
        plugins: { legend: { display: false } },
        scales: {
          x: {
            type: 'linear',
            title: { display: true, text: t('charts.time'), color: tokens.muted },
            ticks: { color: tokens.muted, maxTicksLimit: 6 },
            grid: { color: tokens.border },
            border: { color: tokens.borderStrong },
          },
          y: {
            type: 'linear',
            title: { display: true, text: t(series.labelKey), color: tokens.muted },
            ticks: { color: tokens.muted, maxTicksLimit: 5 },
            grid: { color: tokens.border },
            border: { color: tokens.borderStrong },
          },
        },
      },
    });
  } catch (err) {
    chart = null;
  }
  return chart;
}

function styleChart(chart, series, tokens) {
  if (!chart || !chart.data || !chart.options || !chart.options.scales) return;
  const dataset = chart.data.datasets[0];
  dataset.label = t(series.labelKey);
  dataset.borderColor = colorFor(series, tokens);
  const { x, y } = chart.options.scales;
  if (x && x.title) {
    x.title.text = t('charts.time');
    x.title.color = tokens.muted;
    x.ticks = Object.assign({}, x.ticks, { color: tokens.muted });
    x.grid = Object.assign({}, x.grid, { color: tokens.border });
    x.border = Object.assign({}, x.border, { color: tokens.borderStrong });
  }
  if (y && y.title) {
    y.title.text = t(series.labelKey);
    y.title.color = tokens.muted;
    y.ticks = Object.assign({}, y.ticks, { color: tokens.muted });
    y.grid = Object.assign({}, y.grid, { color: tokens.border });
    y.border = Object.assign({}, y.border, { color: tokens.borderStrong });
  }
}

export function mountTelemetryCharts(container, { bridge, getThemeTokens } = {}) {
  const charts = new Map();
  let tokens = themeOf(getThemeTokens);
  let destroyed = false;

  container.innerHTML = panelMarkup();
  applyI18n(container);
  const emptyEl = container.querySelector('[data-charts-empty]');
  const table = createChartTable(container.querySelector('[data-chart-table]'));
  for (const series of CHART_SERIES) {
    const canvas = container.querySelector(`[data-chart="${series.key}"]`);
    const chart = makeChart(canvas, series, tokens);
    if (chart) charts.set(series.key, chart);
  }

  function refreshTheme() {
    tokens = themeOf(getThemeTokens);
    for (const series of CHART_SERIES) {
      const chart = charts.get(series.key);
      if (!chart) continue;
      styleChart(chart, series, tokens);
      chart.update('none');
    }
  }

  function update() {
    if (destroyed) return;
    const { rows } = sampleTelemetry(bridge);
    if (emptyEl) emptyEl.hidden = rows.length > 0;
    table.update(rows);
    for (const series of CHART_SERIES) {
      const chart = charts.get(series.key);
      if (!chart) continue;
      const points = [];
      for (const row of rows) {
        const y = row[series.key];
        if (Number.isFinite(row.t) && Number.isFinite(y)) points.push({ x: row.t, y });
      }
      chart.data.datasets[0].data = points;
      chart.update('none');
    }
  }

  function reset() {
    if (destroyed) return;
    table.clear();
    if (emptyEl) emptyEl.hidden = false;
    for (const chart of charts.values()) {
      chart.data.datasets[0].data = [];
      chart.update('none');
    }
  }

  function onSetting(event) {
    const detail = event && event.detail ? event.detail : {};
    if (detail.name && !['theme', 'hc', 'colorblind'].includes(detail.name)) return;
    refreshTheme();
  }

  function onLang() {
    if (destroyed) return;
    applyI18n(container);
    table.relabel();
    refreshTheme();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    window.removeEventListener('rs:settingchange', onSetting);
    window.removeEventListener('rs:langchange', onLang);
    for (const chart of charts.values()) {
      try { chart.destroy(); } catch (err) { /* chart already gone */ }
    }
    charts.clear();
    table.destroy();
    container.replaceChildren();
  }

  window.addEventListener('rs:settingchange', onSetting);
  window.addEventListener('rs:langchange', onLang);
  update();
  return { update, reset, destroy };
}

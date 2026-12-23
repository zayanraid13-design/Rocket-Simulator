// Shared guide sandbox helpers: declarative sliders, live readouts, bars and level-aware section highlights.
import { t } from './i18n.js';
import { LEVELS, getLevel, getLevelConfig } from './curriculum.js';

export const fmt = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : '0');
export const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

function optionMarkup(p) {
  return (p.options || [])
    .map(([value, text]) => `<option value="${value}"${value === p.value ? ' selected' : ''}>${text}</option>`)
    .join('');
}

function controlMarkup(id, p, value) {
  const fid = `${id}-${p.name}`;
  const label = `${t(p.label)}${p.unit ? ` (${p.unit})` : ''}`;
  if (p.options) {
    return `<div class="field"><label for="${fid}">${label}</label>` +
      `<select class="select" id="${fid}" data-param="${p.name}">${optionMarkup(p)}</select></div>`;
  }
  const aria = label.replace(/<[^>]*>/g, '');
  return `<div class="field"><label for="${fid}">${label}</label><div class="guide-control">` +
    `<input type="range" id="${fid}" data-param="${p.name}" min="${p.min}" max="${p.max}" step="${p.step}" value="${value}">` +
    `<input type="number" class="input" data-param="${p.name}" min="${p.min}" max="${p.max}" step="${p.step}" value="${value}" aria-label="${aria}">` +
    `</div></div>`;
}

function readoutsMarkup(spec) {
  return spec.outputs
    .map((o) => `<div class="spec-row"><dt>${t(o.label)}</dt><dd><span class="mono tnum" data-readout="${o.name}">0</span>` +
      `${o.unit ? ` <span class="guide-unit">${o.unit}</span>` : ''}</dd></div>`)
    .join('');
}

function barsMarkup(spec) {
  if (!spec.bars) return '';
  const rows = spec.bars
    .map((b) => `<div class="guide-bar-row"><span class="guide-bar-label">${t(b.label)}</span>` +
      `<span class="guide-bar-track"><span class="guide-bar-fill guide-bar-${b.tone}" data-bar="${b.name}"></span></span></div>`)
    .join('');
  return `<div class="guide-bars">${rows}</div>`;
}

function tableMarkup(spec) {
  const rows = spec.outputs
    .map((o) => `<tr><th scope="row">${t(o.label)}</th><td class="tnum" data-table="${o.name}">0</td><td>${o.unit || ''}</td></tr>`)
    .join('');
  return `<table class="data-table dys-table guide-dys"><caption>${t('guide.table.caption')}</caption>` +
    `<thead><tr><th scope="col">${t('guide.col.quantity')}</th><th scope="col">${t('guide.col.value')}</th>` +
    `<th scope="col">${t('guide.col.unit')}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// Mount one sandbox into #<id> [data-widget-body]. Inputs clamp to spec bounds; readouts use t() labels.
export function mountWidget(id, spec) {
  const root = document.getElementById(id);
  const body = root ? root.querySelector('[data-widget-body]') : null;
  if (!body) return;
  const params = {};
  for (const p of spec.inputs) params[p.name] = p.value;

  function collect() {
    const out = {};
    for (const p of spec.inputs) {
      const el = root.querySelector(`[data-param="${p.name}"]`);
      out[p.name] = p.options ? el.value : Number(el.value);
    }
    return out;
  }

  function update() {
    const p = collect();
    Object.assign(params, p);
    const out = spec.compute(p);
    for (const [name, text] of Object.entries(out)) {
      const read = root.querySelector(`[data-readout="${name}"]`);
      if (read) read.textContent = text;
      const cell = root.querySelector(`[data-table="${name}"]`);
      if (cell) cell.textContent = text;
    }
    if (typeof spec.after === 'function') spec.after(root, p, out);
  }

  function render() {
    const controls = spec.inputs.map((p) => controlMarkup(id, p, params[p.name])).join('');
    body.innerHTML = `<div class="guide-grid">${controls}</div>` +
      `<dl class="spec-list guide-readouts" aria-live="polite">${readoutsMarkup(spec)}</dl>` +
      barsMarkup(spec) + tableMarkup(spec);
    update();
  }

  function onEdit(event) {
    const el = event.target;
    if (!(el instanceof HTMLElement) || !root.contains(el)) return;
    const p = spec.inputs.find((item) => item.name === el.getAttribute('data-param'));
    if (!p) return;
    if (p.options) { update(); return; }
    const raw = Number(el.value);
    if (!Number.isFinite(raw)) return;
    if (el.type === 'number' && event.type === 'input' && (raw < p.min || raw > p.max)) return;
    const v = clamp(raw, p.min, p.max);
    if (el.type === 'number' && event.type === 'input') {
      const range = root.querySelector(`input[type="range"][data-param="${p.name}"]`);
      if (range) range.value = String(v);
    } else {
      root.querySelectorAll(`[data-param="${p.name}"]`).forEach((node) => { node.value = String(v); });
    }
    update();
  }

  root.addEventListener('input', onEdit);
  root.addEventListener('change', onEdit);
  window.addEventListener('rs:langchange', render);
  render();
}

function levelState(kind, id, current) {
  const curIdx = LEVELS.indexOf(current);
  for (let i = 0; i < LEVELS.length; i += 1) {
    const cfg = getLevelConfig(LEVELS[i]);
    const list = kind === 'equations' ? cfg.equations : cfg.guides;
    if (list.includes(id)) return i === curIdx ? 'current' : (i < curIdx ? 'earlier' : 'later');
  }
  return 'later';
}

export function markGuideLevels(root = document) {
  if (!root) return;
  const level = getLevel();
  root.querySelectorAll('.guide-section').forEach((sec) => {
    const state = levelState('guides', sec.id, level);
    const current = state === 'current';
    sec.setAttribute('data-guide-level', state);
    sec.classList.toggle('is-level-current', current);
    const heading = sec.querySelector('h2');
    let badge = heading ? heading.querySelector('.guide-level-badge') : null;
    if (current && heading) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'tag guide-level-badge';
        heading.appendChild(badge);
      }
      badge.textContent = t('guide.levelBadge');
      badge.hidden = false;
    } else if (badge) {
      badge.hidden = true;
    }
    sec.querySelectorAll('.guide-formula').forEach((formula) => {
      if (current) formula.setAttribute('data-level-highlight', 'current');
      else formula.removeAttribute('data-level-highlight');
    });
  });
  root.querySelectorAll('.guide-toc a[href^="#"]').forEach((link) => {
    const target = root.querySelector(link.getAttribute('href'));
    const state = target ? target.getAttribute('data-guide-level') || 'later' : 'later';
    link.setAttribute('data-guide-level', state);
    if (state === 'current') link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

export function initGuideLevels() {
  if (typeof document === 'undefined') return;
  const apply = () => markGuideLevels(document);
  apply();
  window.addEventListener('rs:levelchange', apply);
  window.addEventListener('rs:langchange', apply);
}

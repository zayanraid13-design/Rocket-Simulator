// Parameter deck: grouped SI controls sids 1..58 with level tiers, bounds validation and live sim.setParam sync.
import { applyI18n, t } from './i18n.js';
import { Layers } from './modals.js';
import { defaultsMap, paramList, validateValue } from './presets-schema.js';
import { createCustomPresetModal } from './param-custom-modal.js';
import { isParamVisible, getLevel, getLevelConfig } from './curriculum.js';

const DEBOUNCE_MS = 60;

function displayValue(p, value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return p.type === 'float' ? String(n) : String(Math.trunc(n));
}

function controlMarkup(p) {
  const id = `rs-param-${p.sid}`;
  const errId = `${id}-err`;
  if (p.type === 'enum') {
    const opts = Array.isArray(p.options) ? p.options : [];
    const html = opts.map((opt) =>
      `<option value="${opt}" data-i18n="param.${p.id}.opt.${opt}"></option>`).join('');
    return `<select class="select rs-param-input" id="${id}" data-param="${p.sid}" aria-describedby="${errId}">${html}</select>`;
  }
  return `<input class="field rs-param-input tnum mono" id="${id}" data-param="${p.sid}" type="number" ` +
    `inputmode="decimal" min="${p.min}" max="${p.max}" step="${p.step}" aria-describedby="${errId}">`;
}

function rangeMarkup(p) {
  if (p.type === 'enum') return '';
  const id = `rs-param-${p.sid}`;
  return `<input class="rs-param-range" type="range" id="${id}-range" data-param-range="${p.sid}" ` +
    `min="${p.min}" max="${p.max}" step="${p.step}" data-i18n-aria="param.${p.id}.label">`;
}

function paramMarkup(p) {
  const id = `rs-param-${p.sid}`;
  return `<div class="rs-param" data-param-row="${p.sid}">` +
    `<label class="rs-param-label" for="${id}" data-i18n="param.${p.id}.label"></label>` +
    `<p class="rs-param-desc" data-i18n="param.${p.id}.desc"></p>` +
    `${rangeMarkup(p)}` +
    `<div class="rs-param-control">${controlMarkup(p)}<span class="rs-param-unit">${p.unit}</span></div>` +
    `<p class="rs-param-error field-error" id="${id}-err" hidden></p></div>`;
}

function groupMarkup(group, params) {
  const items = params.filter((p) => p.group === group.id).map(paramMarkup).join('');
  return `<fieldset class="rs-deck-group"><legend data-i18n="${group.i18n}"></legend>` +
    `<div class="rs-param-list">${items}</div></fieldset>`;
}

function bannerMarkup() {
  return `<div class="deck-banner"><p id="deckLevelBanner" class="deck-banner-text" role="status"></p>` +
    `<button type="button" class="btn btn-secondary btn-sm" id="deckShowAllToggle" aria-pressed="false"></button></div>`;
}

export function mountParamDeck(container, options = {}) {
  if (!container) return { syncFromSim() {}, destroy() {} };
  const { schema, sim, presetStore, onParamChange } = options;
  const params = paramList(schema);
  const bySid = new Map(params.map((p) => [Number(p.sid), p]));
  const groups = Array.isArray(schema && schema.groups) ? schema.groups : [];
  const values = defaultsMap(schema);
  const nodes = new Map();
  const rows = new Map();
  const ranges = new Map();
  let customModal = null;
  let showAll = false;
  let debounceTimer = 0;
  let pending = null;

  container.innerHTML = `<div class="rs-deck" id="deckRoot">${bannerMarkup()}${groups.map((g) => groupMarkup(g, params)).join('')}</div>`;
  applyI18n(container);
  for (const p of params) {
    const sid = Number(p.sid);
    const node = container.querySelector(`[data-param="${sid}"]`);
    if (node) nodes.set(sid, node);
    const row = container.querySelector(`[data-param-row="${sid}"]`);
    if (row) rows.set(sid, row);
    const range = container.querySelector(`[data-param-range="${sid}"]`);
    if (range) ranges.set(sid, range);
  }

  function applyLevel(resetShowAll = false) {
    if (resetShowAll) showAll = false;
    const lvl = getLevel();
    let visible = 0;
    for (const p of params) {
      const sid = Number(p.sid);
      const hide = !showAll && !isParamVisible(sid, lvl);
      const row = rows.get(sid);
      if (row) {
        if (hide) row.setAttribute('data-tier-hidden', 'true');
        else row.removeAttribute('data-tier-hidden');
      }
      if (!hide) visible += 1;
    }
    const banner = container.querySelector('#deckLevelBanner');
    const toggle = container.querySelector('#deckShowAllToggle');
    if (banner) {
      banner.textContent = t('pg.deck.banner', {
        shown: visible, total: params.length, level: t(getLevelConfig(lvl).labelKey),
      });
    }
    if (toggle) {
      toggle.textContent = showAll ? t('pg.deck.showLevel') : t('pg.deck.showAll');
      toggle.setAttribute('aria-pressed', showAll ? 'true' : 'false');
    }
    container.dataset.deckVisible = String(visible);
  }

  function clearError(p, node) {
    const err = container.querySelector(`#rs-param-${p.sid}-err`);
    if (err) { err.hidden = true; err.textContent = ''; }
    if (node) node.removeAttribute('aria-invalid');
  }

  function showError(p, node, message) {
    const err = container.querySelector(`#rs-param-${p.sid}-err`);
    if (err) { err.textContent = message; err.hidden = false; }
    if (node) node.setAttribute('aria-invalid', 'true');
  }

  function writeControl(p) {
    const sid = Number(p.sid);
    const node = nodes.get(sid);
    const text = displayValue(p, values[sid]);
    if (node) { node.value = text; clearError(p, node); }
    const range = ranges.get(sid);
    if (range) range.value = text;
  }

  function readSim() {
    if (!sim || typeof sim.getParams !== 'function') return;
    try {
      const current = sim.getParams() || {};
      for (const [key, val] of Object.entries(current)) {
        const sid = Number(key);
        if (bySid.has(sid) && Number.isFinite(Number(val))) values[sid] = Number(val);
      }
    } catch (err) {
      // Keep current deck values when the bridge cannot report params.
    }
  }

  function applyEdit(sid, raw, node) {
    const p = bySid.get(sid);
    if (!p) return false;
    const check = validateValue(p, raw);
    if (!check.ok) {
      if (check.reason === 'bounds') showError(p, node, t('param.error', { min: p.min, max: p.max }));
      else if (check.reason === 'enum') showError(p, node, t('param.error.enum'));
      else showError(p, node, t('param.error.number'));
      return false;
    }
    let rc = 0;
    if (sim && typeof sim.setParam === 'function') {
      rc = sim.setParam(sid, check.value);
      if (typeof rc !== 'number') rc = 0;
    }
    if (rc !== 0) {
      showError(p, node, t('param.error.engine'));
      writeControl(p);
      return false;
    }
    values[sid] = check.value;
    writeControl(p);
    if (typeof onParamChange === 'function') onParamChange(sid, check.value);
    return true;
  }

  function onEdit(event) {
    const target = event.target instanceof Element ? event.target.closest('[data-param]') : null;
    if (!target || !container.contains(target)) return;
    const sid = Number(target.getAttribute('data-param'));
    if (pending && pending.sid === sid) { pending = null; window.clearTimeout(debounceTimer); debounceTimer = 0; }
    applyEdit(sid, target.value, target);
  }

  // Sliders wait 60 ms so dragging sends one live update instead of a burst of resets.
  function onRangeInput(event) {
    const target = event.target instanceof Element ? event.target.closest('[data-param-range]') : null;
    if (!target || !container.contains(target)) return;
    const sid = Number(target.getAttribute('data-param-range'));
    const p = bySid.get(sid);
    if (!p) return;
    const numNode = nodes.get(sid);
    if (numNode) numNode.value = String(target.value);
    pending = { sid, raw: target.value, node: target };
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      debounceTimer = 0;
      const item = pending;
      pending = null;
      if (item) applyEdit(item.sid, item.raw, item.node);
    }, DEBOUNCE_MS);
  }

  function onLevelChange() {
    if (debounceTimer) { window.clearTimeout(debounceTimer); debounceTimer = 0; pending = null; }
    applyLevel(true);
  }

  function onLangChange() {
    applyI18n(container);
    applyLevel(false);
  }

  function onClick(event) {
    const btn = event.target instanceof Element ? event.target.closest('#deckShowAllToggle') : null;
    if (!btn || !container.contains(btn)) return;
    showAll = !showAll;
    applyLevel(false);
  }

  container.addEventListener('change', onEdit);
  container.addEventListener('input', onRangeInput);
  container.addEventListener('click', onClick);
  window.addEventListener('rs:levelchange', onLevelChange);
  window.addEventListener('rs:langchange', onLangChange);
  applyLevel();

  if (presetStore) {
    customModal = createCustomPresetModal({
      presetStore,
      getValues: () => {
        const out = {};
        for (const p of params) out[p.sid] = values[p.sid];
        return out;
      },
    });
  }

  function onDocumentClick(event) {
    const btn = event.target instanceof Element ? event.target.closest('#customPresetBtn') : null;
    if (!btn || !customModal) return;
    customModal.refresh();
    Layers.open(customModal.id, btn);
  }
  document.addEventListener('click', onDocumentClick);

  function syncFromSim() {
    readSim();
    for (const p of params) writeControl(p);
    applyLevel(false);
    applyI18n(container);
  }

  syncFromSim();

  function destroy() {
    if (debounceTimer) window.clearTimeout(debounceTimer);
    document.removeEventListener('click', onDocumentClick);
    window.removeEventListener('rs:levelchange', onLevelChange);
    window.removeEventListener('rs:langchange', onLangChange);
    container.removeEventListener('change', onEdit);
    container.removeEventListener('input', onRangeInput);
    container.removeEventListener('click', onClick);
    if (customModal) customModal.destroy();
    container.replaceChildren();
  }

  return { syncFromSim, destroy, applyLevel };
}

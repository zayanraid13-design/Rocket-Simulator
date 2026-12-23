// Equations sheet drawer: 14 collapsible formula sections with symbol quick-copy, driven by Layers.
import { Layers } from './modals.js';
import { t } from './i18n.js';
import { announce } from './shell.js';
import { EQUATIONS, EQUATION_VARIABLES } from './equations-data.js';
import { LEVELS, getLevel, getLevelConfig } from './curriculum.js';

const DRAWER_ID = 'equationsDrawer';
const COPY_ICON = '<svg class="icon icon-sm" aria-hidden="true" focusable="false"><use href="/static/icons.svg#ico-copy"></use></svg>';
const CLOSE_ICON = '<svg class="icon icon-sm" aria-hidden="true" focusable="false"><use href="/static/icons.svg#ico-close"></use></svg>';

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function sectionHtml(eq, index) {
  const rows = eq.vars.map((id) => {
    const v = EQUATION_VARIABLES[id];
    if (!v) return '';
    return `<tr><th scope="row"><button type="button" class="btn btn-ghost btn-sm eq-copy" data-copy="${esc(v.symbol)}"` +
      ` aria-label="${esc(t('equations.copySymbol', { symbol: v.symbol }))}">${esc(v.symbol)} ${COPY_ICON}</button></th>` +
      `<td>${esc(t(v.meaningKey))}</td><td class="mono">${esc(v.unit)}</td></tr>`;
  }).join('');
  return `<details class="eq-section" data-eq-section="${esc(eq.id)}"${index === 0 ? ' open' : ''}>` +
    `<summary>${esc(t(eq.titleKey))}</summary>` +
    `<div class="accordion-body eq-body">` +
    `<p class="math eq-formula">${eq.formula}</p>` +
    `<p class="field-hint">${esc(t(eq.noteKey))}</p>` +
    `<button type="button" class="btn btn-secondary btn-sm eq-copy" data-copy="${esc(eq.copy)}">` +
    `${COPY_ICON} ${esc(t('equations.copy'))}</button>` +
    `<div class="table-wrap"><table class="data-table"><thead><tr>` +
    `<th scope="col">${esc(t('equations.colSymbol'))}</th>` +
    `<th scope="col">${esc(t('equations.colMeaning'))}</th>` +
    `<th scope="col">${esc(t('equations.colUnit'))}</th>` +
    `</tr></thead><tbody>${rows}</tbody></table></div>` +
    `</div></details>`;
}

function equationLevel(id) {
  const curIdx = LEVELS.indexOf(getLevel());
  for (let i = 0; i < LEVELS.length; i += 1) {
    if (getLevelConfig(LEVELS[i]).equations.includes(id)) {
      return i === curIdx ? 'current' : (i < curIdx ? 'earlier' : 'later');
    }
  }
  return 'later';
}

function markLevels(el) {
  if (!el) return;
  el.querySelectorAll('[data-eq-section]').forEach((section) => {
    const state = equationLevel(section.getAttribute('data-eq-section'));
    const current = state === 'current';
    section.setAttribute('data-eq-level', state);
    section.classList.toggle('is-level-current', current);
    const summary = section.querySelector('summary');
    let badge = summary ? summary.querySelector('.eq-level-badge') : null;
    if (current && summary) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'tag eq-level-badge';
        summary.appendChild(badge);
      }
      badge.textContent = t('equations.levelBadge');
      badge.hidden = false;
    } else if (badge) {
      badge.hidden = true;
    }
  });
}

function render(el) {
  el.innerHTML = `<div class="modal-backdrop" data-modal-close></div>` +
    `<div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="equationsTitle" tabindex="-1">` +
    `<div class="modal-head"><div>` +
    `<h2 id="equationsTitle">${esc(t('equations.title'))}</h2>` +
    `<p class="modal-sub">${esc(t('equations.intro'))}</p></div>` +
    `<button type="button" class="icon-btn modal-close" data-modal-close aria-label="${esc(t('equations.close'))}">` +
    `${CLOSE_ICON}</button></div>` +
    `<div class="modal-body"><div class="accordion">${EQUATIONS.map(sectionHtml).join('')}</div></div>` +
    `</div>`;
  markLevels(el);
}

function ensureDrawer() {
  let el = document.getElementById(DRAWER_ID);
  if (!el) {
    el = document.createElement('div');
    el.className = 'drawer';
    el.id = DRAWER_ID;
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    // Falls through to the selection fallback.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch (err) {
    return false;
  }
}

// Wires the trigger button and returns { open, close }. Creates and fills #equationsDrawer when missing.
export function initEquationsDrawer(triggerSelector) {
  const drawer = ensureDrawer();
  render(drawer);
  let trigger = null;
  if (triggerSelector) {
    trigger = typeof triggerSelector === 'string' ? document.querySelector(triggerSelector) : triggerSelector;
  }
  function open() {
    if (!document.body.contains(drawer)) document.body.appendChild(drawer);
    return Layers.open(DRAWER_ID, trigger);
  }
  function close() {
    return Layers.close(DRAWER_ID);
  }
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const copyBtn = target.closest('[data-copy]');
    if (copyBtn && drawer.contains(copyBtn)) {
      copyText(copyBtn.getAttribute('data-copy') || '').then((ok) => {
        announce(t(ok ? 'equations.copied' : 'equations.copyFail'));
      });
      return;
    }
    if (trigger && (target === trigger || trigger.contains(target))) {
      event.preventDefault();
      open();
    }
  });
  window.addEventListener('rs:langchange', () => {
    render(drawer);
  });
  window.addEventListener('rs:levelchange', () => {
    markLevels(drawer);
  });
  return { open, close };
}

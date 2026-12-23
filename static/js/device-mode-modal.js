// First-visit mode modal, settings segmented sync and fallback notices.
import { Layers } from './modals.js';
import { t, applyI18n } from './i18n.js';
import {
  MODES,
  initDeviceMode,
  setMode,
  getMode,
  getRecommended,
  getReasons,
  getSignals,
  isFirstVisit,
  onDeviceModeChange,
  refreshDeviceMode as probeDeviceMode,
} from './device-mode.js';

// Re-probe the device after a settings reset and refresh the segmented mode control.
export function refreshDeviceMode() {
  probeDeviceMode();
  syncModeGroup(getMode());
}

const MODAL_ID = 'deviceModeModal';

function optionMarkup(mode) {
  return `<li><button type="button" class="rs-mode-option" data-mode-option="${mode}" aria-pressed="false">` +
    `<span class="rs-mode-name" data-i18n="device.mode.${mode}.name"></span>` +
    `<span class="rs-tag" data-mode-tag="${mode}" data-i18n="device.recommended" hidden></span>` +
    `<span class="rs-mode-meta rs-mode-desc" data-i18n="device.mode.${mode}.desc"></span>` +
    `</button></li>`;
}

function modalMarkup() {
  return `<div class="modal" id="${MODAL_ID}" hidden>
    <div class="modal-backdrop" data-mode-backdrop></div>
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="deviceModalTitle" aria-describedby="deviceModalSub">
      <div class="modal-head">
        <div><h2 id="deviceModalTitle" data-i18n="device.title"></h2><p class="modal-sub" id="deviceModalSub" data-i18n="device.sub"></p></div>
        <button type="button" class="icon-btn modal-close" data-modal-close data-i18n-aria="settings.close">
          <svg class="icon" aria-hidden="true" focusable="false"><use href="/static/icons.svg#ico-close"></use></svg>
        </button>
      </div>
      <div class="modal-body">
        <p class="rs-mode-desc" id="deviceModalWhy"></p>
        <ul class="rs-mode-options">${MODES.map(optionMarkup).join('')}</ul>
        <p class="field-hint" id="deviceModalSignals"></p>
      </div>
      <div class="modal-foot"><span class="foot-note" data-i18n="settings.device.hint"></span>
        <button type="button" class="btn btn-primary" id="deviceModalUse" data-autofocus></button></div>
    </div>
  </div>`;
}

function ensureModal() {
  let el = document.getElementById(MODAL_ID);
  if (el) return el;
  const host = document.createElement('div');
  host.innerHTML = modalMarkup();
  el = host.firstElementChild;
  document.body.appendChild(el);
  applyI18n(el);
  return el;
}

function signalSummary() {
  const s = getSignals();
  const yes = t('device.sig.yes');
  const no = t('device.sig.no');
  const unk = t('device.sig.unknown');
  const list = [
    `${t('device.sig.webgl2')}: ${s.webgl2 ? yes : no}`,
    `${t('device.sig.cores')}: ${s.cores === null ? unk : s.cores}`,
    `${t('device.sig.memory')}: ${s.memory === null ? unk : `${s.memory} GB`}`,
    `${t('device.sig.touch')}: ${s.touch ? yes : no}`,
    `${t('device.sig.rm')}: ${s.reducedMotion ? yes : no}`,
  ];
  return t('device.signals', { list: list.join(', ') });
}

export function syncModeGroup(mode) {
  const current = mode || getMode();
  document.querySelectorAll('[data-mode-choice]').forEach((btn) => {
    const on = btn.getAttribute('data-mode-choice') === current;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const status = document.getElementById('deviceModeStatus');
  if (status) {
    const active = current ? t(`mode.${current}`) : t('device.sig.unknown');
    status.textContent = `${t('settings.device.current', { mode: active })}. ${t('settings.device.recommended', { mode: t(`mode.${getRecommended()}`) })}.`;
  }
  refreshModal();
}

function refreshModal() {
  const modal = document.getElementById(MODAL_ID);
  if (!modal) return;
  const recommended = getRecommended();
  const current = getMode();
  const why = modal.querySelector('#deviceModalWhy');
  if (why) why.textContent = getReasons().map((key) => t(key)).join(' ');
  modal.querySelectorAll('[data-mode-option]').forEach((btn) => {
    const mode = btn.getAttribute('data-mode-option');
    btn.classList.toggle('is-recommended', mode === recommended);
    btn.setAttribute('aria-pressed', mode === current ? 'true' : 'false');
    const tag = btn.querySelector(`[data-mode-tag="${mode}"]`);
    if (tag) tag.hidden = mode !== recommended;
  });
  const sig = modal.querySelector('#deviceModalSignals');
  if (sig) sig.textContent = signalSummary();
  const use = modal.querySelector('#deviceModalUse');
  if (use) use.textContent = t('device.choose', { mode: t(`mode.${recommended}`) });
}

function choose(mode, reason) {
  setMode(mode, { persist: true, reason });
  if (Layers.isOpen(MODAL_ID)) Layers.close(MODAL_ID, 'chosen');
}

function openModal(opener) {
  const modal = ensureModal();
  refreshModal();
  Layers.open(MODAL_ID, opener || null, {
    onDismiss(id, reason) {
      if (reason === 'chosen') return;
      choose(getRecommended(), reason || 'dismiss');
    },
  });
}

function bindModal() {
  document.addEventListener('click', (event) => {
    const modal = document.getElementById(MODAL_ID);
    if (event.target.closest('[data-mode-backdrop]')) {
      if (Layers.isOpen(MODAL_ID)) Layers.close(MODAL_ID, 'backdrop');
      return;
    }
    if (!modal) return;
    const option = event.target.closest('[data-mode-option]');
    if (option && modal.contains(option)) {
      choose(option.getAttribute('data-mode-option'), 'modal');
      return;
    }
    if (event.target.closest('#deviceModalUse') && modal.contains(event.target)) {
      choose(getRecommended(), 'modal');
    }
  });
  onDeviceModeChange((detail) => {
    syncModeGroup(detail.mode);
    window.dispatchEvent(new CustomEvent('rs:mode-changed', { detail }));
  });
  window.addEventListener('rs:devicemoderecommend', refreshModal);
  window.addEventListener('rs:langchange', () => {
    refreshModal();
    syncModeGroup(getMode());
  });
  window.addEventListener('rs:command', (event) => {
    const detail = event.detail || {};
    if (detail.action === 'setmode' && detail.mode) {
      setMode(detail.mode, { persist: true, reason: 'settings' });
    } else if (detail.action === 'openmodemodal') {
      openModal(document.getElementById('settingsBtn'));
    }
  });
}

export function notifyFallback(messageKey) {
  const notice = document.getElementById('pgNotice');
  const text = t(messageKey);
  if (notice) {
    notice.textContent = text;
    notice.hidden = false;
  }
  const region = document.getElementById('liveRegion');
  if (region) region.textContent = text;
}

export function initDeviceModeModal() {
  initDeviceMode();
  ensureModal();
  bindModal();
  syncModeGroup(getMode());
  if (isFirstVisit()) {
    openModal(null);
  }
  return { openModal, refreshModal };
}

// Track the selected mode on live rs:devicemodechange and expose the fallback helper on the shell API.
window.rsShell = Object.assign(window.rsShell || {}, {
  openModeModal: () => openModal(null),
  notifyFallback,
});

initDeviceModeModal();

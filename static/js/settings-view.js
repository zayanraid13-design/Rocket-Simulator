// Settings modal markup: level row, grouped display/accessibility rows, two-column language list and shortcut trigger.
import { LANGUAGES } from './locales-index.js';

const ICON = (name) => `<svg class="icon" aria-hidden="true" focusable="false"><use href="/static/icons.svg#ico-${name}"></use></svg>`;

const switchRow = (name, labelKey, hintKey) =>
  `<div class="field-row"><div class="field-text"><label for="set-${name}" data-i18n="${labelKey}"></label>` +
  `<span class="field-hint" data-i18n="${hintKey}"></span></div>` +
  `<label class="switch"><input id="set-${name}" type="checkbox" role="switch" data-setting="${name}">` +
  `<span class="switch-track"></span></label></div>`;

const selectRow = (name, labelKey, hintKey, options) => {
  const opts = options.map(([value, key]) => `<option value="${value}" data-i18n="${key}"></option>`).join('');
  return `<div class="field"><label for="set-${name}" data-i18n="${labelKey}"></label>` +
    `<select id="set-${name}" class="select" data-setting="${name}">${opts}</select>` +
    `<span class="field-hint" data-i18n="${hintKey}"></span></div>`;
};

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function languageList() {
  return LANGUAGES.map((item) =>
    `<button type="button" class="lang-choice" data-lang-choice="${item.code}" lang="${item.code}" dir="${item.dir}" aria-pressed="false">` +
    `${escapeHtml(item.name)}</button>`).join('');
}

export function settingsMarkup() {
  const seg = ['1d', '2d', '3d']
    .map((m) => `<button type="button" data-mode-choice="${m}" aria-pressed="false" data-i18n="mode.${m}"></button>`).join('');
  const tab = (id, key, selected) =>
    `<button type="button" role="tab" id="settings-tab-${id}" aria-controls="settings-panel-${id}" ` +
    `aria-selected="${selected ? 'true' : 'false'}"${selected ? '' : ' tabindex="-1"'} data-tab="${id}" data-i18n="${key}"></button>`;
  const panel = (id, inner, hidden) =>
    `<div role="tabpanel" id="settings-panel-${id}" aria-labelledby="settings-tab-${id}" data-tabpanel="${id}" class="settings-section"${hidden ? ' hidden' : ''}>${inner}</div>`;
  const levelRow = `<div class="settings-level"><div class="field-text">` +
    `<label for="settingsLevelSelect" data-i18n="level.label"></label>` +
    `<span class="field-hint" data-i18n="settings.level.hint">Changes which controls and content appear in the lab.</span></div>` +
    `<select id="settingsLevelSelect" class="select" data-i18n-aria="level.label"></select></div>`;
  const display = [
    '<div class="settings-group"><h3 class="settings-group-title" data-i18n="settings.tab.display">Display</h3>',
    selectRow('theme', 'settings.theme', 'settings.theme.hint', [['dark', 'settings.theme.dark'], ['light', 'settings.theme.light']]),
    selectRow('viewMode', 'settings.view', 'settings.view.hint', [['full', 'settings.view.full'], ['focus', 'settings.view.focus']]),
    '</div>',
    '<div class="settings-group"><h3 class="settings-group-title" data-i18n="settings.accessibility">Accessibility</h3>',
    switchRow('hc', 'settings.hc', 'settings.hc.hint'),
    selectRow('colorblind', 'settings.colorblind', 'settings.colorblind.hint', [['default', 'settings.colorblind.default'], ['deuteranopia', 'settings.colorblind.deuteranopia'], ['tritanopia', 'settings.colorblind.tritanopia'], ['monochrome', 'settings.colorblind.monochrome']]),
    switchRow('dyslexia', 'settings.dyslexia', 'settings.dyslexia.hint'),
    switchRow('dyscalculia', 'settings.dyscalculia', 'settings.dyscalculia.hint'),
    selectRow('rm', 'settings.rm', 'settings.rm.hint', [['auto', 'settings.rm.auto'], ['on', 'settings.rm.on'], ['off', 'settings.rm.off']]),
    '</div>',
    '<div class="settings-group"><h3 class="settings-group-title" data-i18n="settings.lang">Language</h3>',
    `<div id="settingsLangList" class="settings-lang-list" role="group" data-i18n-aria="settings.lang">${languageList()}</div>`,
    '</div>',
  ].join('');
  const audio = switchRow('sfxOn', 'settings.sfx', 'settings.sfx.hint') +
    `<div class="field"><label for="set-sfxVol" data-i18n="settings.sfxVol"></label><div class="slider-row">` +
    `<input id="set-sfxVol" type="range" min="0" max="1" step="0.05" data-setting="sfxVol"><output id="sfxVolOut" for="set-sfxVol"></output></div></div>`;
  const controls = switchRow('kbd', 'settings.kbd', 'settings.kbd.hint') +
    `<div class="field-row settings-shortcut-row"><div class="field-text"><span class="field-label" data-i18n="shortcuts.title"></span>` +
    `<span class="field-hint" data-i18n="settings.kbd.hint"></span></div>` +
    `<button type="button" class="btn btn-secondary btn-sm" id="settingsShortcutsBtn" data-open-shortcuts>` +
    `<span data-i18n="shortcuts.title"></span> <kbd class="keycap">?</kbd></button></div>` +
    `<div class="field"><span class="field-label" data-i18n="settings.device"></span><div class="rs-seg" role="group" data-i18n-aria="settings.device">${seg}</div>` +
    `<p class="field-hint" id="deviceModeStatus" aria-live="polite"></p><span class="field-hint" data-i18n="settings.device.hint"></span></div>` +
    `<div class="hint-row"><span data-i18n="pg.hint"></span></div>` +
    `<div class="field-row"><div class="field-text"><span class="field-label" data-i18n="settings.reset"></span>` +
    `<span class="field-hint" data-i18n="settings.reset.hint"></span></div>` +
    `<button type="button" class="btn btn-secondary btn-sm" id="settingsReset" data-i18n="settings.reset"></button></div>`;
  return `<div class="modal" id="settingsModal" hidden><div class="modal-backdrop" data-modal-close></div>` +
    `<div class="modal-card modal-wide" role="dialog" aria-modal="true" aria-labelledby="settingsTitle"><div class="modal-head">` +
    `<div><h2 id="settingsTitle" data-i18n="settings.title"></h2><p class="modal-sub" data-i18n="settings.sub"></p></div>` +
    `<button type="button" class="icon-btn modal-close" data-modal-close data-i18n-aria="settings.close">${ICON('close')}</button></div>` +
    `<div class="modal-body tabs">${levelRow}<div role="tablist" data-i18n-aria="settings.title">${tab('display', 'settings.tab.display', true)}${tab('audio', 'settings.tab.audio', false)}${tab('controls', 'settings.tab.controls', false)}</div>` +
    panel('display', display, false) + panel('audio', audio, true) + panel('controls', controls, true) +
    `</div><div class="modal-foot"><button type="button" class="btn btn-secondary" data-modal-close data-i18n="settings.close"></button></div></div></div>`;
}

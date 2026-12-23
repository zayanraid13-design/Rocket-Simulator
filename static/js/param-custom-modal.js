// Custom preset modal: save, delete, export and import presets through Layers and the preset store.
import { applyI18n, t } from './i18n.js';

const MODAL_ID = 'rsCustomPresetModal';

function modalMarkup() {
  return `<div class="modal" id="${MODAL_ID}" hidden>` +
    `<div class="modal-backdrop" data-modal-close></div>` +
    `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="rsCustomTitle">` +
    `<div class="modal-head"><div><h2 id="rsCustomTitle" data-i18n="presets.custom.title"></h2>` +
    `<p class="modal-sub" data-i18n="presets.custom.hint"></p></div>` +
    `<button type="button" class="icon-btn modal-close" data-modal-close data-i18n-aria="presets.custom.close">` +
    `<svg class="icon" aria-hidden="true" focusable="false"><use href="/static/icons.svg#ico-close"></use></svg></button></div>` +
    `<div class="modal-body rs-custom-form">` +
    `<div class="field"><label for="rsCustomName" data-i18n="presets.custom.name"></label>` +
    `<input id="rsCustomName" class="field" type="text" maxlength="60" autocomplete="off"></div>` +
    `<div><button type="button" class="btn btn-primary" id="rsCustomSave" data-i18n="presets.custom.save"></button></div>` +
    `<p id="rsCustomStatus" class="field-hint" role="status"></p>` +
    `<ul id="rsCustomList" class="rs-custom-list"></ul>` +
    `<div class="field"><label for="rsCustomImport" data-i18n="presets.custom.import"></label>` +
    `<textarea id="rsCustomImport" class="field rs-custom-text" spellcheck="false" data-i18n-placeholder="presets.custom.importHint"></textarea></div>` +
    `<div><button type="button" class="btn btn-secondary" id="rsCustomImportBtn" data-i18n="presets.custom.import"></button></div>` +
    `<p id="rsCustomError" class="field-error" hidden></p>` +
    `</div></div></div>`;
}

function button(labelKey, action, id, extraClass) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = extraClass;
  btn.setAttribute('data-custom-action', action);
  btn.setAttribute('data-id', id);
  btn.setAttribute('data-i18n', labelKey);
  btn.textContent = t(labelKey);
  return btn;
}

export function createCustomPresetModal({ presetStore, getValues }) {
  const host = document.createElement('div');
  host.innerHTML = modalMarkup();
  const modal = host.firstElementChild;
  document.body.appendChild(modal);
  applyI18n(modal);
  const nameInput = modal.querySelector('#rsCustomName');
  const listEl = modal.querySelector('#rsCustomList');
  const statusEl = modal.querySelector('#rsCustomStatus');
  const errorEl = modal.querySelector('#rsCustomError');
  const importEl = modal.querySelector('#rsCustomImport');
  const saveBtn = modal.querySelector('#rsCustomSave');
  const importBtn = modal.querySelector('#rsCustomImportBtn');

  function setStatus(key) {
    statusEl.textContent = t(key);
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  function setError(err) {
    const code = err && err.code;
    const key = code === 'limit' ? 'presets.custom.limit' : code === 'name' ? 'presets.custom.noname' : 'presets.custom.invalid';
    errorEl.textContent = t(key);
    errorEl.hidden = false;
    statusEl.textContent = '';
  }

  function refresh() {
    applyI18n(modal);
    const items = presetStore ? presetStore.list().filter((item) => !item.builtin) : [];
    listEl.replaceChildren();
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'field-hint';
      li.textContent = t('presets.custom.empty');
      listEl.appendChild(li);
      return;
    }
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'rs-custom-item';
      const name = document.createElement('span');
      name.className = 'rs-custom-name';
      name.textContent = item.name;
      const actions = document.createElement('span');
      actions.className = 'rs-custom-actions';
      actions.appendChild(button('presets.custom.export', 'export', item.id, 'btn btn-ghost btn-sm'));
      actions.appendChild(button('presets.custom.delete', 'delete', item.id, 'btn btn-danger btn-sm'));
      li.appendChild(name);
      li.appendChild(actions);
      listEl.appendChild(li);
    }
  }

  function onSave() {
    try {
      presetStore.saveCustom(nameInput.value, getValues());
      nameInput.value = '';
      setStatus('presets.custom.saved');
      refresh();
    } catch (err) {
      setError(err);
    }
  }

  function onImport() {
    try {
      presetStore.importJson(importEl.value);
      importEl.value = '';
      setStatus('presets.custom.imported');
      refresh();
    } catch (err) {
      setError(err);
    }
  }

  function onListClick(event) {
    const btn = event.target instanceof Element ? event.target.closest('[data-custom-action]') : null;
    if (!btn || !listEl.contains(btn)) return;
    const id = btn.getAttribute('data-id');
    const action = btn.getAttribute('data-custom-action');
    try {
      if (action === 'export') {
        importEl.value = presetStore.exportJson(id);
        setStatus('presets.custom.exported');
      } else if (action === 'delete') {
        presetStore.deleteCustom(id);
        setStatus('presets.custom.deleted');
        refresh();
      }
    } catch (err) {
      setError(err);
    }
  }

  function onLang() {
    refresh();
  }

  saveBtn.addEventListener('click', onSave);
  importBtn.addEventListener('click', onImport);
  listEl.addEventListener('click', onListClick);
  window.addEventListener('rs:langchange', onLang);
  window.addEventListener('rs:presets-changed', refresh);
  refresh();

  function destroy() {
    saveBtn.removeEventListener('click', onSave);
    importBtn.removeEventListener('click', onImport);
    listEl.removeEventListener('click', onListClick);
    window.removeEventListener('rs:langchange', onLang);
    window.removeEventListener('rs:presets-changed', refresh);
    modal.remove();
  }

  return { id: MODAL_ID, refresh, destroy };
}

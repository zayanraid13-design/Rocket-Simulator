// Preset store: sparse built-in overlays plus strict custom preset CRUD in rs-custom-presets (max 20).
import { readSetting, writeSetting } from './storage-keys.js';
import { BUILTINS, PRESET_ORDER } from './presets-data.js';
import {
  buildPairs, clampAll, mergeDefaults, paramList, validateAllStrict,
} from './presets-schema.js';

const MAX_CUSTOM = 20;
const STORE_VERSION = 1;

function presetError(code, details) {
  const err = new Error(code);
  err.code = code;
  if (details) err.details = details;
  return err;
}

function loadStore() {
  const raw = readSetting('customPresets', null);
  const items = {};
  if (raw && typeof raw === 'object' && raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items)) {
    for (const [id, rec] of Object.entries(raw.items)) {
      if (rec && typeof rec === 'object' && typeof rec.name === 'string' && rec.values && typeof rec.values === 'object') {
        items[id] = { name: rec.name, values: { ...rec.values } };
      }
    }
  }
  return { version: STORE_VERSION, items };
}

function emitChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('rs:presets-changed'));
}

function saveStore(store) {
  writeSetting('customPresets', store, { source: 'presets' });
  emitChange();
}

export function initPresets(schema) {
  const params = paramList(schema);
  const bySid = new Map(params.map((p) => [Number(p.sid), p]));

  function get(id) {
    if (Object.prototype.hasOwnProperty.call(BUILTINS, id)) {
      const base = BUILTINS[id];
      return { id: base.id, name: base.name, builtin: true, overrides: { ...base.overrides } };
    }
    const store = loadStore();
    const rec = store.items[id];
    if (!rec) return null;
    return { id, name: rec.name, builtin: false, overrides: { ...rec.values } };
  }

  function list() {
    const out = PRESET_ORDER.map((id) => ({ id, name: BUILTINS[id].name, builtin: true }));
    const store = loadStore();
    for (const [id, rec] of Object.entries(store.items)) out.push({ id, name: rec.name, builtin: false });
    return out;
  }

  function applyPreset(id, sim) {
    const preset = get(id);
    if (!preset) return { ok: false, code: -4, pairs: [], values: {} };
    const values = mergeDefaults(schema, preset.overrides);
    const pairs = buildPairs(schema, values);
    let code = 0;
    if (sim && typeof sim.applyParams === 'function') {
      const rc = sim.applyParams(pairs);
      if (typeof rc === 'number') code = rc;
    }
    if (code === 0) writeSetting('preset', id, { source: 'presets' });
    return { ok: code === 0, code, pairs, values };
  }

  function saveCustom(name, values) {
    const store = loadStore();
    if (Object.keys(store.items).length >= MAX_CUSTOM) throw presetError('limit');
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) throw presetError('name');
    const checked = validateAllStrict(schema, values);
    if (!checked.ok) throw presetError('invalid', checked.errors);
    const count = Object.keys(store.items).length + 1;
    let id = `custom-${Date.now().toString(36)}-${count}`;
    while (Object.prototype.hasOwnProperty.call(store.items, id) || Object.prototype.hasOwnProperty.call(BUILTINS, id)) {
      id = `${id}x`;
    }
    const full = {};
    for (const p of params) full[p.sid] = checked.values[p.sid];
    store.items[id] = { name: cleanName, values: full };
    saveStore(store);
    return id;
  }

  function deleteCustom(id) {
    if (Object.prototype.hasOwnProperty.call(BUILTINS, id)) return false;
    const store = loadStore();
    if (!store.items[id]) return false;
    delete store.items[id];
    saveStore(store);
    return true;
  }

  function exportJson(id) {
    const preset = get(id);
    if (!preset) throw presetError('unknown');
    const clamped = clampAll(schema, mergeDefaults(schema, preset.overrides));
    if (!clamped.ok) throw presetError('invalid');
    const values = {};
    for (const p of params) values[String(p.sid)] = clamped.values[p.sid];
    return JSON.stringify({ version: STORE_VERSION, name: preset.name, values });
  }

  function importJson(raw) {
    let parsed;
    try {
      parsed = JSON.parse(String(raw));
    } catch (err) {
      throw presetError('invalid');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw presetError('invalid');
    const source = parsed.values;
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw presetError('invalid');
    const rawValues = {};
    for (const p of params) {
      const key = String(p.sid);
      if (!Object.prototype.hasOwnProperty.call(source, key)) throw presetError('invalid');
      rawValues[p.sid] = source[key];
    }
    const clamped = clampAll(schema, rawValues);
    if (!clamped.ok) throw presetError('invalid');
    const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Imported preset';
    return saveCustom(name, clamped.values);
  }

  return { list, get, applyPreset, saveCustom, deleteCustom, exportJson, importJson };
}

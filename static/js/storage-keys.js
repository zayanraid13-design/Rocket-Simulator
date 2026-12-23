// Single source of truth for the rs-* Web Storage keys, defaults and change events.
export const KEYS = Object.freeze({
  theme: 'rs-theme',
  hc: 'rs-hc',
  colorblind: 'rs-colorblind',
  dyslexia: 'rs-dyslexia',
  dyscalculia: 'rs-dyscalculia',
  rm: 'rs-rm',
  kbd: 'rs-kbd',
  viewMode: 'rs-view-mode',
  lang: 'rs-lang',
  sfxOn: 'rs-sfx-on',
  sfxVol: 'rs-sfx-vol',
  deviceMode: 'rs-device-mode',
  tutorialSeen: 'rs-tutorial-seen',
  preset: 'rs-preset',
  customPresets: 'rs-custom-presets',
  mcConfig: 'rs-mc-config',
  quizSession: 'rs-quiz-session',
  level: 'rs-level',
});

export const DEFAULTS = Object.freeze({
  theme: 'dark',
  hc: 'off',
  colorblind: 'default',
  dyslexia: 'off',
  dyscalculia: 'off',
  rm: 'auto',
  kbd: 'on',
  viewMode: 'full',
  lang: 'en',
  sfxOn: 'off',
  sfxVol: '0.5',
  deviceMode: null,
  tutorialSeen: 'off',
  preset: 'falcon9',
  customPresets: '[]',
  mcConfig: '{}',
  quizSession: null,
  level: 'ks3',
});

// Keys stored as JSON strings; everything else is stored as a plain string.
const JSON_KEYS = new Set(['customPresets', 'mcConfig', 'quizSession']);
// Session-scoped key lives in sessionStorage, the rest in localStorage.
const SESSION_KEYS = new Set(['quizSession']);

function storageFor(name) {
  try {
    return SESSION_KEYS.has(name) ? window.sessionStorage : window.localStorage;
  } catch (err) {
    return null;
  }
}

function encode(name, value) {
  if (value === null || value === undefined) return null;
  if (JSON_KEYS.has(name)) return JSON.stringify(value);
  return String(value);
}

function decode(name, raw) {
  if (raw === null || raw === undefined) return undefined;
  if (!JSON_KEYS.has(name)) return raw;
  try {
    return JSON.parse(raw);
  } catch (err) {
    return undefined;
  }
}

export function keyString(name) {
  return KEYS[name] || name;
}

export function hasSetting(name) {
  const store = storageFor(name);
  if (!store) return false;
  try {
    return store.getItem(keyString(name)) !== null;
  } catch (err) {
    return false;
  }
}

export function readSetting(name, fallback) {
  const store = storageFor(name);
  const def = fallback !== undefined ? fallback : DEFAULTS[name];
  if (!store) return def;
  try {
    const value = decode(name, store.getItem(keyString(name)));
    return value === undefined || value === null ? def : value;
  } catch (err) {
    return def;
  }
}

export function writeSetting(name, value, options = {}) {
  const store = storageFor(name);
  const key = keyString(name);
  if (store) {
    try {
      const encoded = encode(name, value);
      if (encoded === null) store.removeItem(key);
      else store.setItem(key, encoded);
    } catch (err) {
      // Storage can be full or blocked; in-memory state still applies.
    }
  }
  if (!options.silent && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('rs:settingchange', {
        detail: { key, name, value, source: options.source || 'storage-keys' },
      })
    );
  }
  return value;
}

export function removeSetting(name, options = {}) {
  return writeSetting(name, null, options);
}

export function clearSettings() {
  for (const name of Object.keys(KEYS)) {
    const store = storageFor(name);
    if (!store) continue;
    try {
      store.removeItem(KEYS[name]);
    } catch (err) {
      // ignore blocked storage
    }
  }
}

export function onSettingChange(handler) {
  const listener = (event) => {
    if (event && event.detail) handler(event.detail);
  };
  window.addEventListener('rs:settingchange', listener);
  return () => window.removeEventListener('rs:settingchange', listener);
}

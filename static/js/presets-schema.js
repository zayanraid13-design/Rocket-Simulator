// Schema value helpers: defaults, strict validation, clamping and pair encoding for presets and deck.
export function paramList(schema) {
  const list = Array.isArray(schema && schema.parameters) ? schema.parameters : [];
  return [...list].sort((a, b) => Number(a.sid) - Number(b.sid));
}

export function defaultsMap(schema) {
  const out = {};
  for (const p of paramList(schema)) out[Number(p.sid)] = Number(p.default);
  return out;
}

function enumOptions(param) {
  if (Array.isArray(param.options) && param.options.length) return param.options.map(Number);
  const opts = [];
  for (let v = Number(param.min); v <= Number(param.max); v += 1) opts.push(v);
  return opts;
}

export function clampValue(param, raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return NaN;
  if (param.type === 'enum') {
    const opts = enumOptions(param);
    let best = opts[0];
    let dist = Math.abs(n - best);
    for (const opt of opts) {
      const d = Math.abs(n - opt);
      if (d < dist) { best = opt; dist = d; }
    }
    return best;
  }
  let v = Math.min(Number(param.max), Math.max(Number(param.min), n));
  if (param.type === 'int') v = Math.round(v);
  return v;
}

export function validateValue(param, raw) {
  if (raw === '' || raw === null || raw === undefined) return { ok: false, reason: 'number' };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { ok: false, reason: 'number' };
  if (param.type === 'enum') {
    const opts = enumOptions(param);
    return opts.includes(n) ? { ok: true, value: n } : { ok: false, reason: 'enum' };
  }
  if (param.type === 'int' && !Number.isInteger(n)) return { ok: false, reason: 'int' };
  if (n < Number(param.min) || n > Number(param.max)) return { ok: false, reason: 'bounds' };
  return { ok: true, value: n };
}

// Accepts an object keyed by numeric sid, string sid, or dotted parameter id; arrays map index 0 to sid 1.
export function normalizeValues(schema, input) {
  const out = {};
  const isArray = Array.isArray(input);
  for (const p of paramList(schema)) {
    if (isArray) {
      out[p.sid] = input[p.sid - 1] !== undefined ? input[p.sid - 1] : input[p.sid];
      continue;
    }
    const src = input && typeof input === 'object' ? input : {};
    let raw;
    if (Object.prototype.hasOwnProperty.call(src, p.sid)) raw = src[p.sid];
    else if (Object.prototype.hasOwnProperty.call(src, String(p.sid))) raw = src[String(p.sid)];
    else if (Object.prototype.hasOwnProperty.call(src, p.id)) raw = src[p.id];
    out[p.sid] = raw;
  }
  return out;
}

export function validateAllStrict(schema, input) {
  const raw = normalizeValues(schema, input);
  const values = {};
  const errors = [];
  for (const p of paramList(schema)) {
    const res = validateValue(p, raw[p.sid]);
    if (!res.ok) errors.push({ sid: p.sid, id: p.id, reason: res.reason });
    else values[p.sid] = res.value;
  }
  return { ok: errors.length === 0, values, errors };
}

export function clampAll(schema, input) {
  const raw = normalizeValues(schema, input);
  const values = {};
  for (const p of paramList(schema)) {
    if (raw[p.sid] === undefined || raw[p.sid] === null || raw[p.sid] === '') return { ok: false, values: null };
    const n = Number(raw[p.sid]);
    if (!Number.isFinite(n)) return { ok: false, values: null };
    values[p.sid] = clampValue(p, n);
  }
  return { ok: true, values };
}

export function buildPairs(schema, values) {
  const pairs = [];
  for (const p of paramList(schema)) pairs.push(p.sid, Number(values[p.sid]));
  return pairs;
}

export function mergeDefaults(schema, overrides) {
  const out = defaultsMap(schema);
  if (overrides && typeof overrides === 'object') {
    for (const [key, val] of Object.entries(overrides)) {
      const sid = Number(key);
      if (Object.prototype.hasOwnProperty.call(out, sid) && Number.isFinite(Number(val))) out[sid] = Number(val);
    }
  }
  return out;
}

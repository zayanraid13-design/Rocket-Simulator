// Unit expressions for quiz answers: exact tokens, SI prefixes, compound units, dimensions and SI factors.
const EXACT = Object.freeze({
  '1': { dim: [0, 0, 0], factor: 1, kind: 'one' },
  '%': { dim: [0, 0, 0], factor: 0.01, kind: 'percent' },
  rad: { dim: [0, 0, 0], factor: 1, kind: 'angle' },
  deg: { dim: [0, 0, 0], factor: Math.PI / 180, kind: 'angle' },
  '\u00b0': { dim: [0, 0, 0], factor: Math.PI / 180, kind: 'angle' },
  m: { dim: [0, 1, 0], factor: 1, kind: 'regular' },
  kg: { dim: [1, 0, 0], factor: 1, kind: 'regular' },
  g: { dim: [1, 0, 0], factor: 0.001, kind: 'regular' },
  s: { dim: [0, 0, 1], factor: 1, kind: 'regular' },
  min: { dim: [0, 0, 1], factor: 60, kind: 'regular' },
  h: { dim: [0, 0, 1], factor: 3600, kind: 'regular' },
  t: { dim: [1, 0, 0], factor: 1000, kind: 'regular' },
  Hz: { dim: [0, 0, -1], factor: 1, kind: 'regular' },
  N: { dim: [1, 1, -2], factor: 1, kind: 'regular' },
  Pa: { dim: [1, -1, -2], factor: 1, kind: 'regular' },
  bar: { dim: [1, -1, -2], factor: 100000, kind: 'regular' },
  J: { dim: [1, 2, -2], factor: 1, kind: 'regular' },
  W: { dim: [1, 2, -3], factor: 1, kind: 'regular' },
});

const PREFIXES = Object.freeze({ p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, c: 1e-2, k: 1e3, M: 1e6, G: 1e9 });
const PREFIXABLE = new Set(['m', 'g', 's', 'Hz', 'N', 'Pa', 'J', 'W', 'bar']);
const SUPER = {
  '\u2070': '0', '\u00b9': '1', '\u00b2': '2', '\u00b3': '3', '\u2074': '4',
  '\u2075': '5', '\u2076': '6', '\u2077': '7', '\u2078': '8', '\u2079': '9',
  '\u207b': '-', '\u207a': '+',
};

function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

function isLetter(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
}

// Normalizes superscripts, operator glyphs, micro signs, spaces and the ms^-n area alias.
export function normalizeUnitText(input) {
  return String(input)
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ')
    .replace(/[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207a\u207b]+/g, (run) => {
      return '^' + run.split('').map((ch) => SUPER[ch] || '').join('');
    })
    .replace(/[\u00d7\u22c5\u00b7\u2219]/g, '*')
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/[\u00b5\u03bc]/g, 'u')
    .replace(/(^|[^A-Za-z])ms\^(-?[123])(?![0-9A-Za-z])/g, '$1m s^$2');
}

function lookupUnit(name) {
  if (Object.prototype.hasOwnProperty.call(EXACT, name)) {
    const base = EXACT[name];
    return { dim: base.dim.slice(), factor: base.factor, kind: base.kind };
  }
  if (name.length >= 2) {
    const prefix = PREFIXES[name[0]];
    const rest = name.slice(1);
    if (prefix !== undefined && PREFIXABLE.has(rest)) {
      const base = EXACT[rest];
      return { dim: base.dim.slice(), factor: prefix * base.factor, kind: 'regular' };
    }
  }
  return null;
}

function kindAfterMultiply(a, b) {
  if (a === 'one') return b;
  if (b === 'one') return a;
  if (a === 'regular' || b === 'regular') return 'regular';
  if (a === 'angle' && b === 'angle') return 'angle';
  return 'regular';
}

// Parses a unit expression and returns { ok, dim, factor, kind, angle, percent, canonical } or { ok:false, errorCode }.
export function parseUnitExpression(input) {
  if (typeof input !== 'string') return { ok: false, errorCode: 'syntax' };
  const s = normalizeUnitText(input).trim();
  if (!s || s.length > 80) return { ok: false, errorCode: 'syntax' };
  let pos = 0;
  const bail = (code) => { throw { unitCode: code }; };

  function applyExponent(base) {
    let exp = 1;
    if (s[pos] === '^') {
      pos += 1;
      let sign = 1;
      if (s[pos] === '+') pos += 1;
      else if (s[pos] === '-') { sign = -1; pos += 1; }
      const start = pos;
      while (isDigit(s[pos])) pos += 1;
      if (pos === start) bail('syntax');
      exp = sign * Number(s.slice(start, pos));
    } else if (isDigit(s[pos])) {
      const start = pos;
      while (isDigit(s[pos])) pos += 1;
      exp = Number(s.slice(start, pos));
    }
    if (!Number.isInteger(exp) || Math.abs(exp) > 64) bail('range');
    if (exp === 1) return { dim: base.dim.slice(), factor: base.factor, kind: base.kind };
    const factor = Math.pow(base.factor, exp);
    if (!Number.isFinite(factor) || factor === 0) bail('range');
    return {
      dim: base.dim.map((value) => value * exp),
      factor,
      kind: base.kind === 'one' ? 'one' : 'regular',
    };
  }

  function parseAtom(depth) {
    if (depth > 8) bail('syntax');
    const ch = s[pos];
    if (ch === '(') {
      pos += 1;
      while (s[pos] === ' ') pos += 1;
      const inner = parseExpr(depth + 1);
      while (s[pos] === ' ') pos += 1;
      if (s[pos] !== ')') bail('syntax');
      pos += 1;
      return applyExponent(inner);
    }
    if (ch === '\u00b0') { pos += 1; return applyExponent(lookupUnit('\u00b0')); }
    if (ch === '%') { pos += 1; return applyExponent(lookupUnit('%')); }
    if (ch === '1') {
      pos += 1;
      if (isDigit(s[pos]) || s[pos] === '.' || s[pos] === ',') bail('syntax');
      return applyExponent(lookupUnit('1'));
    }
    if (isLetter(ch)) {
      const start = pos;
      while (isLetter(s[pos])) pos += 1;
      const base = lookupUnit(s.slice(start, pos));
      if (!base) bail('unknown-unit');
      return applyExponent(base);
    }
    bail('syntax');
  }

  function parseExpr(depth) {
    let acc = parseAtom(depth);
    for (let guard = 0; guard < 80; guard += 1) {
      let hadSpace = false;
      while (s[pos] === ' ') { pos += 1; hadSpace = true; }
      if (pos >= s.length || s[pos] === ')') break;
      const ch = s[pos];
      let op = null;
      if (ch === '*' || ch === '/') { op = ch; pos += 1; }
      else if (hadSpace) op = '*';
      else break;
      while (s[pos] === ' ') pos += 1;
      const rhs = parseAtom(depth);
      const sign = op === '*' ? 1 : -1;
      let factor;
      if (op === '/') {
        if (rhs.factor === 0 || Math.abs(rhs.factor) < 1e-300) bail('range');
        factor = acc.factor / rhs.factor;
      } else {
        factor = acc.factor * rhs.factor;
      }
      if (!Number.isFinite(factor) || factor === 0) bail('range');
      acc = {
        dim: [
          acc.dim[0] + sign * rhs.dim[0],
          acc.dim[1] + sign * rhs.dim[1],
          acc.dim[2] + sign * rhs.dim[2],
        ],
        factor,
        kind: op === '/' ? 'regular' : kindAfterMultiply(acc.kind, rhs.kind),
      };
    }
    return acc;
  }

  try {
    const result = parseExpr(0);
    while (s[pos] === ' ') pos += 1;
    if (pos !== s.length) return { ok: false, errorCode: 'syntax' };
    return {
      ok: true,
      dim: result.dim,
      factor: result.factor,
      kind: result.kind,
      angle: result.kind === 'angle',
      percent: result.kind === 'percent',
      canonical: s,
    };
  } catch (err) {
    return { ok: false, errorCode: err && err.unitCode ? err.unitCode : 'syntax' };
  }
}

export function dimEquals(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

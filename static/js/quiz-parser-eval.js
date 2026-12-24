// Forgiving answer normalization and a guarded recursive-descent math evaluator (no eval).
const SUPER = {
  '\u2070': '0', '\u00b9': '1', '\u00b2': '2', '\u00b3': '3', '\u2074': '4',
  '\u2075': '5', '\u2076': '6', '\u2077': '7', '\u2078': '8', '\u2079': '9',
  '\u207b': '-', '\u207a': '+',
};

// Normalizes digits, separators, \frac, superscripts, operators, pi, micro, sqrt and x-times-ten.
export function normalizeAnswer(raw) {
  let text = String(raw);
  text = text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (ch) => {
    const code = ch.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
  text = text.replace(/\u066b/g, '.').replace(/\u066c/g, ',');
  text = text.replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ');
  for (let i = 0; i < 4; i += 1) {
    const next = text.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '(($1)/($2))');
    if (next === text) break;
    text = next;
  }
  text = text.replace(/[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207a\u207b]+/g, (run) => {
    return '^' + run.split('').map((ch) => SUPER[ch] || '').join('');
  });
  text = text
    .replace(/[\u00d7\u22c5\u00b7\u2219]/g, '*')
    .replace(/\u00f7/g, '/')
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/\u03c0/g, 'pi')
    .replace(/[\u00b5\u03bc]/g, 'u')
    .replace(/\u221a/g, 'sqrt');
  text = text.replace(/(\d|\.)\s*[xX]\s*(?=10\s*\^)/g, '$1*');
  return { ok: true, text: text.trim() };
}

// Evaluates the leading math expression and returns { ok, value, end } or { ok:false, errorCode }.
export function evaluateMath(input) {
  const s = String(input);
  let pos = 0;
  let lastEnd = 0;
  let lastKind = 'other';
  let tokens = 0;
  let steps = 0;
  const bail = (code) => { throw { mathCode: code }; };
  const isDigit = (ch) => ch >= '0' && ch <= '9';
  const skipWs = () => { while (s[pos] === ' ') pos += 1; };
  const finite = (value) => {
    if (!Number.isFinite(value)) bail('range');
    return value;
  };
  const countToken = () => {
    tokens += 1;
    if (tokens > 120) bail('range');
  };
  const countStep = () => {
    steps += 1;
    if (steps > 200) bail('range');
  };

  function parseNumber() {
    const start = pos;
    let intDigits = 0;
    while (isDigit(s[pos])) { pos += 1; intDigits += 1; }
    if (s[pos] === ',') {
      if (intDigits < 1 || intDigits > 3) bail('syntax');
      while (s[pos] === ',') {
        pos += 1;
        let group = 0;
        while (isDigit(s[pos])) { pos += 1; group += 1; }
        if (group !== 3) bail('syntax');
      }
    }
    if (s[pos] === '.') {
      pos += 1;
      let frac = 0;
      while (isDigit(s[pos])) { pos += 1; frac += 1; }
      if (frac === 0) bail('syntax');
    }
    if (s[pos] === 'e' || s[pos] === 'E') {
      let j = pos + 1;
      if (s[j] === '+' || s[j] === '-') j += 1;
      let expDigits = 0;
      while (isDigit(s[j])) { j += 1; expDigits += 1; }
      if (expDigits > 0) pos = j;
    }
    if (s[pos] === '.') bail('syntax');
    const value = Number(s.slice(start, pos).replace(/,/g, ''));
    if (!Number.isFinite(value)) bail('range');
    countToken();
    lastEnd = pos;
    lastKind = 'number';
    return value;
  }

  function parsePrimary(depth) {
    skipWs();
    const ch = s[pos];
    if (ch === undefined) bail('syntax');
    if (ch === '(') {
      if (depth + 1 > 24) bail('range');
      pos += 1;
      skipWs();
      const value = parseExpr(depth + 1);
      skipWs();
      if (s[pos] !== ')') bail('syntax');
      pos += 1;
      countToken();
      lastEnd = pos;
      lastKind = 'other';
      return value;
    }
    if (isDigit(ch) || ch === '.') return parseNumber();
    if (s.startsWith('sqrt', pos)) {
      pos += 4;
      countToken();
      skipWs();
      const arg = parsePrimary(depth);
      if (arg < 0) bail('range');
      const value = Math.sqrt(arg);
      finite(value);
      countStep();
      lastEnd = pos;
      lastKind = 'other';
      return value;
    }
    if (s.startsWith('pi', pos)) {
      pos += 2;
      countToken();
      lastEnd = pos;
      lastKind = 'other';
      return Math.PI;
    }
    bail('syntax');
  }

  function parseUnary(depth) {
    skipWs();
    const ch = s[pos];
    if (ch === '+') {
      pos += 1;
      return parseUnary(depth);
    }
    if (ch === '-') {
      pos += 1;
      const value = parseUnary(depth);
      const out = -value;
      countStep();
      lastKind = 'other';
      return out;
    }
    return parsePower(depth);
  }

  function parsePower(depth) {
    const base = parsePrimary(depth);
    const baseKind = lastKind;
    const beforePow = pos;
    skipWs();
    if (s[pos] === '^') {
      pos += 1;
      skipWs();
      const exp = parseUnary(depth);
      if (!Number.isFinite(exp) || Math.abs(exp) > 64) bail('range');
      const value = Math.pow(base, exp);
      finite(value);
      countStep();
      lastKind = baseKind === 'number' ? 'number' : 'other';
      return value;
    }
    pos = beforePow;
    lastKind = baseKind;
    return base;
  }

  function startsImplicit() {
    const ch = s[pos];
    if (ch === undefined) return false;
    if (ch === '(' || isDigit(ch) || ch === '.') return true;
    return s.startsWith('pi', pos) || s.startsWith('sqrt', pos);
  }

  function parseTerm(depth) {
    let left = parseUnary(depth);
    for (let guard = 0; guard < 100; guard += 1) {
      skipWs();
      const ch = s[pos];
      if (ch === '*') {
        pos += 1;
        const right = parseUnary(depth);
        left = finite(left * right);
        countStep();
        lastKind = 'other';
      } else if (ch === '/') {
        pos += 1;
        const right = parseUnary(depth);
        if (Math.abs(right) < 1e-300) bail('range');
        left = finite(left / right);
        countStep();
        lastKind = 'other';
      } else if (startsImplicit()) {
        if (lastKind === 'number' && (isDigit(ch) || ch === '.')) bail('syntax');
        if (ch === '(') {
          const save = { pos, lastEnd, lastKind, tokens, steps };
          try {
            const right = parsePower(depth);
            left = finite(left * right);
            countStep();
            lastKind = 'other';
          } catch (err) {
            if (!err || err.mathCode !== 'syntax') throw err;
            pos = save.pos;
            lastEnd = save.lastEnd;
            lastKind = save.lastKind;
            tokens = save.tokens;
            steps = save.steps;
            break;
          }
        } else {
          const right = parseUnary(depth);
          left = finite(left * right);
          countStep();
          lastKind = 'other';
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseExpr(depth) {
    let left = parseTerm(depth);
    for (let guard = 0; guard < 100; guard += 1) {
      skipWs();
      const ch = s[pos];
      if (ch !== '+' && ch !== '-') break;
      pos += 1;
      const right = parseTerm(depth);
      left = finite(ch === '+' ? left + right : left - right);
      countStep();
      lastKind = 'other';
    }
    return left;
  }

  try {
    if (!s) return { ok: false, errorCode: 'syntax' };
    const value = parseExpr(0);
    if (!Number.isFinite(value)) return { ok: false, errorCode: 'range' };
    return { ok: true, value, end: lastEnd };
  } catch (err) {
    return { ok: false, errorCode: err && err.mathCode ? err.mathCode : 'syntax' };
  }
}

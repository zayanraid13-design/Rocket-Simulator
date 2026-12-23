// Shared helpers for quiz templates: deterministic picks, number text and answer packing.
export function rnd(rng, min, max) {
  return min + (max - min) * rng();
}

export function rndInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

export function pick(rng, list) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

export function num(x, sig = 4) {
  if (!Number.isFinite(x)) return '0';
  const n = Number(x.toPrecision(sig));
  return String(n === 0 ? 0 : n);
}

export function unitText(unit) {
  if (unit === 'kg*m/s') return 'kg m/s';
  return unit;
}

export const TOL_REL = Object.freeze({ mode: 'rel', rel: 0.005 });

export function tolSf(sf) {
  return { mode: 'sf', sf };
}

// Packs a template output: params for the signature, SI-compatible expected value and derivation vars.
export function pack(input) {
  const unit = input.unit || '1';
  const tol = input.tol || TOL_REL;
  const digits = tol.mode === 'sf' ? tol.sf : tol.mode === 'abs' ? 1 : 4;
  const rounded = Number(input.raw.toPrecision(digits));
  const value = Number.isFinite(rounded) ? (rounded === 0 ? 0 : rounded) : 0;
  const resultText = num(input.raw, digits);
  const answer = unit === '1' ? resultText : resultText + ' ' + unitText(unit);
  return {
    params: Object.assign({}, input.params),
    expected: { value, unit },
    tolerance: tol,
    promptVars: Object.assign({}, input.promptVars || {}),
    hintVars: Object.assign({}, input.hintVars || {}),
    derive1Vars: Object.assign({}, input.derive1Vars || {}),
    derive2Vars: Object.assign({}, input.derive2Vars || {}, { result: resultText }),
    finalVars: { answer },
  };
}

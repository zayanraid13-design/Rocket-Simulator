// Facade for student answer parsing: math prefix, unit expression, dimensions, conversions and error codes.
import { normalizeAnswer, evaluateMath } from './quiz-parser-eval.js';
import { parseUnitExpression, dimEquals } from './quiz-parser-units.js';

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

function fail(errorCode) {
  return { ok: false, value: null, siValue: null, unit: null, errorCode };
}

function success(value, siValue, unit) {
  if (!Number.isFinite(value) || !Number.isFinite(siValue)) return fail('range');
  return { ok: true, value, siValue, unit, errorCode: null };
}

// Parses a student answer against an expected unit. Returns { ok, value, siValue, unit, errorCode }.
export function parseStudentAnswer(raw, expectedUnit) {
  if (typeof raw !== 'string') return fail('syntax');
  if (CONTROL.test(raw)) return fail('syntax');
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 256) return fail('syntax');
  const expected = parseUnitExpression(typeof expectedUnit === 'string' ? expectedUnit : '');
  if (!expected.ok) return fail('syntax');
  const normalized = normalizeAnswer(trimmed);
  if (!normalized.ok || !normalized.text) return fail('syntax');
  const math = evaluateMath(normalized.text);
  if (!math.ok) return fail(math.errorCode || 'syntax');
  const value = math.value;
  if (!Number.isFinite(value)) return fail('range');
  const rest = normalized.text.slice(math.end).trim();
  let unitInfo = null;
  if (rest) {
    const parsedUnit = parseUnitExpression(rest);
    if (!parsedUnit.ok) return fail(parsedUnit.errorCode || 'syntax');
    unitInfo = parsedUnit;
  }
  const zeroDim = expected.dim[0] === 0 && expected.dim[1] === 0 && expected.dim[2] === 0;
  if (zeroDim) {
    if (!unitInfo) {
      if (expected.kind === 'angle') return success(value, value * expected.factor, expected.canonical);
      if (expected.kind === 'percent') return success(value, value * expected.factor, expected.canonical);
      return success(value, value, expected.kind === 'one' ? '1' : expected.canonical);
    }
    if (!(unitInfo.dim[0] === 0 && unitInfo.dim[1] === 0 && unitInfo.dim[2] === 0)) return fail('unit-mismatch');
    if (expected.kind === 'angle' && (unitInfo.percent || unitInfo.kind !== 'angle')) return fail('unit-mismatch');
    const siValue = value * unitInfo.factor;
    if (!Number.isFinite(siValue)) return fail('range');
    return success(value, siValue, unitInfo.canonical);
  }
  if (!unitInfo) return fail('unit-mismatch');
  if (!dimEquals(unitInfo.dim, expected.dim)) return fail('unit-mismatch');
  const siValue = value * unitInfo.factor;
  if (!Number.isFinite(siValue)) return fail('range');
  return success(value, siValue, unitInfo.canonical);
}

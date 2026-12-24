// Quiz grading helpers: parser bridge, tolerance bands, worked derivation shape and feedback codes.
import { parseStudentAnswer } from './quiz-parser.js';

const SI_FACTORS = {
  '1': 1,
  'm/s': 1,
  m: 1,
  N: 1,
  J: 1,
  s: 1,
  Pa: 1,
  kPa: 1000,
  MPa: 1e6,
  'kg*m/s': 1,
  W: 1,
  'kg/s': 1,
  'W/m^2': 1,
  'rad/s': 1,
  rad: 1,
  deg: Math.PI / 180,
  '\u00b0': Math.PI / 180,
  '%': 0.01,
};

export function unitLabel(unit) {
  return unit === 'kg*m/s' ? 'kg m/s' : unit;
}

export function siFactor(unit) {
  return Object.prototype.hasOwnProperty.call(SI_FACTORS, unit) ? SI_FACTORS[unit] : 1;
}

export function withinTolerance(got, expected, tol) {
  if (!Number.isFinite(got) || !Number.isFinite(expected)) return false;
  const diff = Math.abs(got - expected);
  if (expected === 0) {
    const abs = tol && tol.mode === 'abs' && Number.isFinite(tol.abs) ? tol.abs : 1e-9;
    return diff <= abs;
  }
  if (!tol || tol.mode === 'rel') {
    const rel = tol && Number.isFinite(tol.rel) ? tol.rel : 0.005;
    return diff <= rel * Math.abs(expected);
  }
  if (tol.mode === 'sf') {
    const sf = Number.isInteger(tol.sf) && tol.sf > 0 ? tol.sf : 3;
    const halfUlp = 0.5 * Math.pow(10, Math.floor(Math.log10(Math.abs(expected))) - (sf - 1));
    return diff <= halfUlp + 1e-12 * Math.abs(expected);
  }
  if (tol.mode === 'abs') {
    return diff <= (Number.isFinite(tol.abs) ? tol.abs : 0);
  }
  return false;
}

export function evaluateNumeric(question, rawInput) {
  const parsed = parseStudentAnswer(rawInput, question.expected.unit);
  if (!parsed || parsed.ok !== true) {
    const code = parsed && typeof parsed.errorCode === 'string' ? parsed.errorCode : 'syntax';
    return {
      ok: false,
      correct: false,
      errorCode: code,
      feedbackKey: code === 'unit-mismatch' ? 'quiz.feedback.unit' : 'quiz.feedback.invalid',
      parsed: null,
    };
  }
  const correct = withinTolerance(parsed.siValue, question.expected.siValue, question.tolerance);
  return {
    ok: true,
    correct,
    errorCode: correct ? 'none' : 'magnitude',
    feedbackKey: correct ? 'quiz.feedback.correct' : 'quiz.feedback.magnitude',
    parsed,
  };
}

export function evaluateConcept(question, rawInput) {
  const letter = String(rawInput === null || rawInput === undefined ? '' : rawInput).trim().toUpperCase();
  const valid = (question.options || []).some((option) => option.key === letter);
  if (!valid) {
    return { ok: false, correct: false, errorCode: 'syntax', feedbackKey: 'quiz.feedback.invalid', parsed: null };
  }
  const correct = letter === question.answerKey;
  return {
    ok: true,
    correct,
    errorCode: correct ? 'none' : 'magnitude',
    feedbackKey: correct ? 'quiz.feedback.correct' : 'quiz.feedback.magnitude',
    parsed: { value: letter, siValue: letter, unit: 'choice' },
  };
}

export function derivationFor(question) {
  if (question.kind === 'concept') {
    return {
      titleKey: 'quiz.derive.title',
      steps: [],
      finalKey: 'quiz.derive.answerOption',
      finalVars: { key: question.answerKey },
      correctKey: question.answerKey,
      whyKey: question.whyKey,
      whyVars: question.whyVars || {},
    };
  }
  return {
    titleKey: 'quiz.derive.title',
    steps: [
      { key: question.derive1Key, vars: question.derive1Vars || {} },
      { key: question.derive2Key, vars: question.derive2Vars || {} },
    ],
    finalKey: question.finalKey || 'quiz.derive.final',
    finalVars: question.finalVars || {},
  };
}

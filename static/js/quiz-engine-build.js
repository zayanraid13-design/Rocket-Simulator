// Pure quiz question builders and pool helpers shared by the procedural engine.
import { NUMERIC_TEMPLATES, CONCEPTS } from './quiz-templates.js';
import { fnv1a64 } from './quiz-engine-session.js';
import { siFactor, unitLabel } from './quiz-engine-grade.js';

export function shuffle(list, rng) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function sortedParams(params) {
  const src = params && typeof params === 'object' ? params : {};
  return Object.keys(src).sort().map((key) => key + '=' + String(src[key])).join('&');
}

function matchesTag(item, active) {
  return item.tags.some(
    (tag) => (active.level === 'all' || tag.level === active.level)
      && (active.topic === 'all' || tag.topic === active.topic)
  );
}

export function poolFor(active) {
  return {
    numeric: NUMERIC_TEMPLATES.filter((item) => matchesTag(item, active)),
    concept: CONCEPTS.filter((item) => matchesTag(item, active)),
  };
}

export function pickTag(item, active, rng) {
  const options = item.tags.filter(
    (tag) => (active.level === 'all' || tag.level === active.level)
      && (active.topic === 'all' || tag.topic === active.topic)
  );
  if (!options.length) return item.tags[0];
  return options[Math.min(options.length - 1, Math.floor(rng() * options.length))];
}

export function signatureOf(question) {
  return fnv1a64(question.templateId + '|' + sortedParams(question.params));
}

export function buildNumeric(item, level, topic, difficulty, rng) {
  const data = item.generate(rng, { level, topic, difficulty });
  const unit = data.expected.unit;
  const expectedValue = data.expected.value;
  const expected = {
    value: expectedValue,
    siValue: expectedValue * siFactor(unit),
    unit,
    display: data.finalVars.answer,
  };
  const tol = data.tolerance || { mode: 'rel', rel: 0.005 };
  let formatKey = 'quiz.format.unit';
  let formatVars = { unit: unitLabel(unit) };
  if (unit === '1') {
    formatKey = tol.mode === 'sf' ? 'quiz.format.roundPlain' : 'quiz.format.plain';
    formatVars = tol.mode === 'sf' ? { sf: tol.sf } : {};
  } else if (tol.mode === 'sf') {
    formatKey = 'quiz.format.round';
    formatVars = { sf: tol.sf, unit: unitLabel(unit) };
  }
  return {
    kind: 'numeric',
    templateId: item.id,
    conceptId: null,
    level,
    topic,
    difficulty,
    promptKey: 'quiz.tpl.' + item.id + '.prompt',
    promptVars: data.promptVars || {},
    hintKey: 'quiz.tpl.' + item.id + '.hint',
    hintVars: data.hintVars || {},
    formatKey,
    formatVars,
    expected,
    tolerance: tol,
    options: null,
    answerKey: expected.display,
    derive1Key: 'quiz.tpl.' + item.id + '.derive1',
    derive1Vars: data.derive1Vars || {},
    derive2Key: 'quiz.tpl.' + item.id + '.derive2',
    derive2Vars: data.derive2Vars || {},
    finalKey: 'quiz.derive.final',
    finalVars: data.finalVars || { answer: expected.display },
    whyKey: null,
    whyVars: {},
    params: data.params || {},
  };
}

export function buildConcept(item, level, topic, difficulty, rng) {
  const order = shuffle(['A', 'B', 'C'], rng);
  const options = order.map((orig, idx) => ({
    key: 'ABC'[idx],
    textKey: 'quiz.concept.' + item.id + '.opt' + orig,
    textVars: {},
  }));
  const answerKey = 'ABC'[order.indexOf(item.correct)];
  return {
    kind: 'concept',
    templateId: item.id,
    conceptId: item.id,
    level,
    topic,
    difficulty,
    promptKey: 'quiz.concept.' + item.id + '.prompt',
    promptVars: {},
    hintKey: 'quiz.hint.generic',
    hintVars: {},
    formatKey: 'quiz.format.concept',
    formatVars: {},
    expected: { value: answerKey, siValue: answerKey, unit: 'choice', display: answerKey },
    tolerance: null,
    options,
    answerKey,
    derive1Key: null,
    derive1Vars: {},
    derive2Key: null,
    derive2Vars: {},
    finalKey: 'quiz.derive.answerOption',
    finalVars: { key: answerKey },
    whyKey: 'quiz.concept.' + item.id + '.why',
    whyVars: {},
    params: { order: order.join('') },
  };
}

export function buildQuestion(item, level, topic, difficulty, rng) {
  if (item.options) return buildConcept(item, level, topic, difficulty, rng);
  return buildNumeric(item, level, topic, difficulty, rng);
}

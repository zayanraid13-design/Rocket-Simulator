// Seeded procedural quiz engine: question pools, non-repeat bags, grading and session state.
import {
  LEVELS,
  NUMERIC_TEMPLATES,
  CONCEPTS,
  itemById,
  tagTopic,
} from './quiz-templates.js';
import {
  createSession,
  loadSession,
  saveSession,
  normalizeSeed,
  makeRng,
  fnv1a64,
  normalizeFilters,
  MAX_RECENT,
} from './quiz-engine-session.js';
import {
  evaluateNumeric,
  evaluateConcept,
  derivationFor,
  siFactor,
  unitLabel,
} from './quiz-engine-grade.js';

function shuffle(list, rng) {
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

function poolFor(active) {
  return {
    numeric: NUMERIC_TEMPLATES.filter((item) => matchesTag(item, active)),
    concept: CONCEPTS.filter((item) => matchesTag(item, active)),
  };
}

function pickTag(item, active, rng) {
  const options = item.tags.filter(
    (tag) => (active.level === 'all' || tag.level === active.level)
      && (active.topic === 'all' || tag.topic === active.topic)
  );
  if (!options.length) return item.tags[0];
  return options[Math.min(options.length - 1, Math.floor(rng() * options.length))];
}

export function createQuizEngine(seed) {
  const explicit = seed !== undefined && seed !== null;
  let session = explicit ? createSession(normalizeSeed(seed)) : (loadSession() || createSession(normalizeSeed(null)));
  if (!explicit) saveSession(session);
  let rng = makeRng(normalizeSeed(session.seed));
  let bags = { key: '', numeric: [], concept: [], nBag: [], cBag: [], types: [] };

  function resetBags(active) {
    const key = active.level + '|' + active.topic;
    if (bags.key === key) return;
    const pool = poolFor(active);
    bags = { key, numeric: pool.numeric, concept: pool.concept, nBag: [], cBag: [], types: [] };
  }

  function nextKind() {
    const hasNumeric = bags.numeric.length > 0;
    const hasConcept = bags.concept.length > 0;
    if (!hasNumeric && !hasConcept) return null;
    if (!hasNumeric) return 'concept';
    if (!hasConcept) return 'numeric';
    if (!bags.types.length) {
      bags.types = shuffle(['numeric', 'numeric', 'numeric', 'numeric', 'concept'], rng);
    }
    return bags.types.pop();
  }

  function takeItem(kind) {
    const pool = kind === 'numeric' ? bags.numeric : bags.concept;
    const bagKey = kind === 'numeric' ? 'nBag' : 'cBag';
    if (!bags[bagKey].length) bags[bagKey] = shuffle(pool, rng);
    return bags[bagKey].pop();
  }

  function buildNumeric(item, level, topic, difficulty) {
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

  function buildConcept(item, level, topic, difficulty) {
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

  function buildQuestion(item, level, topic, difficulty) {
    if (item.options) return buildConcept(item, level, topic, difficulty);
    return buildNumeric(item, level, topic, difficulty);
  }

  function signatureOf(question) {
    return fnv1a64(question.templateId + '|' + sortedParams(question.params));
  }

  function finalize(question, active) {
    const sig = signatureOf(question);
    session.seq += 1;
    session.recent.push(sig);
    if (session.recent.length > MAX_RECENT) session.recent = session.recent.slice(-MAX_RECENT);
    session.filters = active;
    session = saveSession(session);
    const out = { ...question, id: 'q' + session.seq };
    delete out.params;
    return out;
  }

  function nextQuestion(filters) {
    const active = normalizeFilters(filters || session.filters);
    const forcedId = filters && typeof filters.templateId === 'string' ? filters.templateId : null;
    if (forcedId && itemById(forcedId)) {
      const item = itemById(forcedId);
      const level = LEVELS.includes(active.level) ? active.level : item.tags[0].level;
      const topic = tagTopic(item, level);
      return finalize(buildQuestion(item, level, topic, active.difficulty), active);
    }
    resetBags(active);
    if (!bags.numeric.length && !bags.concept.length) return null;
    let last = null;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const kind = nextKind();
      if (!kind) break;
      const item = takeItem(kind);
      if (!item) break;
      const tag = pickTag(item, active, rng);
      const q = buildQuestion(item, tag.level, tag.topic, active.difficulty);
      last = q;
      if (!session.recent.includes(signatureOf(q))) break;
    }
    if (!last) return null;
    return finalize(last, active);
  }

  function getStats() {
    return {
      seed: session.seed,
      attempts: session.attempts,
      correct: session.correct,
      streak: session.streak,
      accuracy: session.attempts ? session.correct / session.attempts : 0,
      recent: session.recent.slice(),
      last: { ...session.filters },
    };
  }

  function gradeAnswer(question, rawInput) {
    if (!question || typeof question !== 'object') {
      return {
        ok: false, correct: false, errorCode: 'syntax', feedbackKey: 'quiz.feedback.invalid',
        expected: null, derivation: null, parsed: null, stats: getStats(),
      };
    }
    const check = question.kind === 'concept'
      ? evaluateConcept(question, rawInput)
      : evaluateNumeric(question, rawInput);
    if (!check.ok) {
      return {
        ok: false,
        correct: false,
        errorCode: check.errorCode,
        feedbackKey: check.feedbackKey,
        expected: null,
        derivation: null,
        parsed: null,
        stats: getStats(),
      };
    }
    session.attempts += 1;
    if (check.correct) {
      session.correct += 1;
      session.streak += 1;
    } else {
      session.streak = 0;
    }
    session = saveSession(session);
    return {
      ok: true,
      correct: check.correct,
      errorCode: check.errorCode,
      feedbackKey: check.feedbackKey,
      expected: question.expected,
      derivation: derivationFor(question),
      parsed: check.parsed,
      stats: getStats(),
    };
  }

  function resetSession() {
    session = createSession(normalizeSeed(null));
    rng = makeRng(normalizeSeed(session.seed));
    bags = { key: '', numeric: [], concept: [], nBag: [], cBag: [], types: [] };
    session = saveSession(session);
    return getStats();
  }

  return { nextQuestion, gradeAnswer, getStats, resetSession };
}

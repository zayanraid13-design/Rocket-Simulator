// Seeded procedural quiz engine: question pools, non-repeat bags, grading and session state.
import {
  LEVELS,
  itemById,
  tagTopic,
} from './quiz-templates.js';
import {
  createSession,
  loadSession,
  saveSession,
  normalizeSeed,
  makeRng,
  normalizeFilters,
  MAX_RECENT,
} from './quiz-engine-session.js';
import {
  evaluateNumeric,
  evaluateConcept,
  derivationFor,
} from './quiz-engine-grade.js';
import {
  shuffle,
  poolFor,
  pickTag,
  buildQuestion,
  signatureOf,
} from './quiz-engine-build.js';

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
      return finalize(buildQuestion(item, level, topic, active.difficulty, rng), active);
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
      const q = buildQuestion(item, tag.level, tag.topic, active.difficulty, rng);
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

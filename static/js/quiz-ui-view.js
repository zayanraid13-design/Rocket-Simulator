// Quiz DOM rendering helpers. Every dynamic value goes through textContent only.
import { t, formatNumber } from './i18n.js';

export const LEVELS = ['ks3', 'gcse-foundation', 'gcse-higher', 'a-level', 'university'];
export const TOPICS = {
  ks3: ['motion', 'forces', 'energy', 'ratio'],
  'gcse-foundation': ['motion', 'forces', 'energy', 'rocket'],
  'gcse-higher': ['motion', 'forces', 'energy', 'orbits'],
  'a-level': ['mechanics', 'orbits', 'rocket', 'atmosphere'],
  university: ['propulsion', 'orbits', 'atmosphere', 'stability'],
};

const $ = (id) => document.getElementById(id);
const root = document.documentElement;

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function fillTopicOptions(level, selected) {
  const sel = $('quizTopicFilter');
  if (!sel) return 'all';
  sel.replaceChildren();
  const all = make('option', '', t('quiz.topic.all'));
  all.value = 'all';
  sel.appendChild(all);
  const topics = level !== 'all' && TOPICS[level] ? TOPICS[level] : [];
  for (const topic of topics) {
    const opt = make('option', '', t('quiz.topic.' + level + '.' + topic));
    opt.value = topic;
    sel.appendChild(opt);
  }
  sel.value = selected === 'all' || topics.includes(selected) ? selected : 'all';
  return sel.value;
}

export function setPaletteLabels() {
  const palette = $('quizSymbolPalette');
  if (!palette) return;
  palette.querySelectorAll('[data-insert]').forEach((btn) => {
    const symbol = btn.getAttribute('data-insert') || '';
    btn.setAttribute('aria-label', t('quiz.palette.insert', { symbol }));
  });
}

export function renderTeachers() {
  const list = $('quizTeachersList');
  if (!list) return;
  list.replaceChildren();
  for (const level of LEVELS) {
    const row = make('li', 'quiz-teacher-row');
    const link = make('a', 'quiz-level-link', t('quiz.level.' + level));
    link.href = '/questions.html?level=' + level;
    link.setAttribute('aria-label', t('quiz.teachers.useLevel') + ': ' + t('quiz.level.' + level));
    const topics = make('span', 'quiz-teacher-topics', TOPICS[level].map((topic) => t('quiz.topic.' + level + '.' + topic)).join(', '));
    row.append(link, topics);
    list.appendChild(row);
  }
}

export function renderStats(stats) {
  const s = stats || {};
  const attempts = Number(s.attempts) || 0;
  const correct = Number(s.correct) || 0;
  const streak = Number(s.streak) || 0;
  const accuracy = Number.isFinite(Number(s.accuracy)) ? Number(s.accuracy) : (attempts ? correct / attempts : 0);
  const scoreEl = $('quizScore');
  const streakEl = $('quizStreak');
  const attemptsEl = $('quizAttempts');
  const accuracyEl = $('quizAccuracy');
  if (scoreEl) {
    scoreEl.textContent = t('quiz.stats.score') + ': ' +
      t('quiz.stats.scoreValue', { correct: formatNumber(correct), attempts: formatNumber(attempts) });
  }
  if (streakEl) streakEl.textContent = t('quiz.stats.streak') + ': ' + t('quiz.stats.streakValue', { streak: formatNumber(streak) });
  if (attemptsEl) attemptsEl.textContent = t('quiz.stats.attempts') + ': ' + formatNumber(attempts);
  if (accuracyEl) {
    accuracyEl.textContent = t('quiz.stats.accuracy') + ': ' +
      t('quiz.stats.accuracyValue', { percent: formatNumber(Math.round(accuracy * 100)) });
  }
}

function clearDerivation() {
  const steps = $('quizDerivationSteps');
  const finalEl = $('quizDerivationFinal');
  const whyEl = $('quizDerivationWhy');
  const body = $('quizDerivationDysBody');
  if (steps) steps.replaceChildren();
  if (finalEl) finalEl.textContent = '';
  if (whyEl) { whyEl.textContent = ''; whyEl.hidden = true; }
  if (body) body.replaceChildren();
}

function metaLine(q) {
  const level = t('quiz.level.' + q.level);
  const topic = t('quiz.topic.' + q.level + '.' + q.topic);
  const difficulty = t('quiz.difficulty.' + q.difficulty);
  return t('quiz.meta.level') + ': ' + level + ' | ' + t('quiz.meta.topic') + ': ' + topic + ' | ' + t('quiz.meta.difficulty') + ': ' + difficulty;
}

export function renderNewQuestion(q, focus = true) {
  const promptEl = $('quizPrompt');
  const formatEl = $('quizFormat');
  const kindEl = $('quizKind');
  const metaEl = $('quizMeta');
  const feedbackEl = $('quizFeedback');
  const hintEl = $('quizHint');
  const derivEl = $('quizDerivation');
  const submitBtn = $('quizSubmitBtn');
  const nextBtn = $('quizNextBtn');
  const input = $('quizAnswerInput');
  const row = $('quizAnswerRow');
  const choices = $('quizChoices');
  if (promptEl) promptEl.textContent = t(q.promptKey, q.promptVars);
  if (formatEl) formatEl.textContent = q.formatKey ? t(q.formatKey, q.formatVars) : '';
  if (kindEl) kindEl.textContent = t(q.kind === 'concept' ? 'quiz.kind.concept' : 'quiz.kind.numeric');
  if (metaEl) metaEl.textContent = metaLine(q);
  if (feedbackEl) feedbackEl.replaceChildren();
  if (hintEl) { hintEl.hidden = true; hintEl.textContent = ''; }
  if (derivEl) derivEl.hidden = true;
  clearDerivation();
  if (nextBtn) nextBtn.disabled = true;
  if (submitBtn) submitBtn.disabled = false;
  if (input) {
    input.value = '';
    input.removeAttribute('aria-invalid');
  }
  const numeric = q.kind !== 'concept';
  if (row) row.hidden = !numeric;
  if (choices) {
    choices.querySelectorAll('.quiz-choice').forEach((node) => node.remove());
    choices.hidden = numeric;
    if (!numeric && Array.isArray(q.options)) {
      for (const opt of q.options) {
        const label = make('label', 'check-row quiz-choice');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'quizChoice';
        radio.value = opt.key;
        const text = make('span', 'check-text', opt.key + '. ' + t(opt.textKey, opt.textVars));
        label.append(radio, text);
        choices.appendChild(label);
      }
    }
  }
  root.dataset.rsQuizKind = q.kind;
  root.dataset.rsQuizTemplate = q.templateId || q.conceptId || '';
  root.dataset.rsQuizLevel = q.level || '';
  root.dataset.rsQuizUnit = q.expected && q.expected.unit ? q.expected.unit : '';
  root.dataset.rsQuizState = 'new';
  if (focus && numeric && input) input.focus();
}

export function showInvalid(res) {
  const feedbackEl = $('quizFeedback');
  const derivEl = $('quizDerivation');
  const nextBtn = $('quizNextBtn');
  const submitBtn = $('quizSubmitBtn');
  if (feedbackEl) feedbackEl.textContent = t((res && res.feedbackKey) || 'quiz.feedback.invalid');
  if (derivEl) derivEl.hidden = true;
  clearDerivation();
  if (nextBtn) nextBtn.disabled = true;
  if (submitBtn) submitBtn.disabled = false;
  const input = $('quizAnswerInput');
  if (input && root.dataset.rsQuizKind === 'numeric') input.setAttribute('aria-invalid', 'true');
  root.dataset.rsQuizState = 'invalid';
}

function answerText(q, res) {
  const expected = res.expected || q.expected || {};
  let shown = expected.display !== undefined ? String(expected.display) : '';
  if (q.kind === 'concept' && Array.isArray(q.options)) {
    const key = q.answerKey !== undefined ? q.answerKey : expected.display;
    const opt = q.options.find((item) => item.key === key);
    if (opt) shown = opt.key + '. ' + t(opt.textKey, opt.textVars);
  }
  return t('quiz.feedback.answer', { answer: shown });
}

function derivationParts(q, res) {
  const deriv = res.derivation || {};
  const rawSteps = Array.isArray(deriv.steps) ? deriv.steps : [];
  const steps = rawSteps.map((step) => t(step.key, step.vars)).filter((line) => line);
  const finalKey = deriv.finalKey || q.finalKey;
  const finalVars = deriv.finalVars || q.finalVars;
  const finalText = finalKey ? t(finalKey, finalVars) : '';
  const whyKey = deriv.whyKey || q.whyKey;
  const whyVars = deriv.whyVars || q.whyVars;
  const whyText = whyKey ? t(whyKey, whyVars) : '';
  return { steps, finalText, whyText };
}

export function showValidResult(q, res) {
  renderStats(res.stats);
  const feedbackEl = $('quizFeedback');
  if (feedbackEl) {
    feedbackEl.replaceChildren();
    feedbackEl.appendChild(make('span', 'quiz-feedback-main', t(res.feedbackKey)));
    feedbackEl.appendChild(make('span', 'quiz-feedback-answer', ' ' + answerText(q, res)));
  }
  const derivEl = $('quizDerivation');
  const stepsEl = $('quizDerivationSteps');
  const finalEl = $('quizDerivationFinal');
  const whyEl = $('quizDerivationWhy');
  const bodyEl = $('quizDerivationDysBody');
  const parts = derivationParts(q, res);
  if (stepsEl) {
    stepsEl.replaceChildren();
    parts.steps.forEach((line) => stepsEl.appendChild(make('li', 'math quiz-step', line)));
  }
  if (finalEl) finalEl.textContent = parts.finalText;
  if (whyEl) {
    whyEl.textContent = parts.whyText ? t('quiz.derive.why') + ': ' + parts.whyText : '';
    whyEl.hidden = !parts.whyText;
  }
  if (bodyEl) {
    bodyEl.replaceChildren();
    const rows = parts.steps.slice();
    if (parts.finalText) rows.push(parts.finalText);
    rows.forEach((line, index) => {
      const tr = document.createElement('tr');
      const th = make('th', '', String(index + 1));
      th.scope = 'row';
      const expr = make('td', 'math', line);
      const result = make('td', 'math', index === rows.length - 1 ? parts.finalText : '');
      tr.append(th, expr, result);
      bodyEl.appendChild(tr);
    });
  }
  if (derivEl) derivEl.hidden = false;
  const nextBtn = $('quizNextBtn');
  const submitBtn = $('quizSubmitBtn');
  if (nextBtn) nextBtn.disabled = false;
  if (submitBtn) submitBtn.disabled = true;
  const input = $('quizAnswerInput');
  if (input) input.removeAttribute('aria-invalid');
  root.dataset.rsQuizState = res.correct ? 'correct' : 'wrong';
}

export function repaint(q, res) {
  const input = $('quizAnswerInput');
  const draft = input ? input.value : '';
  const choices = $('quizChoices');
  const checked = choices ? choices.querySelector('input[name="quizChoice"]:checked') : null;
  const chosen = checked ? checked.value : (res && res.ok && res.parsed && res.parsed.unit === 'choice'
    ? String(res.parsed.value || '') : '');
  renderNewQuestion(q, false);
  if (input) input.value = draft;
  if (choices && chosen) {
    choices.querySelectorAll('input[name="quizChoice"]').forEach((radio) => {
      if (radio.value === chosen) radio.checked = true;
    });
  }
  if (!res) return;
  if (res.ok) showValidResult(q, res);
  else showInvalid(res);
}

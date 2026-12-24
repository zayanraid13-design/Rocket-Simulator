// Quiz page boot: filters, question flow, symbol palette, grading feedback and session stats.
import { t } from './i18n.js';
import { announce } from './shell.js';
import { getLevel, setLevel } from './curriculum.js';
import { createQuizEngine } from './quiz-engine.js';
import { initEquationsDrawer } from './equations-drawer.js';
import { registerShortcuts } from './shortcuts.js';
import {
  LEVELS, fillTopicOptions, setPaletteLabels, renderTeachers, renderStats,
  renderNewQuestion, showInvalid, showValidResult, repaint,
} from './quiz-ui-view.js';
import { state, initialFilters, explicitLevel, syncControls, currentFilters, currentRaw } from './quiz-ui-state.js';

const $ = (id) => document.getElementById(id);
const engine = createQuizEngine();

function loadNext(focus = true) {
  const q = engine.nextQuestion(currentFilters());
  state.question = q || null;
  state.result = null;
  state.answered = false;
  if (!q) {
    const promptEl = $('quizPrompt');
    const formatEl = $('quizFormat');
    const feedbackEl = $('quizFeedback');
    const nextBtn = $('quizNextBtn');
    const submitBtn = $('quizSubmitBtn');
    const derivEl = $('quizDerivation');
    if (promptEl) promptEl.textContent = t('quiz.empty');
    if (formatEl) formatEl.textContent = '';
    if (feedbackEl) feedbackEl.textContent = '';
    if (derivEl) derivEl.hidden = true;
    if (nextBtn) nextBtn.disabled = true;
    if (submitBtn) submitBtn.disabled = true;
    return;
  }
  renderNewQuestion(q, focus);
  announce(t('quiz.announce.new'));
}

function submitAnswer() {
  const q = state.question;
  if (!q || state.answered) return;
  const res = engine.gradeAnswer(q, currentRaw());
  state.result = res || null;
  if (!res || !res.ok) {
    showInvalid(res);
    announce(t((res && res.feedbackKey) || 'quiz.feedback.invalid'));
    return;
  }
  state.answered = true;
  showValidResult(q, res);
  announce(t(res.correct ? 'quiz.announce.correct' : 'quiz.announce.wrong'));
}

function showHint() {
  const q = state.question;
  const hintEl = $('quizHint');
  if (!q || !q.hintKey || !hintEl) return;
  hintEl.textContent = t('quiz.hint.label') + ': ' + t(q.hintKey, q.hintVars);
  hintEl.hidden = false;
}

function toggleHint() {
  const hintEl = $('quizHint');
  if (!hintEl) return;
  if (hintEl.hidden) showHint();
  else hintEl.hidden = true;
}

function toggleDerivation() {
  const derivEl = $('quizDerivation');
  if (!derivEl) return;
  if (!derivEl.hidden) { derivEl.hidden = true; return; }
  const steps = $('quizDerivationSteps');
  const finalEl = $('quizDerivationFinal');
  const ready = (steps && steps.children.length > 0) || (finalEl && finalEl.textContent.trim() !== '');
  if (ready) derivEl.hidden = false;
}

function insertSymbol(symbol) {
  const input = $('quizAnswerInput');
  const row = $('quizAnswerRow');
  if (!input || !symbol) return;
  if (row && row.hidden) return;
  const len = input.value.length;
  const start = input.selectionStart === null ? len : input.selectionStart;
  const end = input.selectionEnd === null ? start : input.selectionEnd;
  input.setRangeText(symbol, start, end, 'end');
  input.focus();
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function resetAll() {
  state.filters = { level: getLevel(), topic: 'all', difficulty: 1 };
  if (!LEVELS.includes(state.filters.level)) state.filters.level = 'ks3';
  state.question = null;
  state.result = null;
  state.answered = false;
  engine.resetSession();
  syncControls();
  renderStats(engine.getStats());
  loadNext();
}

function onLevelFilterChange() {
  const levelSel = $('quizLevelFilter');
  if (!levelSel) return;
  state.filters.level = LEVELS.includes(levelSel.value) ? levelSel.value : 'all';
  state.filters.topic = 'all';
  syncControls();
  if (state.filters.level !== 'all' && state.filters.level !== getLevel()) setLevel(state.filters.level);
  loadNext();
}

function wire() {
  const levelSel = $('quizLevelFilter');
  const topicSel = $('quizTopicFilter');
  const diffSel = $('quizDifficultyFilter');
  if (levelSel) levelSel.addEventListener('change', onLevelFilterChange);
  if (topicSel) {
    topicSel.addEventListener('change', () => {
      state.filters.topic = topicSel.value || 'all';
      loadNext();
    });
  }
  if (diffSel) {
    diffSel.addEventListener('change', () => {
      const n = Number(diffSel.value);
      state.filters.difficulty = [1, 2, 3].includes(n) ? n : 1;
      loadNext();
    });
  }
  const submitBtn = $('quizSubmitBtn');
  const hintBtn = $('quizHintBtn');
  const nextBtn = $('quizNextBtn');
  const resetBtn = $('quizResetBtn');
  const palette = $('quizSymbolPalette');
  const input = $('quizAnswerInput');
  const choices = $('quizChoices');
  if (submitBtn) submitBtn.addEventListener('click', submitAnswer);
  if (hintBtn) hintBtn.addEventListener('click', toggleHint);
  if (nextBtn) nextBtn.addEventListener('click', () => loadNext());
  if (resetBtn) resetBtn.addEventListener('click', resetAll);
  if (palette) {
    palette.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('[data-insert]') : null;
      if (target) insertSymbol(target.getAttribute('data-insert') || '');
    });
  }
  if (input) {
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitAnswer();
      }
    });
  }
  if (choices) {
    choices.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target instanceof Element && event.target.closest('input')) {
        event.preventDefault();
        submitAnswer();
      }
    });
  }
  window.addEventListener('rs:levelchange', (event) => {
    const lvl = event.detail ? event.detail.level : getLevel();
    if (!LEVELS.includes(lvl) || state.filters.level === lvl) return;
    state.filters.level = lvl;
    state.filters.topic = 'all';
    syncControls();
    loadNext(false);
  });
  window.addEventListener('rs:langchange', () => {
    setPaletteLabels();
    renderTeachers();
    const topicSelNow = $('quizTopicFilter');
    state.filters.topic = fillTopicOptions(state.filters.level, state.filters.topic) || 'all';
    if (topicSelNow) topicSelNow.value = state.filters.topic;
    renderStats(engine.getStats());
    if (state.question) repaint(state.question, state.result);
  });
}

function boot() {
  initEquationsDrawer('#equationsBtn');
  state.filters = initialFilters();
  syncControls();
  const pinned = explicitLevel();
  if (pinned && pinned !== getLevel()) setLevel(pinned);
  setPaletteLabels();
  renderTeachers();
  renderStats(engine.getStats());
  wire();
  registerShortcuts('shortcuts.group.quiz', [
    { keys: 'Enter', descriptionKey: 'shortcuts.quiz.submit', handler: submitAnswer },
    { keys: 'n', descriptionKey: 'shortcuts.quiz.next', handler: () => { const btn = $('quizNextBtn'); if (btn && !btn.disabled) btn.click(); } },
    { keys: 'Shift+H', descriptionKey: 'shortcuts.quiz.hint', handler: toggleHint },
    { keys: 'Shift+D', descriptionKey: 'shortcuts.quiz.derivation', handler: toggleDerivation },
  ]);
  loadNext();
}

boot();

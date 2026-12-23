// Quiz UI state: filter defaults from curriculum level, shared state and raw answer reads.
import { getLevel } from './curriculum.js';
import { LEVELS, TOPICS, fillTopicOptions } from './quiz-ui-view.js';

const $ = (id) => document.getElementById(id);

export const state = {
  filters: { level: 'all', topic: 'all', difficulty: 1 },
  question: null,
  result: null,
  answered: false,
};

// ?level= wins, otherwise the stored curriculum level (ks3 by default).
export function initialFilters() {
  const params = new URLSearchParams(location.search);
  const rawLevel = params.get('level');
  if (rawLevel !== null) {
    const level = LEVELS.includes(rawLevel.toLowerCase()) ? rawLevel.toLowerCase() : 'all';
    const rawTopic = (params.get('topic') || '').toLowerCase();
    const topic = level !== 'all' && TOPICS[level].includes(rawTopic) ? rawTopic : 'all';
    return { level, topic, difficulty: 1 };
  }
  const current = getLevel();
  return { level: LEVELS.includes(current) ? current : 'ks3', topic: 'all', difficulty: 1 };
}

export function explicitLevel() {
  const raw = new URLSearchParams(location.search).get('level');
  if (raw === null) return null;
  const level = raw.toLowerCase();
  return LEVELS.includes(level) ? level : null;
}

export function syncControls() {
  const levelSel = $('quizLevelFilter');
  const topicSel = $('quizTopicFilter');
  const diffSel = $('quizDifficultyFilter');
  if (levelSel) levelSel.value = state.filters.level;
  state.filters.topic = fillTopicOptions(state.filters.level, state.filters.topic) || 'all';
  if (topicSel) topicSel.value = state.filters.topic;
  if (diffSel) diffSel.value = String(state.filters.difficulty);
}

export function currentFilters() {
  return { level: state.filters.level, topic: state.filters.topic, difficulty: state.filters.difficulty };
}

export function currentRaw() {
  const q = state.question;
  if (!q) return '';
  if (q.kind === 'concept') {
    const checked = document.querySelector('#quizChoices input[name="quizChoice"]:checked');
    return checked ? checked.value : '';
  }
  const input = $('quizAnswerInput');
  return input ? input.value : '';
}

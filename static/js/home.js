// Home landing: level cards drive the curriculum level; teacher tabs filter curriculum rows.
import { LEVELS, getLevel, setLevel } from './curriculum.js';

const cards = Array.from(document.querySelectorAll('[data-level-card]'));
const tabs = Array.from(document.querySelectorAll('[data-teacher-tab]'));
const rows = Array.from(document.querySelectorAll('#teachers tr[data-level]'));

function validLevel(level) {
  return LEVELS.indexOf(level) === -1 ? LEVELS[0] : level;
}

function syncCards(level) {
  const active = validLevel(level);
  cards.forEach((card) => {
    const on = card.getAttribute('data-level-card') === active;
    card.setAttribute('aria-pressed', on ? 'true' : 'false');
    card.classList.toggle('is-active', on);
  });
}

function selectTeacherTab(level) {
  const active = validLevel(level);
  tabs.forEach((tab) => {
    const on = tab.getAttribute('data-teacher-tab') === active;
    tab.setAttribute('aria-pressed', on ? 'true' : 'false');
    tab.classList.toggle('is-active', on);
  });
  rows.forEach((row) => {
    row.hidden = row.getAttribute('data-level') !== active;
  });
}

cards.forEach((card) => {
  card.addEventListener('click', () => {
    setLevel(card.getAttribute('data-level-card'));
  });
});

tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    selectTeacherTab(tab.getAttribute('data-teacher-tab'));
  });
});

window.addEventListener('rs:levelchange', (event) => {
  const level = event && event.detail && event.detail.level ? event.detail.level : getLevel();
  syncCards(level);
  if (tabs.length) selectTeacherTab(level);
});

syncCards(getLevel());
if (tabs.length) selectTeacherTab(getLevel());

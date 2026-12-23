// Missions view helpers: mission cards, criteria table rows, state tags, value formatting and the debrief panel.
import { t, applyI18n, formatNumber } from './i18n.js';

const LEVEL_KEYS = Object.freeze({
  ks3: 'level.ks3',
  'gcse-foundation': 'level.gcseFoundation',
  'gcse-higher': 'level.gcseHigher',
  'a-level': 'level.aLevel',
  university: 'level.university',
});

export function renderMissionCards(container, missions, activeId) {
  if (!container) return;
  container.replaceChildren();
  container.dataset.active = activeId || '';
  for (const mission of missions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ms-card';
    btn.setAttribute('data-mission-card', mission.id);
    btn.setAttribute('aria-pressed', mission.id === activeId ? 'true' : 'false');
    if (mission.id === activeId) btn.classList.add('is-active');
    const badge = document.createElement('span');
    badge.className = 'tag ms-level-badge';
    badge.setAttribute('data-level', mission.level || 'ks3');
    badge.textContent = t(LEVEL_KEYS[mission.level] || 'level.ks3');
    const name = document.createElement('span');
    name.className = 'ms-card-name';
    name.textContent = t(mission.nameKey);
    btn.append(badge, name);
    container.appendChild(btn);
  }
}

export function actualText(row) {
  const v = row.value;
  if (v === null || v === undefined || !Number.isFinite(v)) return t('missions.state.pending');
  if (row.kind === 'bool') return v ? t('missions.yes') : t('missions.no');
  return `${v.toFixed(row.digits)} ${row.unit}`.trim();
}

export function tagClass(state) {
  if (state === 'met') return 'tag tag-success';
  if (state === 'notmet') return 'tag tag-danger';
  return 'tag';
}

export function criterionRow(def) {
  const tr = document.createElement('tr');
  tr.dataset.criterion = def.id;
  tr.dataset.state = 'pending';
  const th = document.createElement('th');
  th.scope = 'row';
  const req = document.createElement('td');
  req.dataset.required = '';
  const act = document.createElement('td');
  act.className = 'tnum mono';
  act.dataset.actual = '';
  const st = document.createElement('td');
  const tag = document.createElement('span');
  tag.className = 'tag';
  tag.dataset.stateTag = '';
  st.appendChild(tag);
  tr.append(th, req, act, st);
  return tr;
}

export function buildCriteriaRows(bodies, mission) {
  for (const body of bodies) {
    if (!body) continue;
    body.replaceChildren();
    for (const def of mission.criteria) body.appendChild(criterionRow(def));
  }
  const pending = mission.criteria.map((c) => Object.assign({}, c, { value: null, state: 'pending' }));
  renderCriteriaRows(bodies, pending);
}

export function renderCriteriaRows(bodies, rows) {
  for (const body of bodies) {
    if (!body) continue;
    for (const row of rows) {
      const tr = body.querySelector(`tr[data-criterion="${row.id}"]`);
      if (!tr) continue;
      tr.dataset.state = row.state;
      const th = tr.querySelector('th');
      if (th) th.textContent = t(`missions.criterion.${row.id}`);
      const req = tr.querySelector('td[data-required]');
      if (req) req.textContent = t(`missions.required.${row.id}`);
      const act = tr.querySelector('td[data-actual]');
      if (act) {
        act.dataset.actual = Number.isFinite(row.value) ? String(row.value) : '';
        act.textContent = actualText(row);
      }
      const tag = tr.querySelector('[data-state-tag]');
      if (tag) {
        tag.className = tagClass(row.state);
        tag.textContent = t(`missions.state.${row.state}`);
      }
    }
  }
}

export function showDebrief(box, rows, result) {
  if (!box) return;
  const word = box.querySelector('#msGradeWord');
  const grade = box.querySelector('#msGrade');
  const score = box.querySelector('#msScore');
  const time = box.querySelector('#msTime');
  const body = box.querySelector('#msMetricsBody');
  const failed = box.querySelector('#msFailed');
  box.hidden = false;
  if (word) {
    word.textContent = result.pass ? t('missions.pass') : t('missions.fail');
    word.className = `ms-result-word ${result.pass ? 'ms-word-pass' : 'ms-word-fail'}`;
  }
  if (grade) grade.textContent = result.grade === 'fail' ? t('missions.fail') : result.grade;
  if (score) score.textContent = formatNumber(result.score, 1);
  if (time) time.textContent = `${formatNumber(result.t_end_s, 1)} s`;
  if (body) {
    body.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = t(`missions.criterion.${row.id}`);
      const req = document.createElement('td');
      req.textContent = t(`missions.required.${row.id}`);
      const act = document.createElement('td');
      act.className = 'tnum mono';
      act.textContent = actualText(row);
      const st = document.createElement('td');
      const tag = document.createElement('span');
      tag.className = tagClass(row.state);
      tag.textContent = t(`missions.state.${row.state}`);
      st.appendChild(tag);
      tr.append(th, req, act, st);
      body.appendChild(tr);
    }
  }
  if (failed) {
    const keys = result.failed_criteria || [];
    failed.textContent = keys.length ? keys.map((k) => t(k)).join('; ') : t('missions.none');
  }
  applyI18n(box);
}

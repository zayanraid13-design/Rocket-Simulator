// Dyscalculia-friendly HTML table fallback for the telemetry charts.
import { t, formatNumber } from './i18n.js';
import { CHART_SERIES } from './telemetry-series.js';

const MAX_ROWS = 12;
const COLUMNS = [
  { key: 't', labelKey: 'charts.time', digits: 1 },
  ...CHART_SERIES.map((series) => ({ key: series.key, labelKey: series.labelKey, digits: series.digits })),
];

function cellText(value, digits) {
  return Number.isFinite(value) ? formatNumber(value, digits) : '-';
}

export function createChartTable(host) {
  const table = document.createElement('table');
  table.className = 'data-table dys-table rs-chart-data';
  const caption = document.createElement('caption');
  table.appendChild(caption);
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  const headers = [];
  for (const column of COLUMNS) {
    const th = document.createElement('th');
    th.setAttribute('scope', 'col');
    headRow.appendChild(th);
    headers.push(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  host.replaceChildren(table);

  function relabel() {
    caption.textContent = t('charts.table');
    for (let i = 0; i < COLUMNS.length; i += 1) headers[i].textContent = t(COLUMNS[i].labelKey);
  }

  function update(rows) {
    tbody.replaceChildren();
    const start = Math.max(0, rows.length - MAX_ROWS);
    for (let i = start; i < rows.length; i += 1) {
      const row = rows[i];
      const tr = document.createElement('tr');
      for (const column of COLUMNS) {
        const td = document.createElement('td');
        td.className = 'tnum mono';
        td.textContent = cellText(row[column.key], column.digits);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
  }

  function clear() {
    tbody.replaceChildren();
  }

  function destroy() {
    host.replaceChildren();
  }

  relabel();
  return { relabel, update, clear, destroy };
}

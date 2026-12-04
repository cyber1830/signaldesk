const selectElement = (selector) => document.querySelector(selector);

const state = {
  data: [],
  filtered: [],
  chartMetric: 'requests',
};

function formatNumber(value) {
  return Math.round(value).toLocaleString();
}

function formatMoney(value) {
  return `$${Math.round(value).toLocaleString()}`;
}

function formatPercent(value) {
  const safeValue = Number.isFinite(value) ? value : 0;
  return `${(safeValue * 100).toFixed(2)}%`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function aggregate(rows) {
  const grouped = new Map();

  rows.forEach((row) => {
    const aggregateRow = grouped.get(row.service) || {
      service: row.service,
      region: row.region,
      requests: 0,
      errors: 0,
      cost: 0,
      p95Values: [],
      dates: new Set(),
    };

    aggregateRow.requests += row.requests;
    aggregateRow.errors += row.errors;

    if (row.cost_usd != null) {
      aggregateRow.cost += row.cost_usd;
    }

    if (row.p95_ms != null) {
      aggregateRow.p95Values.push(row.p95_ms);
    }

    aggregateRow.dates.add(row.date);
    grouped.set(row.service, aggregateRow);
  });

  return [...grouped.values()]
    .map((row) => ({
      ...row,
      days: row.dates.size,
      errorRate: row.requests === 0 ? 0 : row.errors / row.requests,
      latency:
        row.p95Values.length === 0
          ? null
          : row.p95Values.reduce((total, value) => total + value, 0) /
            row.p95Values.length,
    }))
    .sort((left, right) => right.errorRate - left.errorRate);
}

function renderMetrics(rows) {
  if (rows.length === 0) {
    selectElement('#metrics').innerHTML = `
      <article class="metric">
        <div class="metric-heading"><span>Total requests</span></div>
        <strong>—</strong>
        <div class="metric-foot">No matching records</div>
      </article>
      <article class="metric">
        <div class="metric-heading"><span>Error rate</span></div>
        <strong>—</strong>
        <div class="metric-foot">No matching records</div>
      </article>
      <article class="metric">
        <div class="metric-heading"><span>Known cost</span></div>
        <strong>—</strong>
        <div class="metric-foot">No matching records</div>
      </article>
    `;
    return;
  }

  const totals = rows.reduce(
    (total, row) => ({
      requests: total.requests + row.requests,
      errors: total.errors + row.errors,
      cost: total.cost + row.cost,
    }),
    { requests: 0, errors: 0, cost: 0 },
  );
  const errorRate = totals.requests === 0 ? 0 : totals.errors / totals.requests;

  selectElement('#metrics').innerHTML = `
    <article class="metric">
      <div class="metric-heading">
        <span>Total requests</span>
        <span class="metric-icon icon-blue">↗</span>
      </div>
      <strong>${formatNumber(totals.requests)}</strong>
      <div class="metric-foot">
        <span class="change-pill neutral">${rows.length} services</span>
        <span>in selected view</span>
      </div>
    </article>
    <article class="metric">
      <div class="metric-heading">
        <span>Error rate</span>
        <span class="metric-icon ${errorRate > 0.01 ? 'icon-red' : 'icon-green'}">
          ${errorRate > 0.01 ? '!' : '✓'}
        </span>
      </div>
      <strong>${formatPercent(errorRate)}</strong>
      <div class="metric-foot">
        <span class="change-pill ${errorRate > 0.01 ? 'danger' : 'healthy'}">
          ${totals.errors.toLocaleString()} failures
        </span>
        <span>${errorRate > 0.01 ? 'above 1% watch level' : 'within watch level'}</span>
      </div>
    </article>
    <article class="metric">
      <div class="metric-heading">
        <span>Known cost</span>
      </div>
      <strong>${formatMoney(totals.cost)}</strong>
      <div class="metric-foot">
        <span class="change-pill neutral">${formatMoney(totals.cost / Math.max(rows.length, 1))}</span>
        <span>average per service</span>
      </div>
    </article>
  `;
}

function getSignal(row) {
  if (row.errorRate > 0.01) {
    return { label: 'High errors', isWarning: true };
  }

  if (row.latency > 500) {
    return { label: 'Slow p95', isWarning: true };
  }

  return { label: 'Within watch', isWarning: false };
}

function renderRows(rows) {
  if (rows.length === 0) {
    selectElement('#rows').innerHTML =
      '<tr><td class="empty-table" colspan="6">No service records match the selected filters.</td></tr>';
    return;
  }

  selectElement('#rows').innerHTML = rows
    .map((row) => {
      const signal = getSignal(row);
      const initials = row.service
        .split('-')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

      return `
        <tr>
          <td>
            <div class="service-cell">
              <span class="service-avatar">${escapeHtml(initials)}</span>
              <div>
                <strong>${escapeHtml(row.service)}</strong>
                <span class="meta">${escapeHtml(row.region || 'Region unavailable')} · ${row.days} ${row.days === 1 ? 'day' : 'days'}</span>
              </div>
            </div>
          </td>
          <td><strong>${row.requests.toLocaleString()}</strong></td>
          <td>
            <div class="rate-cell">
              <span>${formatPercent(row.errorRate)}</span>
              <span class="mini-bar"><i style="width:${Math.min(row.errorRate * 2500, 100)}%"></i></span>
            </div>
          </td>
          <td>${row.latency == null ? '<span class="muted">Unavailable</span>' : `<strong>${Math.round(row.latency)} ms</strong>`}</td>
          <td><strong>${formatMoney(row.cost)}</strong></td>
          <td>
            <span class="signal ${signal.isWarning ? 'warn' : 'healthy'}">
              <i></i>${signal.label}
            </span>
          </td>
        </tr>
      `;
    })
    .join('');
}

function calculateWorsening(rows) {
  const byDate = new Map();

  rows.forEach((row) => {
    if (!byDate.has(row.date)) {
      byDate.set(row.date, { requests: 0, errors: 0 });
    }
    const day = byDate.get(row.date);
    day.requests += row.requests;
    day.errors += row.errors;
  });

  const days = [...byDate.entries()].sort(([left], [right]) => left.localeCompare(right));
  if (days.length < 4) {
    return null;
  }

  const midpoint = Math.floor(days.length / 2);
  const averageRate = (slice) =>
    slice.reduce((total, [, day]) => total + day.errors / Math.max(day.requests, 1), 0) /
    slice.length;
  const earlier = averageRate(days.slice(0, midpoint));
  const later = averageRate(days.slice(midpoint));

  return {
    earlier,
    later,
    change: later - earlier,
  };
}

function renderNotice(rows) {
  const notice = selectElement('#notice');
  const highestErrorRow = rows[0];
  const worsening = calculateWorsening(state.filtered);

  if (state.filtered.length === 0) {
    notice.className = 'insight no-data';
    notice.innerHTML = `
      <div class="insight-icon">!</div>
      <div>
        <span class="insight-label">No data</span>
        <strong>No records match these filters.</strong>
        <p>Change the date range, service, or region and try again.</p>
      </div>
    `;
    return;
  }

  notice.className = 'insight';

  if (worsening && worsening.change > 0.001) {
    notice.innerHTML = `
      <div class="insight-icon">↗</div>
      <div>
        <span class="insight-label">Alert</span>
        <strong>Service reliability is trending worse.</strong>
        <p>Average error rate moved from ${formatPercent(worsening.earlier)} to ${formatPercent(worsening.later)} across this view.</p>
      </div>
    `;
    return;
  }

  if (highestErrorRow && highestErrorRow.errorRate > 0.01) {
    notice.innerHTML = `
      <div class="insight-icon">!</div>
      <div>
        <span class="insight-label">Morning priority</span>
        <strong>Start with ${escapeHtml(highestErrorRow.service)}.</strong>
        <p>It has the highest error rate at ${formatPercent(highestErrorRow.errorRate)}.</p>
      </div>
    `;
    return;
  }

  notice.innerHTML = `
    <div class="insight-icon stable">✓</div>
    <div>
      <span class="insight-label">Status</span>
      <strong>No immediate outlier.</strong>
      <p>Keep an eye on the highest-error service.</p>
    </div>
  `;
}

function renderWatchlist(rows) {
  if (rows.length === 0) {
    selectElement('#watchlist').innerHTML =
      '<div class="empty-watchlist"><strong>No records for this selection</strong><p>Change the dates or filters to see services.</p></div>';
    return;
  }

  const attention = rows
    .filter((row) => row.errorRate > 0.01 || row.latency > 500)
    .slice(0, 4);

  if (attention.length === 0) {
    selectElement('#watchlist').innerHTML =
      '<div class="empty-watchlist"><span>✓</span><strong>Everything looks stable</strong><p>No service is above the current watch thresholds.</p></div>';
    return;
  }

  selectElement('#watchlist').innerHTML = attention
    .map((row) => {
      const primaryIssue =
        row.errorRate > 0.01
          ? `${formatPercent(row.errorRate)} errors`
          : `${Math.round(row.latency)} ms p95`;

      return `
        <button type="button" class="watch-item" data-service="${escapeHtml(row.service)}">
          <span class="watch-dot"></span>
          <span class="watch-copy">
            <strong>${escapeHtml(row.service)}</strong>
            <small>${primaryIssue}</small>
          </span>
          <span class="watch-arrow">›</span>
        </button>
      `;
    })
    .join('');

  document.querySelectorAll('.watch-item').forEach((button) => {
    button.addEventListener('click', () => {
      selectElement('#service').value = button.dataset.service;
      filterRows();
      selectElement('.table-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function aggregateDaily(rows) {
  const grouped = new Map();

  rows.forEach((row) => {
    const day = grouped.get(row.date) || { date: row.date, requests: 0, errors: 0, cost: 0 };
    day.requests += row.requests;
    day.errors += row.errors;
    if (row.cost_usd != null) {
      day.cost += row.cost_usd;
    }
    grouped.set(row.date, day);
  });

  return [...grouped.values()].sort((left, right) => left.date.localeCompare(right.date));
}

function renderChart(rows) {
  const daily = aggregateDaily(rows);
  const metric = state.chartMetric;
  const titles = {
    requests: 'Traffic over time',
    errors: 'Errors over time',
    cost: 'Cost over time',
  };
  const values = daily.map((day) => day[metric]);
  const chart = selectElement('#chart');

  selectElement('#chart-title').textContent = titles[metric];

  if (daily.length === 0) {
    chart.innerHTML = '<div class="empty-chart">No data in this range</div>';
    return;
  }

  const width = 760;
  const height = 220;
  const padding = { top: 18, right: 12, bottom: 34, left: 52 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maximum = Math.max(...values, 1);
  const step = daily.length > 1 ? plotWidth / (daily.length - 1) : 0;
  const points = values.map((value, index) => ({
    x: padding.left + index * step,
    y: padding.top + plotHeight - (value / maximum) * plotHeight,
  }));

  const line = points.map((point, index) =>
    `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`,
  ).join(' ');
  const area = `${line} L ${points.at(-1).x} ${padding.top + plotHeight} L ${points[0].x} ${padding.top + plotHeight} Z`;
  const gridValues = [0, 0.25, 0.5, 0.75, 1];
  const labelIndexes = [...new Set([
    0,
    Math.floor((daily.length - 1) / 2),
    daily.length - 1,
  ])];

  chart.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${titles[metric]}">
      ${gridValues.map((ratio) => {
        const y = padding.top + plotHeight - ratio * plotHeight;
        const value = maximum * ratio;
        const label = metric === 'cost'
          ? `$${Math.round(value).toLocaleString()}`
          : formatNumber(value);
        return `
          <line class="grid-line" x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}" />
          <text class="axis-label" x="${padding.left - 10}" y="${y + 4}" text-anchor="end">${label}</text>
        `;
      }).join('')}
      <path class="chart-area" d="${area}" />
      <path class="chart-line" d="${line}" />
      ${points.map((point, index) => `
        <circle class="chart-point" cx="${point.x}" cy="${point.y}" r="${index === points.length - 1 ? 5 : 3}">
          <title>${escapeHtml(daily[index].date)}: ${metric === 'cost' ? formatMoney(daily[index][metric]) : formatNumber(daily[index][metric])}</title>
        </circle>
      `).join('')}
      ${labelIndexes.map((index) => `
        <text class="axis-label" x="${points[index].x}" y="${height - 8}" text-anchor="${index === 0 ? 'start' : index === daily.length - 1 ? 'end' : 'middle'}">
          ${escapeHtml(daily[index].date.slice(5))}
        </text>
      `).join('')}
    </svg>
  `;
}

function render() {
  const rows = aggregate(state.filtered);

  renderMetrics(rows);
  renderRows(rows);
  renderNotice(rows);
  renderWatchlist(rows);
  renderChart(state.filtered);
  selectElement('#row-count').textContent = `${rows.length} service(s)`;
}

function filterRows() {
  const selectedService = selectElement('#service').value;
  const selectedRegion = selectElement('#region').value;
  const dateFrom = selectElement('#date-from').value;
  const dateTo = selectElement('#date-to').value;

  state.filtered = state.data.filter((row) => {
    const matchesService =
      selectedService === 'all' || row.service === selectedService;
    const matchesRegion =
      selectedRegion === 'all' || row.region === selectedRegion;
    const matchesFrom = !dateFrom || row.date >= dateFrom;
    const matchesTo = !dateTo || row.date <= dateTo;

    return matchesService && matchesRegion && matchesFrom && matchesTo;
  });

  render();
}

async function initialize() {
  const response = await fetch('/api/usage');

  if (!response.ok) {
    throw new Error(`Usage request failed with status ${response.status}`);
  }

  state.data = await response.json();

  const services = [...new Set(state.data.map((row) => row.service))].sort();
  services.forEach((service) => {
    selectElement('#service').insertAdjacentHTML(
      'beforeend',
      `<option value="${escapeHtml(service)}">${escapeHtml(service)}</option>`,
    );
  });

  const regions = [...new Set(state.data.map((row) => row.region).filter(Boolean))].sort();
  regions.forEach((region) => {
    selectElement('#region').insertAdjacentHTML(
      'beforeend',
      `<option value="${escapeHtml(region)}">${escapeHtml(region)}</option>`,
    );
  });

  const dates = state.data.map((row) => row.date).sort();
  selectElement('#date-from').value = dates[0];
  selectElement('#date-to').value = dates.at(-1);

  state.filtered = state.data;
  render();
  filterRows();
}

selectElement('#service').addEventListener('change', filterRows);
selectElement('#region').addEventListener('change', filterRows);
selectElement('#date-from').addEventListener('change', filterRows);
selectElement('#date-to').addEventListener('change', filterRows);
selectElement('#reset').addEventListener('click', () => {
  selectElement('#service').value = 'all';
  selectElement('#region').value = 'all';
  selectElement('#date-from').value = state.data.map((row) => row.date).sort()[0];
  selectElement('#date-to').value = state.data.map((row) => row.date).sort().at(-1);
  filterRows();
});

const navigationLinks = [...document.querySelectorAll('.nav-link')];

function setActiveNavigation(hash) {
  const activeHash = hash === '#services' ? '#services' : '#overview';

  navigationLinks.forEach((link) => {
    const isActive = link.getAttribute('href') === activeHash;
    link.classList.toggle('active', isActive);

    if (isActive) {
      link.setAttribute('aria-current', 'location');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

navigationLinks.forEach((link) => {
  link.addEventListener('click', () => setActiveNavigation(link.hash));
});

window.addEventListener('hashchange', () => {
  setActiveNavigation(window.location.hash);
});
setActiveNavigation(window.location.hash);

function updateNavigationOnScroll() {
  const servicesTop = selectElement('#services').getBoundingClientRect().top;
  setActiveNavigation(servicesTop <= 220 ? '#services' : '#overview');
}

window.addEventListener('scroll', updateNavigationOnScroll, { passive: true });

document.querySelectorAll('.chart-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.chart-tab').forEach((item) => {
      item.classList.remove('active');
      item.setAttribute('aria-selected', 'false');
    });

    tab.classList.add('active');
    tab.setAttribute('aria-selected', 'true');
    state.chartMetric = tab.dataset.chart;
    renderChart(state.filtered);
  });
});

initialize().catch(() => {
  selectElement('#notice').innerHTML =
    '<div class="insight-icon">!</div><div><strong>Could not load usage data.</strong></div>';
});

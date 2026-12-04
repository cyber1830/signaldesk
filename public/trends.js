function summarize(rows) {
  const requests = rows.reduce((total, row) => total + row.requests, 0);
  const errors = rows.reduce((total, row) => total + row.errors, 0);
  const latencyRows = rows.filter((row) => row.p95_ms != null && row.requests > 0);
  const latencyRequests = latencyRows.reduce((total, row) => total + row.requests, 0);

  return {
    errorRate: requests === 0 ? 0 : errors / requests,
    latency: latencyRequests === 0
      ? null
      : latencyRows.reduce(
          (total, row) => total + row.p95_ms * row.requests,
          0,
        ) / latencyRequests,
    days: new Set(rows.map((row) => row.date)).size,
  };
}

function relativeIncrease(before, after) {
  if (before == null || after == null) {
    return 0;
  }

  if (before === 0) {
    return after > 0 ? Infinity : 0;
  }

  return (after - before) / before;
}

export function getServiceTrends(rows, recentDays = 5) {
  const grouped = new Map();

  rows.forEach((row) => {
    if (!grouped.has(row.service)) {
      grouped.set(row.service, []);
    }

    grouped.get(row.service).push(row);
  });

  return [...grouped.entries()]
    .flatMap(([service, serviceRows]) => {
      const dates = [...new Set(serviceRows.map((row) => row.date))]
        .sort((left, right) => left.localeCompare(right));

      if (dates.length <= recentDays) {
        return [];
      }

      const recentDates = new Set(dates.slice(-recentDays));
      const recentRows = serviceRows.filter((row) => recentDates.has(row.date));
      const baselineRows = serviceRows.filter((row) => !recentDates.has(row.date));
      const baseline = summarize(baselineRows);
      const recent = summarize(recentRows);
      const errorRateChange = relativeIncrease(baseline.errorRate, recent.errorRate);
      const latencyChange = relativeIncrease(baseline.latency, recent.latency);
      const score = Math.max(errorRateChange, latencyChange);

      return score > 0
        ? [{
            service,
            baseline,
            recent,
            score,
          }]
        : [];
    })
    .sort((left, right) => right.score - left.score);
}

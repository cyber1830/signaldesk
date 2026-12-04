import test from 'node:test';
import assert from 'node:assert/strict';

import { loadUsage } from './server.ts';

test('normalizes rough edges', () => {
  const rows = loadUsage('./data/service-usage.json');

  assert.equal(rows.length, 240);
  assert.equal(
    rows.find(
      (row) =>
        row.service === 'media-resize' &&
        row.date === '2026-10-05',
    )?.p95_ms,
    null,
  );
  assert.equal(
    rows.find(
      (row) =>
        row.service === 'search' &&
        row.date === '2026-10-09',
    )?.cost_usd,
    null,
  );
});

test('keeps observed coverage', () => {
  const rows = loadUsage('./data/service-usage.json');

  assert.equal(new Set(rows.map((row) => row.service)).size, 8);
  assert.equal(new Set(rows.map((row) => row.date)).size, 30);
  assert.equal(
    rows.filter(
      (row) => row.service === 'payments-api' && row.date === '2026-10-19',
    ).length,
    2,
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';

import usageHandler from './api/usage.ts';
import { getServiceTrends } from './public/trends.js';
import { loadUsage, server } from './server.ts';

function createResponseMock() {
  const headers = new Map<string, string>();
  let statusCode = 0;
  let body: unknown;

  return {
    headers,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
    response: {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
      status(code: number) {
        statusCode = code;
        return {
          json(value: unknown) {
            body = value;
          },
        };
      },
    },
  };
}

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
        row.service === 'auth-api' &&
        row.date === '2026-10-15',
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

test('serves normalized usage through the Vercel API handler', () => {
  const mock = createResponseMock();

  usageHandler({ method: 'GET' }, mock.response);

  assert.equal(mock.statusCode, 200);
  assert.equal(mock.headers.get('Cache-Control'), 'no-store');
  assert.ok(Array.isArray(mock.body));
  assert.equal(mock.body.length, 240);
});

test('rejects unsupported methods in the Vercel API handler', () => {
  const mock = createResponseMock();

  usageHandler({ method: 'POST' }, mock.response);

  assert.equal(mock.statusCode, 405);
  assert.equal(mock.headers.get('Allow'), 'GET');
});

test('keeps observed coverage', () => {
  const rows = loadUsage('./data/service-usage.json');

  assert.equal(new Set(rows.map((row) => row.service)).size, 8);
  assert.equal(new Set(rows.map((row) => row.date)).size, 30);
  assert.equal(
    rows.filter(
      (row) => row.service === 'payments-api' && row.date === '2026-10-19',
    ).length,
    1,
  );
  assert.equal(
    rows.find(
      (row) => row.service === 'web-gateway' && row.date === '2026-10-19',
    )?.requests,
    588035,
  );
  assert.equal(
    rows
      .filter((row) => row.service === 'payments-api')
      .reduce((total, row) => total + row.requests, 0),
    2450938,
  );
  assert.deepEqual(
    [...new Set(rows.map((row) => row.service))].map((service) =>
      new Set(rows.filter((row) => row.service === service).map((row) => row.date)).size,
    ),
    Array(8).fill(30),
  );
});

test('ranks service trends by recent relative deterioration', () => {
  const rows = loadUsage('./data/service-usage.json');
  const trends = getServiceTrends(rows);
  const topTrend = trends[0];

  assert.equal(topTrend.service, 'search');
  assert.equal(topTrend.baseline.days, 25);
  assert.equal(topTrend.recent.days, 5);
  assert.ok(Math.abs(topTrend.baseline.errorRate - 0.00736) < 0.0001);
  assert.ok(Math.abs(topTrend.recent.errorRate - 0.02946) < 0.0001);
  const baselineLatency = topTrend.baseline.latency;
  const recentLatency = topTrend.recent.latency;
  assert.ok(typeof baselineLatency === 'number');
  assert.ok(typeof recentLatency === 'number');
  assert.ok(Math.abs(baselineLatency - 297.4) < 0.2);
  assert.ok(Math.abs(recentLatency - 1190.9) < 0.2);
  assert.equal(
    trends.slice(0, 4).some((trend) => trend.service === 'reports'),
    false,
  );
});

test('returns 404 for unknown paths without exposing file paths', async (t) => {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  const response = await fetch(`http://127.0.0.1:${address.port}/nope.js`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Not found' });
});

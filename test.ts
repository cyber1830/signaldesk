import test from 'node:test';
import assert from 'node:assert/strict';

import usageHandler from './api/usage.ts';
import { loadUsage } from './server.ts';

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
    2,
  );
});

import fs from 'node:fs';
import path from 'node:path';

type RawUsage = {
  date?: unknown;
  service?: unknown;
  region?: unknown;
  requests?: unknown;
  errors?: unknown;
  p95_ms?: unknown;
  cost_usd?: unknown;
};

export type Usage = {
  date: string;
  service: string;
  region?: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number | null;
};

const ROOT = import.meta.dirname;
const DATA_FILE =
  process.env.DATA_FILE || path.join(ROOT, 'data', 'service-usage.json');

function normalizeNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : 0;
}

function normalizeNullableNumber(value: unknown): number | null {
  if (value == null || value === '') {
    return null;
  }

  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : null;
}

export function loadUsage(file: string = DATA_FILE): Usage[] {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as RawUsage[];

  if (!Array.isArray(raw)) {
    throw new Error('Usage data must be an array');
  }

  const rows = raw
    .filter(
      (row): row is RawUsage & { date: string; service: string } =>
        typeof row?.date === 'string' && typeof row?.service === 'string',
    )
    .map((row) => {
      const cost = normalizeNullableNumber(row.cost_usd);

      return {
        date: row.date,
        service: row.service.trim().toLowerCase(),
        region: typeof row.region === 'string' ? row.region : undefined,
        requests: normalizeNumber(row.requests),
        errors: normalizeNumber(row.errors),
        p95_ms: normalizeNullableNumber(row.p95_ms),
        cost_usd: cost != null && cost >= 0 ? cost : null,
      };
    });

  const uniqueRows = new Map<string, Usage>();

  rows.forEach((row) => {
    uniqueRows.set(JSON.stringify(row), row);
  });

  return [...uniqueRows.values()];
}

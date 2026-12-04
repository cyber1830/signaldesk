import http from 'node:http';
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

const PORT = Number(process.env.PORT || 3000);
const ROOT = import.meta.dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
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

function send(
  response: http.ServerResponse,
  status: number,
  body: unknown,
  contentType = 'application/json',
) {
  response.writeHead(status, {
    'Content-Type': `${contentType}; charset=utf-8`,
    'Cache-Control': 'no-store',
  });

  if (contentType === 'application/json') {
    response.end(JSON.stringify(body));
    return;
  }

  response.end(body as string | Buffer);
}

function resolvePublicFile(requestUrl: string | undefined): string | null {
  const fileName = requestUrl === '/' ? 'index.html' : (requestUrl || '').replace(/^\//, '');
  const fullPath = path.resolve(PUBLIC_DIR, path.normalize(fileName));
  const publicPrefix = `${path.resolve(PUBLIC_DIR)}${path.sep}`;

  return fullPath.startsWith(publicPrefix) ? fullPath : null;
}

function getContentType(filePath: string): string {
  const contentTypes: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
  };

  return contentTypes[path.extname(filePath)] || 'application/octet-stream';
}

export const server = http.createServer((request, response) => {
  try {
    if (request.url === '/api/usage') {
      send(response, 200, loadUsage());
      return;
    }

    const filePath = resolvePublicFile(request.url);

    if (!filePath) {
      send(response, 404, { error: 'Not found' });
      return;
    }

    send(
      response,
      200,
      fs.readFileSync(filePath),
      getContentType(filePath),
    );
  } catch (error) {
    send(response, 500, { error: (error as Error).message });
  }
});

if (import.meta.main) {
  server.listen(PORT, () => {
    console.log(`Dashboard running at http://localhost:${PORT}`);
  });
}

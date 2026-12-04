import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { loadUsage } from './usage.ts';

export { loadUsage };
export type { Usage } from './usage.ts';

const PORT = Number(process.env.PORT || 3000);
const ROOT = import.meta.dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');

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
  const pathname = new URL(requestUrl || '/', 'http://localhost').pathname;
  const fileName = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  const fullPath = path.resolve(PUBLIC_DIR, path.normalize(fileName));
  const publicPrefix = `${path.resolve(PUBLIC_DIR)}${path.sep}`;

  return fullPath.startsWith(publicPrefix) ? fullPath : null;
}

function getContentType(filePath: string): string {
  const contentTypes: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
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

    try {
      send(response, 200, fs.readFileSync(filePath), getContentType(filePath));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'EISDIR') {
        send(response, 404, { error: 'Not found' });
        return;
      }

      throw error;
    }
  } catch (error) {
    console.error('Request failed:', error);
    send(response, 500, { error: 'Internal server error' });
  }
});

if (import.meta.main) {
  server.listen(PORT, () => {
    console.log(`Dashboard running at http://localhost:${PORT}`);
  });
}

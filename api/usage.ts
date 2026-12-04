import path from 'node:path';
import { loadUsage } from '../usage.ts';

export default function handler(
  request: { method?: string },
  response: {
    setHeader(name: string, value: string): void;
    status(code: number): {
      json(body: unknown): void;
    };
  },
) {
  response.setHeader('Cache-Control', 'no-store');

  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    response.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const dataFile = path.join(process.cwd(), 'data', 'service-usage.json');
    response.status(200).json(loadUsage(dataFile));
  } catch (error) {
    response.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to load usage data',
    });
  }
}

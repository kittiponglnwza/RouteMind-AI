import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildApp } from '../apps/api/src/app.js';

let appPromise: ReturnType<typeof buildApp> | null = null;

function restoreRewrittenApiUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return '/api';
  const parsed = new URL(rawUrl, 'http://localhost');
  const forwardedPath = parsed.searchParams.get('__path');
  if (forwardedPath !== null) {
    parsed.searchParams.delete('__path');
    const qs = parsed.searchParams.toString();
    const cleanPath = forwardedPath.replace(/^\/+/, '');
    const basePath =
      parsed.pathname === '/api/index' || parsed.pathname === '/api'
        ? `/api/${cleanPath}`
        : parsed.pathname;
    return `${basePath}${qs ? `?${qs}` : ''}`;
  }
  return rawUrl;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  req.url = restoreRewrittenApiUrl(req.url);
  if (!appPromise) {
    appPromise = buildApp().then(async (app) => {
      await app.ready();
      return app;
    });
  }
  const app = await appPromise;
  app.server.emit('request', req, res);
}

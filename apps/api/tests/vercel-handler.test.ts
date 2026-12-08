import http from 'node:http';
import { describe, expect, it } from 'vitest';
import handler from '../../../api/index.js';

describe('Vercel Serverless API Catch-All Handler (api/index.ts)', () => {
  it('serves single-segment, multi-segment, and rewritten __path API routes cleanly', async () => {
    process.env.ROUTEMIND_DB_PATH = ':memory:';
    const server = http.createServer((req, res) => {
      void handler(req, res);
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
      const base = `http://127.0.0.1:${addr.port}`;

      const dashRes = await fetch(`${base}/api/dashboard`);
      expect(dashRes.status).toBe(200);
      const dashJson = (await dashRes.json()) as { summary: { totalJobs: number } };
      expect(dashJson.summary.totalJobs).toBe(0);

      // Multi-segment direct path
      const authRes = await fetch(`${base}/api/auth/google/status`);
      expect(authRes.status).toBe(200);
      const authJson = (await authRes.json()) as { signedIn: boolean; oauthConfigured: boolean };
      expect(authJson.signedIn).toBe(false);
      expect(typeof authJson.oauthConfigured).toBe('boolean');

      // Simulated Vercel rewrite: /api/(.*) -> /api/index?__path=$1
      const rewrittenRes = await fetch(`${base}/api/index?__path=auth/status`);
      expect(rewrittenRes.status).toBe(200);
      const rewrittenJson = (await rewrittenRes.json()) as { signedIn: boolean; redirectUri: string };
      expect(rewrittenJson.signedIn).toBe(false);
      expect(rewrittenJson.redirectUri).toContain('/api/auth/google/callback');

      // Simulated Vercel rewrite preserving original query parameters
      const calRes = await fetch(`${base}/api/index?__path=calendar/events`);
      expect(calRes.status).toBe(200);
      const calJson = (await calRes.json()) as { events: unknown[] };
      expect(Array.isArray(calJson.events)).toBe(true);
    } finally {
      delete process.env.ROUTEMIND_DB_PATH;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

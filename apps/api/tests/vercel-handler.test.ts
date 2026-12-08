import http from 'node:http';
import { describe, expect, it } from 'vitest';
import handler from '../../../api/[...route].js';

describe('Vercel Serverless API Catch-All Handler (api/[...route].ts)', () => {
  it('serves GET /api/dashboard and GET /api/jobs/:id/routes via standard Node IncomingMessage/ServerResponse', async () => {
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
      expect(dashJson.summary.totalJobs).toBeGreaterThanOrEqual(16);

      const routeRes = await fetch(`${base}/api/jobs/job-02/routes`);
      expect(routeRes.status).toBe(200);
      const routeJson = (await routeRes.json()) as { routePlan: { options: unknown[] } };
      expect(routeJson.routePlan.options.length).toBe(5);
    } finally {
      delete process.env.ROUTEMIND_DB_PATH;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

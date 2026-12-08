import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

describe('RouteMind Fastify API, NL Search & Live-Feed-Only Behavior', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    delete process.env.AUTHORIZED_JOB_FEED_URL;
    app = await buildApp({ dbPath: ':memory:' });
  });

  afterEach(async () => {
    await app.close();
  });

  it('serves empty dashboard with honest provider & feed status when no live feed is configured', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dashboard' });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.summary.totalJobs).toBe(0);
    expect(body.jobFeed.configured).toBe(false);
    expect(body.summary.activeProviders.database).toBe('sqlite_local');
    expect(body.topRecommendations).toEqual([]);
  });

  it('parses the natural-language search prompt accurately into structured filter criteria', async () => {
    const prompt =
      'หางานพาร์ตไทม์วันเสาร์และอาทิตย์ ค่าแรงขั้นต่ำ 400 บาทต่อวัน อยู่ห่างจากตำแหน่งปัจจุบันไม่เกิน 10 กิโลเมตร และใช้เวลาเดินทางไม่เกิน 45 นาที';

    const res = await app.inject({
      method: 'POST',
      url: '/api/search/natural',
      payload: { query: prompt },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.parsedFilters.employmentTypes).toContain('part_time');
    expect(body.parsedFilters.workDays).toEqual(expect.arrayContaining(['saturday', 'sunday']));
    expect(body.parsedFilters.minWageDaily).toBe(400);
    expect(body.parsedFilters.maxDistanceKm).toBe(10);
    expect(body.parsedFilters.maxTravelTimeMin).toBe(45);
  });

  it('rejects manual job ingestion with 410 Gone in live-feed-only mode', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: { rawText: 'manual test' },
    });
    expect(res.statusCode).toBe(410);
  });

  it('supports PDPA location update, unconfigured feed scan response, and notification read-all', async () => {
    const locRes = await app.inject({
      method: 'PUT',
      url: '/api/user/location',
      payload: {
        label: 'MRT บางซื่อ',
        latitude: 13.8037,
        longitude: 100.539,
        district: 'บางซื่อ',
        gpsConsentGranted: true,
      },
    });
    expect(locRes.statusCode).toBe(200);
    expect(locRes.json().user.gpsConsentGranted).toBe(true);
    expect(locRes.json().user.homeLocation.nearestStationCode).toBe('MRT-BL11');

    const agentRes = await app.inject({
      method: 'POST',
      url: '/api/agent/discover',
    });
    expect(agentRes.statusCode).toBe(200);
    expect(agentRes.json().feedConfigured).toBe(false);
    expect(agentRes.json().discoveredCount).toBe(0);

    const readRes = await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
    });
    expect(readRes.statusCode).toBe(200);
    expect(readRes.json().unreadCount).toBe(0);
  });
});

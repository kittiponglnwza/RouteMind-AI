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

  it('imports a Facebook group post with original URL, extracts contacts, snaps BTS/MRT, and rejects SSRF or textless FB links', async () => {
    await app.inject({
      method: 'PUT',
      url: '/api/user/location',
      payload: {
        label: 'BTS อนุสาวรีย์ชัยสมรภูมิ',
        latitude: 13.7628,
        longitude: 100.5371,
        district: 'ราชเทวี',
        gpsConsentGranted: true,
      },
    });

    // Facebook URL without post text returns helpful 400
    const fbNoText = await app.inject({
      method: 'POST',
      url: '/api/jobs/import',
      payload: {
        sourceUrl: 'https://www.facebook.com/groups/959484295126630/posts/123456',
      },
    });
    expect(fbNoText.statusCode).toBe(400);

    // SSRF internal URL blocked with 400
    const ssrfRes = await app.inject({
      method: 'POST',
      url: '/api/jobs/import',
      payload: {
        sourceUrl: 'http://127.0.0.1:3001/api/health',
        rawText: 'test job',
      },
    });
    expect(ssrfRes.statusCode).toBe(400);

    // Valid Facebook group post with contacts
    const impRes = await app.inject({
      method: 'POST',
      url: '/api/jobs/import',
      payload: {
        sourceUrl: 'https://www.facebook.com/groups/959484295126630/posts/998877',
        rawText:
          'ร้านกาแฟ Asok Brew รับบาริสต้าพาร์ตไทม์ ติด BTS อโศก ค่าแรงวันละ 550 บาท เสาร์-อาทิตย์ 09:00-18:00 ติดต่อ LINE @asokbrew โทร 089-123-4567 อีเมล hr@asokbrew.co.th https://lin.ee/asokbrew',
      },
    });
    expect(impRes.statusCode).toBe(201);
    const imported = impRes.json();
    expect(imported.job.sourceUrl).toBe(
      'https://www.facebook.com/groups/959484295126630/posts/998877'
    );
    expect(imported.job.sourceName).toBe('กลุ่ม Facebook');
    expect(imported.job.location.nearestStationCode).toBe('BTS-E4');
    expect(imported.job.contactChannels).toEqual(
      expect.arrayContaining([
        'โทร 089-123-4567',
        'hr@asokbrew.co.th',
        'LINE: @asokbrew',
        'https://lin.ee/asokbrew',
      ])
    );
    expect(imported.evaluation.bestRouteOption).not.toBeNull();

    // Online job imported should pass matchPassed cleanly
    const onlineImp = await app.inject({
      method: 'POST',
      url: '/api/jobs/import',
      payload: {
        sourceUrl: 'https://www.facebook.com/groups/959484295126630/posts/555444',
        rawText:
          'รับแอดมินตอบแชท ออนไลน์ Work From Home ค่าแรงวันละ 500 บาท เสาร์-อาทิตย์ 09:00-18:00 โทร 081-222-3333',
      },
    });
    expect(onlineImp.statusCode).toBe(201);
    expect(onlineImp.json().evaluation.matchPassed).toBe(true);
  });
});

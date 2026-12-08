import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

describe('RouteMind Fastify API, Matching, Ranking, NL Search & Evaluation Suite (README §2-§10)', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({ dbPath: ':memory:' });
  });

  afterEach(async () => {
    await app.close();
  });

  it('serves dashboard KPIs and active provider status via GET /api/dashboard', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dashboard' });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    expect(body.summary.totalJobs).toBeGreaterThanOrEqual(16);
    expect(body.summary.savedJobs).toBeGreaterThanOrEqual(2);
    expect(body.summary.appliedJobs).toBeGreaterThanOrEqual(2);
    expect(body.summary.unreadNotifications).toBeGreaterThanOrEqual(2);
    expect(body.summary.activeProviders.database).toBe('sqlite_local');
    expect(body.topRecommendations.length).toBeGreaterThanOrEqual(3);
  });

  it('parses the exact README §2.1 natural-language prompt and filters/ranks jobs >= 95% accurately', async () => {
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

    expect(body.results.length).toBeGreaterThan(0);

    // Every result must display 100% original sourceUrl (§10 evaluation target)
    for (const item of body.results) {
      expect(item.job.sourceUrl).toMatch(/^https?:\/\//);
    }

    // Matched jobs must satisfy every constraint and be sorted by weighted score descending
    const matched = body.results.filter((r: { matchPassed: boolean }) => r.matchPassed);
    expect(matched.length).toBeGreaterThanOrEqual(4);

    for (let i = 0; i < matched.length; i++) {
      const m = matched[i];
      expect(m.job.employmentType).toBe('part_time');
      expect(m.job.normalizedDailyWage).toBeGreaterThanOrEqual(400);
      expect(m.distanceKm).toBeLessThanOrEqual(10);
      expect(m.bestRouteOption.durationOneWayMin).toBeLessThanOrEqual(45);
      expect(m.netIncomeDailyThb).toBe(
        m.job.normalizedDailyWage - m.bestRouteOption.fareRoundTripThb
      );
      if (i > 0) {
        expect(matched[i - 1].totalWeightedScore).toBeGreaterThanOrEqual(m.totalWeightedScore);
      }
    }

    // BITEC Bang Na (job-06) is > 10 km from Victory Monument, so it must NOT pass the 10 km filter
    const bangNaInMatched = matched.find((m: { job: { id: string } }) => m.job.id === 'job-06');
    expect(bangNaInMatched).toBeUndefined();
  });

  it('ingests new job posting, triggers notification when matching preferences, and blocks duplicates (409)', async () => {
    const payload = {
      sourceUrl: 'https://careers.siamroast.example/jobs/weekend-barista-99',
      sourceType: 'company_website',
      rawText:
        'ร้าน Siam Roast รับบาริสต้าพาร์ตไทม์ สาขาสยาม ค่าแรงวันละ 580 บาท ทำงานเสาร์-อาทิตย์ 09:00-18:00 ไม่จำกัดประสบการณ์ โทร 02-888-9999',
      saveToDatabase: true,
    };

    const res1 = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload,
    });
    expect(res1.statusCode).toBe(201);
    const created = res1.json();
    expect(created.evaluation.job.wageAmount).toBe(580);
    expect(created.evaluation.netIncomeDailyThb).toBeLessThan(580);
    expect(created.notificationCreated).toBe(true);

    // Submitting duplicate URL or text must return 409 Conflict
    const resDup = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload,
    });
    expect(resDup.statusCode).toBe(409);
    expect(resDup.json().isDuplicate).toBe(true);
  });

  it('supports PDPA location update, route comparison, saved jobs, applications, and automated agent discovery', async () => {
    // 1. Update user origin with explicit PDPA GPS consent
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

    // 2. Compare 5-mode routes for a specific job
    const routeRes = await app.inject({
      method: 'GET',
      url: '/api/jobs/job-02/routes',
    });
    expect(routeRes.statusCode).toBe(200);
    expect(routeRes.json().routePlan.options.length).toBe(5);

    // 3. Toggle save job & update application status
    const saveRes = await app.inject({
      method: 'POST',
      url: '/api/jobs/job-01/save',
      payload: { notes: 'ใกล้บางซื่อมาก' },
    });
    expect(saveRes.statusCode).toBe(200);
    expect(saveRes.json().saved).toBe(true);

    const appRes = await app.inject({
      method: 'PUT',
      url: '/api/jobs/job-01/application',
      payload: { status: 'applied', appliedVia: 'LINE: @katsubangsue', notes: 'ทักไลน์สมัครแล้ว' },
    });
    expect(appRes.statusCode).toBe(200);
    expect(appRes.json().application.status).toBe('applied');

    // 4. Trigger Automated AI Agent Discovery Scan
    const agentRes = await app.inject({
      method: 'POST',
      url: '/api/agent/discover',
    });
    expect(agentRes.statusCode).toBe(200);
    expect(agentRes.json().discoveredCount).toBeGreaterThanOrEqual(2);

    // 5. Mark notifications read
    const readRes = await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
    });
    expect(readRes.statusCode).toBe(200);
    expect(readRes.json().unreadCount).toBe(0);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { parseJobPostingSync } from '../src/modules/ai-parser/parser.js';
import { fetchJobTextFromUrl } from '../src/modules/discovery/url-fetcher.js';
import { parseNaturalLanguageQuery } from '../src/modules/matching-ranking/evaluator.js';

describe('Whole-Branch Review & Browser E2E Regression Fixes', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({ dbPath: ':memory:' });
  });

  afterEach(async () => {
    await app.close();
  });

  it('parses comma-formatted Thai monthly salaries (22,000), daily wages (3,500), and NL min-wage (1,500)', () => {
    const monthly = parseJobPostingSync(
      'บริษัท CloudTech รับเจ้าหน้าที่ประสานงาน งานประจำ จันทร์-ศุกร์ เงินเดือน 22,000 บาท สาขาพระราม 9 hr@cloudtech.co.th'
    );
    expect(monthly.wageAmount).toBe(22000);
    expect(monthly.wageUnit).toBe('month');
    expect(monthly.missingFields).not.toContain('wage_amount');

    const scamHighWage = parseJobPostingSync(
      'งานแพ็คสินค้าอยู่บ้าน รายได้วันละ 3,500 บาท ไม่ต้องมีประสบการณ์ โทร 081-111-2222'
    );
    expect(scamHighWage.wageAmount).toBe(3500);
    expect(scamHighWage.wageUnit).toBe('day');
    expect(scamHighWage.scamFlags.some((f) => f.includes('3,500'))).toBe(true);

    const nl = parseNaturalLanguageQuery('หางานฟรีแลนซ์ ค่าแรงขั้นต่ำ 1,500 บาทต่อวัน');
    expect(nl.minWageDaily).toBe(1500);
  });

  it('ignores break duration ("พัก 1 ชม.") when extracting working hours and flags assumed 8-hour shifts', () => {
    const withBreak = parseJobPostingSync(
      'รับพนักงานพาร์ตไทม์ ร้านอาหาร ค่าแรงวันละ 450 บาท เข้างาน 10:00-19:00 พัก 1 ชม. สาขาบางซื่อ โทร 02-111-2222'
    );
    expect(withBreak.workingHoursPerDay).toBe(8);

    const assumedHours = parseJobPostingSync(
      'รับพนักงานพาร์ตไทม์ ร้านอาหาร ค่าแรงวันละ 450 บาท ทำงานเสาร์อาทิตย์ สาขาบางซื่อ โทร 02-111-2222'
    );
    expect(assumedHours.workingHoursPerDay).toBe(8);
    expect(
      assumedHours.ambiguousFields.some((a) => a.field === 'working_hours_per_day')
    ).toBe(true);
  });

  it('blocks SSRF private/loopback/metadata IPs and unsafe javascript: or file: schemes', async () => {
    const ssrfMeta = await fetchJobTextFromUrl('http://169.254.169.254/latest/meta-data/');
    expect(ssrfMeta.ok).toBe(false);
    expect(ssrfMeta.platformWarning).toContain('ไม่อนุญาต');

    const ssrfLocal = await fetchJobTextFromUrl('http://127.0.0.1:3001/api/health');
    expect(ssrfLocal.ok).toBe(false);

    const badSchemeRes = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        sourceUrl: 'javascript:alert(1)',
        rawText: 'รับพนักงานร้านกาแฟ อารีย์ วันละ 500 บาท เสาร์-อาทิตย์ โทร 02-123-4567',
      },
    });
    expect(badSchemeRes.statusCode).toBe(400);

    const privateIpIngest = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        sourceUrl: 'http://192.168.1.1/admin',
        rawText: 'รับพนักงานร้านกาแฟ อารีย์ วันละ 500 บาท เสาร์-อาทิตย์ โทร 02-123-4567',
      },
    });
    expect(privateIpIngest.statusCode).toBe(400);
  });

  it('accepts empty-body POST with Content-Type: application/json on /api/agent/discover and /api/notifications/read-all', async () => {
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/agent/discover',
      headers: { 'content-type': 'application/json' },
      payload: '',
    });
    expect(res1.statusCode).toBe(200);
    expect(res1.json().discoveredCount).toBeGreaterThanOrEqual(2);

    const res2 = await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
      headers: { 'content-type': 'application/json' },
      payload: '',
    });
    expect(res2.statusCode).toBe(200);
  });

  it('returns HTTP 400 on invalid payloads and HTTP 404 when saving or applying to non-existent job IDs', async () => {
    const badLoc = await app.inject({
      method: 'PUT',
      url: '/api/user/location',
      payload: { label: '', latitude: 999, longitude: 'bad' },
    });
    expect(badLoc.statusCode).toBe(400);

    const missingSave = await app.inject({
      method: 'POST',
      url: '/api/jobs/non-existent-job-999/save',
      payload: {},
    });
    expect(missingSave.statusCode).toBe(404);

    const missingApp = await app.inject({
      method: 'PUT',
      url: '/api/jobs/non-existent-job-999/application',
      payload: { status: 'applied' },
    });
    expect(missingApp.statusCode).toBe(404);
  });

  it('does not mislabel on-site jobs without geocoded coordinates as Work From Home', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        sourceUrl: 'https://jobs.example.com/unknown-suburb-post',
        rawText:
          'รับพนักงานจัดเรียงสินค้า พาร์ตไทม์ ค่าแรงวันละ 480 บาท เสาร์-อาทิตย์ 09:00-18:00 โทร 081-222-3333',
      },
    });
    expect(created.statusCode).toBe(201);
    const jobId = created.json().evaluation.job.id;

    const routeRes = await app.inject({
      method: 'GET',
      url: `/api/jobs/${jobId}/routes`,
    });
    expect(routeRes.statusCode).toBe(200);
    expect(routeRes.json().routePlan).toBeNull();
    expect(routeRes.json().locationPendingReview).toBe(true);
  });

  it('prevents text-only ingest hash collisions on long shared Thai prefixes and catches exact seeded URLs', async () => {
    const r1 = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        rawText:
          'ประกาศรับสมัครพนักงานพาร์ตไทม์ประจำสาขากรุงเทพมหานคร ตำแหน่งบาริสต้า สาขาสยาม ค่าแรงวันละ 530 บาท เสาร์-อาทิตย์ โทร 02-101-1111',
      },
    });
    expect(r1.statusCode).toBe(201);

    const r2 = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        rawText:
          'ประกาศรับสมัครพนักงานพาร์ตไทม์ประจำสาขากรุงเทพมหานคร ตำแหน่งแคชเชียร์ สาขาลาดพร้าว ค่าแรงวันละ 490 บาท เสาร์-อาทิตย์ โทร 02-202-2222',
      },
    });
    expect(r2.statusCode).toBe(201);

    // Exact seeded URL with different text must still be caught by normalizedUrlHash
    const seededDup = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        sourceUrl: 'https://www.facebook.com/bkktransitjobs.example/posts/1001?fbclid=abc',
        rawText: 'ข้อความย่ออ้างอิงโพสต์เดิม',
      },
    });
    expect(seededDup.statusCode).toBe(409);
  });

  it('keeps totalWeightedScore consistent between ingest and dashboard & supports clearing workDays/employmentType filters', async () => {
    const ing = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        sourceUrl: 'https://careers.example.com/ari-tea-bar-555',
        sourceType: 'company_website',
        rawText:
          'ร้าน Ari Tea Bar รับพนักงานชงชา พาร์ตไทม์ ติด BTS อารีย์ ค่าแรงวันละ 520 บาท เสาร์-อาทิตย์ 09:00-18:00 โทร 02-333-9999',
      },
    });
    expect(ing.statusCode).toBe(201);
    const ingestedJobId = ing.json().evaluation.job.id;
    const ingestScore = ing.json().evaluation.totalWeightedScore;

    const dash = await app.inject({ method: 'GET', url: '/api/dashboard' });
    const fromDash = dash
      .json()
      .allEvaluations.find((e: { job: { id: string } }) => e.job.id === ingestedJobId);
    expect(fromDash.totalWeightedScore).toBe(ingestScore);

    // Clearing workDays=all & employmentType=all should allow weekday full-time jobs to match
    const allJobsRes = await app.inject({
      method: 'GET',
      url: '/api/jobs?employmentType=all&workDays=all&minWageDaily=0&maxDistanceKm=30&maxTravelTimeMin=90',
    });
    expect(allJobsRes.statusCode).toBe(200);
    const ftMatched = allJobsRes
      .json()
      .results.filter(
        (r: { matchPassed: boolean; job: { employmentType: string } }) =>
          r.matchPassed && r.job.employmentType === 'full_time'
      );
    expect(ftMatched.length).toBeGreaterThanOrEqual(2);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { parseJobPostingSync } from '../src/modules/ai-parser/parser.js';
import { fetchJobTextFromUrl } from '../src/modules/discovery/url-fetcher.js';
import { parseNaturalLanguageQuery } from '../src/modules/matching-ranking/evaluator.js';

describe('Security, Parser & Validation Regression Fixes', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    delete process.env.AUTHORIZED_JOB_FEED_URL;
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

  it('blocks SSRF private/loopback/metadata IPs and unsafe schemes in URL fetcher', async () => {
    const ssrfMeta = await fetchJobTextFromUrl('http://169.254.169.254/latest/meta-data/');
    expect(ssrfMeta.ok).toBe(false);
    expect(ssrfMeta.platformWarning).toContain('ไม่อนุญาต');

    const ssrfLocal = await fetchJobTextFromUrl('http://127.0.0.1:3001/api/health');
    expect(ssrfLocal.ok).toBe(false);

    const badScheme = await fetchJobTextFromUrl('javascript:alert(1)');
    expect(badScheme.ok).toBe(false);
  });

  it('accepts empty-body POST with Content-Type: application/json on /api/agent/discover and /api/notifications/read-all', async () => {
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/agent/discover',
      headers: { 'content-type': 'application/json' },
      payload: '',
    });
    expect(res1.statusCode).toBe(200);
    expect(res1.json().feedConfigured).toBe(false);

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
});

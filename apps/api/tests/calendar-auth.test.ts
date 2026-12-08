import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

describe('Google OAuth Status, Google Calendar Event Scheduling & Live Search API', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp({ dbPath: ':memory:' });
  });

  afterEach(async () => {
    await app.close();
  });

  it('reports Google OAuth configuration status safely without leaking secrets', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/google/status' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(typeof body.oauthConfigured).toBe('boolean');
    expect(body.signedIn).toBe(false);
    expect(body).not.toHaveProperty('clientSecret');
  });

  it('creates, lists, exports .ics, and deletes job work-date Google Calendar events', async () => {
    // First ingest a real job text
    const ingestRes = await app.inject({
      method: 'POST',
      url: '/api/jobs/ingest',
      payload: {
        sourceUrl: 'https://www.jobbkk.com/jobs/detail/100/999',
        sourceType: 'job_website',
        rawText: 'บาริสต้าพาร์ตไทม์ ร้านกาแฟอารีย์ ค่าแรงวันละ 550 บาท เสาร์-อาทิตย์ อารีย์ โทร 02-111-2222',
      },
    });
    expect(ingestRes.statusCode).toBe(201);
    const jobId = ingestRes.json().evaluation.job.id;

    // Schedule a work shift date on Google Calendar
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/calendar/events',
      payload: {
        jobId,
        title: 'เริ่มงานบาริสต้า (อารีย์)',
        eventType: 'work_shift',
        workDate: '2026-12-12',
        startTime: '09:00',
        endTime: '18:00',
        locationText: 'อารีย์ ซอย 1 (BTS อารีย์)',
        notes: 'เตรียมสำเนาบัตรประชาชน',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const ev = createRes.json().event;
    expect(ev.googleCalendarTemplateUrl).toContain('https://calendar.google.com/calendar/render?action=TEMPLATE');
    expect(ev.googleCalendarTemplateUrl).toContain('20261212T090000');
    expect(ev.workDate).toBe('2026-12-12');

    const listRes = await app.inject({ method: 'GET', url: '/api/calendar/events' });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().events.length).toBe(1);

    const icsRes = await app.inject({ method: 'GET', url: `/api/calendar/events/${ev.id}/ics` });
    expect(icsRes.statusCode).toBe(200);
    expect(icsRes.headers['content-type']).toContain('text/calendar');
    expect(icsRes.body).toContain('BEGIN:VCALENDAR');
    expect(icsRes.body).toContain('DTSTART');

    const delRes = await app.inject({ method: 'DELETE', url: `/api/calendar/events/${ev.id}` });
    expect(delRes.statusCode).toBe(200);
    const afterDel = await app.inject({ method: 'GET', url: '/api/calendar/events' });
    expect(afterDel.json().events.length).toBe(0);
  });
});

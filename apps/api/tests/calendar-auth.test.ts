import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import {
  getGoogleSession,
  googleSessionCookie,
} from '../src/modules/auth/google-oauth.js';

function extractCookies(setCookieHeader: string | string[] | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
    ? [setCookieHeader]
    : [];
  return list
    .map((entry) => entry.split(';')[0])
    .filter((pair) => !pair.endsWith('='))
    .join('; ');
}

describe('Unified Login (Email/Password + Google OAuth) & Calendar Scheduling API', () => {
  let app: FastifyInstance;
  const savedEnv = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
    GOOGLE_SESSION_SECRET: process.env.GOOGLE_SESSION_SECRET,
  };

  beforeEach(async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_REDIRECT_URI;
    delete process.env.GOOGLE_SESSION_SECRET;
    app = await buildApp({ dbPath: ':memory:' });
  });

  afterEach(async () => {
    await app.close();
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('reports auth status safely without leaking secrets and derives callback URL', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/status',
      headers: { host: 'routemindai-chi.vercel.app', 'x-forwarded-proto': 'https' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.oauthConfigured).toBe(false);
    expect(body.signedIn).toBe(false);
    expect(body.authProvider).toBeNull();
    expect(body.redirectUri).toBe('https://routemindai-chi.vercel.app/api/auth/google/callback');
    expect(body).not.toHaveProperty('clientSecret');
  });

  it('supports instant 1-click quick login without registration and logs out cleanly', async () => {
    const quickRes = await app.inject({
      method: 'POST',
      url: '/api/auth/quick-login',
    });
    expect(quickRes.statusCode).toBe(200);
    expect(quickRes.json().signedIn).toBe(true);
    const cookie = extractCookies(quickRes.headers['set-cookie']);
    expect(cookie).toContain('routemind_session=');

    const statusRes = await app.inject({
      method: 'GET',
      url: '/api/auth/status',
      headers: { cookie },
    });
    expect(statusRes.statusCode).toBe(200);
    expect(statusRes.json().signedIn).toBe(true);

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(logoutRes.json().signedIn).toBe(false);
  });

  it('registers, logs in, scopes calendar events per signed-in user, exports .ics, and logs out', async () => {
    // 1. Register new email account
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'dev@routemind.test',
        password: 'password123',
        displayName: 'Top Developer',
      },
    });
    expect(regRes.statusCode).toBe(201);
    expect(regRes.json().signedIn).toBe(true);
    expect(regRes.json().authProvider).toBe('email');
    const cookie = extractCookies(regRes.headers['set-cookie']);
    expect(cookie).toContain('routemind_session=');

    // Duplicate email rejected with 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'dev@routemind.test', password: 'password123' },
    });
    expect(dupRes.statusCode).toBe(409);

    // 2. Auth status recognizes the HttpOnly session cookie
    const statusRes = await app.inject({
      method: 'GET',
      url: '/api/auth/status',
      headers: { cookie },
    });
    expect(statusRes.statusCode).toBe(200);
    expect(statusRes.json().signedIn).toBe(true);
    expect(statusRes.json().email).toBe('dev@routemind.test');
    expect(statusRes.json().displayName).toBe('Top Developer');

    // 3. Create, list, export .ics, and delete calendar work-shift event under signed-in user
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/calendar/events',
      headers: { cookie },
      payload: {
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
    expect(ev.googleCalendarTemplateUrl).toContain(
      'https://calendar.google.com/calendar/render?action=TEMPLATE'
    );
    expect(ev.googleCalendarTemplateUrl).toContain('20261212T090000');

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/calendar/events',
      headers: { cookie },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().events.length).toBe(1);

    const icsRes = await app.inject({
      method: 'GET',
      url: `/api/calendar/events/${ev.id}/ics`,
      headers: { cookie },
    });
    expect(icsRes.statusCode).toBe(200);
    expect(icsRes.headers['content-type']).toContain('text/calendar');
    expect(icsRes.body).toContain('BEGIN:VCALENDAR');
    expect(icsRes.body).toContain('DTSTART');

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/calendar/events/${ev.id}`,
      headers: { cookie },
    });
    expect(delRes.statusCode).toBe(200);

    // 4. Logout clears cookie, then login with wrong/right password
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(logoutRes.json().signedIn).toBe(false);

    const wrongLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'dev@routemind.test', password: 'wrong' },
    });
    expect(wrongLogin.statusCode).toBe(401);

    const rightLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'dev@routemind.test', password: 'password123' },
    });
    expect(rightLogin.statusCode).toBe(200);
    expect(rightLogin.json().signedIn).toBe(true);
  });

  it('enables Google OAuth with only client ID & secret, auto-detects redirectUri, and preserves refreshable sessions past 1 hour', async () => {
    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret-value';

    const startRes = await app.inject({
      method: 'GET',
      url: '/api/auth/google',
      headers: { host: 'routemindai-chi.vercel.app', 'x-forwarded-proto': 'https' },
    });
    expect(startRes.statusCode).toBe(302);
    const location = new URL(String(startRes.headers.location));
    expect(location.hostname).toBe('accounts.google.com');
    expect(location.searchParams.get('redirect_uri')).toBe(
      'https://routemindai-chi.vercel.app/api/auth/google/callback'
    );

    // Session cookie with expired access token but valid refreshToken must remain signed-in
    const cookieHeader = googleSessionCookie(
      {
        sub: 'google-sub-123',
        email: 'user@gmail.com',
        name: 'Google User',
        accessToken: 'expired-access-token',
        refreshToken: 'valid-refresh-token',
        expiresAt: Date.now() - 3_600_000,
        sessionExpiresAt: Date.now() + 86_400_000,
        calendarGranted: true,
      },
      false
    ).split(';')[0];

    const restored = getGoogleSession(cookieHeader);
    expect(restored).not.toBeNull();
    expect(restored!.email).toBe('user@gmail.com');

    // Callback with bad state redirects cleanly with reason=state_mismatch
    const badCallback = await app.inject({
      method: 'GET',
      url: '/api/auth/google/callback?code=abc&state=wrong-state',
      headers: { host: 'routemindai-chi.vercel.app', 'x-forwarded-proto': 'https' },
    });
    expect(badCallback.statusCode).toBe(302);
    expect(String(badCallback.headers.location)).toContain('googleAuth=failed');
    expect(String(badCallback.headers.location)).toContain('reason=state_mismatch');

    // Preview deployment URL automatically bounces to canonical production host before OAuth
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'routemindai-chi.vercel.app';
    try {
      const previewStart = await app.inject({
        method: 'GET',
        url: '/api/auth/google',
        headers: {
          host: 'routemind-abc123-topzs-projects.vercel.app',
          'x-forwarded-proto': 'https',
        },
      });
      expect(previewStart.statusCode).toBe(302);
      expect(previewStart.headers.location).toBe('https://routemindai-chi.vercel.app/api/auth/google');
    } finally {
      delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    }
  });
});

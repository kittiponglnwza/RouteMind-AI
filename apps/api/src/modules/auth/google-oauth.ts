import crypto from 'node:crypto';

export interface GoogleOAuthSession {
  sub: string;
  email: string;
  name: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  sessionExpiresAt: number;
  calendarGranted: boolean;
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

export interface RequestLike {
  protocol?: string;
  headers: Record<string, string | string[] | undefined>;
}

const SESSION_COOKIE = 'routemind_google_session';
const STATE_COOKIE = 'routemind_google_state';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function firstHeader(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0]?.split(',')[0]?.trim() ?? '';
  return value?.split(',')[0]?.trim() ?? '';
}

function config() {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() ?? '',
    sessionSecret: process.env.GOOGLE_SESSION_SECRET?.trim() ?? '',
  };
}

export function googleOAuthConfigured(): boolean {
  const current = config();
  return Boolean(current.clientId && current.clientSecret);
}

export function resolveRequestOrigin(req?: RequestLike): string {
  const proto =
    firstHeader(req?.headers['x-forwarded-proto']) ||
    (process.env.VERCEL === '1' ? 'https' : req?.protocol || 'http');
  const host =
    firstHeader(req?.headers['x-forwarded-host']) ||
    firstHeader(req?.headers.host) ||
    `localhost:${process.env.PORT?.trim() || '3001'}`;
  return `${proto}://${host}`;
}

export function resolveGoogleRedirectUri(req?: RequestLike): string {
  const configured = config().redirectUri;
  if (configured) return configured;
  const prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prodHost) return `https://${prodHost}/api/auth/google/callback`;
  return `${resolveRequestOrigin(req)}/api/auth/google/callback`;
}

export function resolveFrontendAppUrl(req?: RequestLike): string {
  const configured = process.env.WEB_APP_URL?.trim();
  if (configured) return configured;
  const origin = resolveRequestOrigin(req);
  if (/^http:\/\/(?:localhost|127\.0\.0\.1):3001$/i.test(origin)) {
    return 'http://localhost:5173/';
  }
  return `${origin}/`;
}

function encryptionKey(): Buffer {
  const current = config();
  const secret =
    current.sessionSecret.length >= 32
      ? current.sessionSecret
      : current.clientSecret
      ? `routemind-derived:${current.clientSecret}`
      : '';
  if (!secret) throw new Error('Google sign-in is not configured');
  return crypto.createHash('sha256').update(secret).digest();
}

function hmac(value: string): string {
  return crypto.createHmac('sha256', encryptionKey()).update(value).digest('base64url');
}

function sealSession(session: GoogleOAuthSession): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(session)), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString('base64url')).join('.');
}

function unsealSession(value: string | undefined): GoogleOAuthSession | null {
  if (!value || !googleOAuthConfigured()) return null;
  try {
    const [ivPart, tagPart, encryptedPart] = value.split('.');
    if (!ivPart || !tagPart || !encryptedPart) return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      encryptionKey(),
      Buffer.from(ivPart, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    const json = Buffer.concat([
      decipher.update(Buffer.from(encryptedPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(json) as Partial<GoogleOAuthSession>;
    if (!parsed.sub || !parsed.email || !parsed.accessToken || !parsed.expiresAt) return null;
    const session: GoogleOAuthSession = {
      sub: parsed.sub,
      email: parsed.email,
      name: parsed.name ?? parsed.email,
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: parsed.expiresAt,
      sessionExpiresAt: parsed.sessionExpiresAt ?? parsed.expiresAt + SESSION_TTL_MS,
      calendarGranted: parsed.calendarGranted ?? true,
    };
    const now = Date.now();
    if (session.sessionExpiresAt <= now) return null;
    // Keep session valid for 7 days when refreshToken is present or accessToken is still fresh
    if (session.refreshToken || session.expiresAt > now - 60_000) return session;
    return null;
  } catch {
    return null;
  }
}

export function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  for (const part of cookieHeader?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(value.join('='));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function getGoogleSession(cookieHeader: string | undefined): GoogleOAuthSession | null {
  return unsealSession(readCookie(cookieHeader, SESSION_COOKIE));
}

export function googleStateCookie(state: string, secure: boolean): string {
  const value = `${state}.${hmac(state)}`;
  return `${STATE_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure ? '; Secure' : ''}`;
}

export function clearGoogleStateCookie(secure: boolean): string {
  return `${STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

export function googleSessionCookie(session: GoogleOAuthSession, secure: boolean): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(sealSession(session))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure ? '; Secure' : ''}`;
}

export function clearGoogleSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

export function matchesGoogleOAuthState(cookieHeader: string | undefined, state: string): boolean {
  const value = readCookie(cookieHeader, STATE_COOKIE);
  const [cookieState, cookieMac] = value?.split('.') ?? [];
  if (!cookieState || !cookieMac || cookieState !== state) return false;
  const expected = Buffer.from(hmac(state));
  const actual = Buffer.from(cookieMac);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export function googleAuthorizationUrl(state: string, redirectUri?: string): string {
  const current = config();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', current.clientId);
  url.searchParams.set('redirect_uri', redirectUri || current.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', `openid email profile ${CALENDAR_SCOPE}`);
  url.searchParams.set('state', state);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('prompt', 'consent');
  return url.toString();
}

export async function exchangeGoogleCode(
  code: string,
  redirectUri?: string
): Promise<GoogleOAuthSession> {
  const current = config();
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: current.clientId,
      client_secret: current.clientSecret,
      redirect_uri: redirectUri || current.redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(8000),
  });
  const token = (await tokenResponse.json()) as GoogleTokenResponse;
  if (!tokenResponse.ok || !token.access_token) {
    throw new Error('Google sign-in could not obtain an access token');
  }
  const calendarGranted = Boolean(token.scope?.split(' ').includes(CALENDAR_SCOPE));

  const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!profileResponse.ok) throw new Error('Could not read the Google account profile');
  const profile = (await profileResponse.json()) as { sub?: string; email?: string; name?: string };
  if (!profile.sub || !profile.email) throw new Error('Google account profile was incomplete');

  const now = Date.now();
  return {
    sub: profile.sub,
    email: profile.email,
    name: profile.name ?? profile.email,
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    expiresAt: now + Math.max(60, token.expires_in ?? 3600) * 1000,
    sessionExpiresAt: now + SESSION_TTL_MS,
    calendarGranted,
  };
}

export async function getGoogleCalendarAccessToken(
  session: GoogleOAuthSession
): Promise<{ accessToken: string; refreshedSession?: GoogleOAuthSession }> {
  if (!session.calendarGranted) {
    throw new Error('บัญชี Google นี้ยังไม่ได้อนุญาตสิทธิ์ Google Calendar');
  }
  if (session.expiresAt > Date.now() + 60_000) {
    return { accessToken: session.accessToken };
  }
  if (!session.refreshToken) {
    throw new Error('กรุณาเชื่อม Google Calendar ใหม่เพื่อขอสิทธิ์ต่ออายุ');
  }
  const current = config();
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: current.clientId,
      client_secret: current.clientSecret,
      refresh_token: session.refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(8000),
  });
  const data = (await response.json()) as GoogleTokenResponse;
  if (!response.ok || !data.access_token) throw new Error('Google Calendar session expired');

  const refreshedSession: GoogleOAuthSession = {
    ...session,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? session.refreshToken,
    expiresAt: Date.now() + Math.max(60, data.expires_in ?? 3600) * 1000,
  };
  return { accessToken: data.access_token, refreshedSession };
}

export async function insertGoogleCalendarEvent(
  session: GoogleOAuthSession,
  event: {
    title: string;
    workDate: string;
    startTime: string;
    endTime: string;
    locationText: string;
    notes: string;
  }
): Promise<{ googleEventId: string; refreshedSession?: GoogleOAuthSession }> {
  const { accessToken, refreshedSession } = await getGoogleCalendarAccessToken(session);
  const dateTime = (time: string) => `${event.workDate}T${time}:00+07:00`;
  const response = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=none',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: event.title,
        description: event.notes,
        location: event.locationText,
        start: { dateTime: dateTime(event.startTime), timeZone: 'Asia/Bangkok' },
        end: { dateTime: dateTime(event.endTime), timeZone: 'Asia/Bangkok' },
      }),
      signal: AbortSignal.timeout(8000),
    }
  );
  const result = (await response.json()) as { id?: string };
  if (!response.ok || !result.id) throw new Error('เพิ่มกิจกรรมลง Google Calendar ไม่สำเร็จ');
  return { googleEventId: result.id, refreshedSession };
}

export async function deleteGoogleCalendarEvent(
  session: GoogleOAuthSession,
  eventId: string
): Promise<{ refreshedSession?: GoogleOAuthSession }> {
  const { accessToken, refreshedSession } = await getGoogleCalendarAccessToken(session);
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error('ลบกิจกรรมจาก Google Calendar ไม่สำเร็จ');
  }
  return { refreshedSession };
}

export function makeGoogleOAuthState(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function isGoogleOAuthSecure(reqOrProtocol: string | RequestLike): boolean {
  if (process.env.VERCEL === '1') return true;
  if (typeof reqOrProtocol === 'string') {
    return reqOrProtocol === 'https';
  }
  const forwardedProto = firstHeader(reqOrProtocol.headers['x-forwarded-proto']);
  return forwardedProto === 'https' || reqOrProtocol.protocol === 'https';
}

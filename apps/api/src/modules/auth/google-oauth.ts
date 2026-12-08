import crypto from 'node:crypto';

export interface GoogleOAuthSession {
  sub: string;
  email: string;
  name: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

const SESSION_COOKIE = 'routemind_google_session';
const STATE_COOKIE = 'routemind_google_state';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

function config() {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() ?? '',
    sessionSecret: process.env.GOOGLE_SESSION_SECRET ?? '',
  };
}

export function googleOAuthConfigured(): boolean {
  const current = config();
  return Boolean(
    current.clientId &&
      current.clientSecret &&
      current.redirectUri &&
      current.sessionSecret.length >= 32
  );
}

function encryptionKey(): Buffer {
  const secret = config().sessionSecret;
  if (secret.length < 32) throw new Error('Google sign-in is not configured');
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
    const session = JSON.parse(json) as GoogleOAuthSession;
    return session.expiresAt > Date.now() - 60_000 ? session : null;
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

export function googleAuthorizationUrl(state: string): string {
  const current = config();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', current.clientId);
  url.searchParams.set('redirect_uri', current.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', `openid email profile ${CALENDAR_SCOPE}`);
  url.searchParams.set('state', state);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('prompt', 'consent');
  return url.toString();
}

export async function exchangeGoogleCode(code: string): Promise<GoogleOAuthSession> {
  const current = config();
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: current.clientId,
      client_secret: current.clientSecret,
      redirect_uri: current.redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(8000),
  });
  const token = (await tokenResponse.json()) as GoogleTokenResponse;
  if (!tokenResponse.ok || !token.access_token) {
    throw new Error('Google sign-in could not obtain an access token');
  }
  if (!token.scope?.split(' ').includes(CALENDAR_SCOPE)) {
    throw new Error('Google Calendar permission was not granted');
  }

  const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!profileResponse.ok) throw new Error('Could not read the Google account profile');
  const profile = (await profileResponse.json()) as { sub?: string; email?: string; name?: string };
  if (!profile.sub || !profile.email) throw new Error('Google account profile was incomplete');

  return {
    sub: profile.sub,
    email: profile.email,
    name: profile.name ?? profile.email,
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? null,
    expiresAt: Date.now() + Math.max(60, token.expires_in ?? 3600) * 1000,
  };
}

export async function getGoogleCalendarAccessToken(session: GoogleOAuthSession): Promise<string> {
  if (session.expiresAt > Date.now() + 60_000) return session.accessToken;
  if (!session.refreshToken) throw new Error('กรุณาเชื่อม Google Calendar ใหม่เพื่อขอสิทธิ์ต่ออายุ');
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
  return data.access_token;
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
): Promise<string> {
  const token = await getGoogleCalendarAccessToken(session);
  const dateTime = (time: string) => `${event.workDate}T${time}:00+07:00`;
  const response = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=none',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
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
  return result.id;
}

export async function deleteGoogleCalendarEvent(
  session: GoogleOAuthSession,
  eventId: string
): Promise<void> {
  const token = await getGoogleCalendarAccessToken(session);
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error('ลบกิจกรรมจาก Google Calendar ไม่สำเร็จ');
  }
}

export function makeGoogleOAuthState(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function isGoogleOAuthSecure(requestProtocol: string): boolean {
  return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production' || requestProtocol === 'https';
}

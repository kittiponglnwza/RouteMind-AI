import crypto from 'node:crypto';
import type { DatabaseSync } from '../../db/database.js';
import { readCookie } from './google-oauth.js';

export interface LocalAuthSession {
  userId: string;
  email: string;
  displayName: string;
  expiresAt: number;
}

const LOCAL_SESSION_COOKIE = 'routemind_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function localSessionKey(): Buffer {
  const seed =
    process.env.SESSION_SECRET?.trim() ||
    process.env.GOOGLE_SESSION_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim() ||
    process.env.VERCEL_PROJECT_ID?.trim() ||
    'routemind-local-dev-session-key-v1';
  return crypto.createHmac('sha256', 'routemind-local-session-v1').update(seed).digest();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function sealLocalSession(session: LocalAuthSession): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', localSessionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(session)), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString('base64url')).join('.');
}

export function getLocalSession(cookieHeader: string | undefined): LocalAuthSession | null {
  const value = readCookie(cookieHeader, LOCAL_SESSION_COOKIE);
  if (!value) return null;
  try {
    const [ivPart, tagPart, encryptedPart] = value.split('.');
    if (!ivPart || !tagPart || !encryptedPart) return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      localSessionKey(),
      Buffer.from(ivPart, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    const json = Buffer.concat([
      decipher.update(Buffer.from(encryptedPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
    const session = JSON.parse(json) as LocalAuthSession;
    if (!session.userId || !session.email || session.expiresAt <= Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

export function localSessionCookie(session: LocalAuthSession, secure: boolean): string {
  return `${LOCAL_SESSION_COOKIE}=${encodeURIComponent(sealLocalSession(session))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure ? '; Secure' : ''}`;
}

export function clearLocalSessionCookie(secure: boolean): string {
  return `${LOCAL_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

export function createLocalSession(user: {
  id: string;
  email: string;
  displayName: string;
}): LocalAuthSession {
  return {
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
}

export function createQuickSession(displayName?: string): LocalAuthSession {
  const token = crypto.randomBytes(8).toString('hex');
  return {
    userId: `user-quick-${token}`,
    email: `user-${token}@routemind.local`,
    displayName: displayName?.trim() || 'ผู้ใช้ RouteMind',
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
}

function ensureDefaultPreferencesForUser(db: DatabaseSync, userId: string): string {
  const existing = db
    .prepare('SELECT id FROM user_preferences WHERE user_id = ? LIMIT 1')
    .get(userId) as { id: string } | undefined;
  if (existing) return existing.id;

  const prefId = `pref-${crypto.createHash('sha256').update(userId).digest('hex').slice(0, 20)}`;
  db.prepare(`
    INSERT OR IGNORE INTO user_preferences
      (id, user_id, profile_name, employment_types_json, min_wage_daily,
       work_days_json, max_distance_km, max_travel_time_min,
       preferred_modes_json, experience_level, keywords_json, auto_alert_enabled)
    VALUES (?, ?, 'งานที่สนใจ', '["part_time","full_time","online","freelance"]',
      0, '[]', 15, 60, '["bts","mrt","bus","walk","grab"]', 'any', '[]', 0)
  `).run(prefId, userId);
  return prefId;
}

export function registerLocalUser(
  db: DatabaseSync,
  input: { email: string; password: string; displayName?: string }
): { id: string; email: string; displayName: string } {
  const normalizedEmail = input.email.trim().toLowerCase();
  const displayName = input.displayName?.trim() || normalizedEmail.split('@')[0] || 'ผู้ใช้ RouteMind';
  const existing = db
    .prepare('SELECT id, password_hash FROM users WHERE email = ?')
    .get(normalizedEmail) as { id: string; password_hash: string | null } | undefined;

  if (existing) {
    throw Object.assign(new Error('อีเมลนี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบ'), { statusCode: 409 });
  }

  const id = `user-email-${crypto.createHash('sha256').update(normalizedEmail).digest('hex').slice(0, 20)}`;
  const passwordHash = hashPassword(input.password);
  db.prepare(`
    INSERT INTO users (id, email, display_name, password_hash, home_location_id, gps_consent_granted)
    VALUES (?, ?, ?, ?, NULL, 0)
  `).run(id, normalizedEmail, displayName, passwordHash);

  ensureDefaultPreferencesForUser(db, id);
  return { id, email: normalizedEmail, displayName };
}

export function authenticateLocalUser(
  db: DatabaseSync,
  input: { email: string; password: string }
): { id: string; email: string; displayName: string } | null {
  const normalizedEmail = input.email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, email, display_name, password_hash FROM users WHERE email = ?')
    .get(normalizedEmail) as
    | { id: string; email: string; display_name: string; password_hash: string | null }
    | undefined;

  if (!row || !verifyPassword(input.password, row.password_hash)) {
    return null;
  }
  ensureDefaultPreferencesForUser(db, row.id);
  return { id: row.id, email: row.email, displayName: row.display_name };
}

/** Ensures a signed-in cookie user exists in SQLite even after ephemeral serverless cold start. */
export function ensureLocalSessionUser(
  db: DatabaseSync,
  session: LocalAuthSession
): { id: string; preferenceId: string } {
  const byId = db.prepare('SELECT id FROM users WHERE id = ?').get(session.userId) as
    | { id: string }
    | undefined;
  if (byId) {
    return { id: byId.id, preferenceId: ensureDefaultPreferencesForUser(db, byId.id) };
  }

  const byEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(session.email) as
    | { id: string }
    | undefined;
  if (byEmail) {
    return { id: byEmail.id, preferenceId: ensureDefaultPreferencesForUser(db, byEmail.id) };
  }

  db.prepare(`
    INSERT OR IGNORE INTO users (id, email, display_name, home_location_id, gps_consent_granted)
    VALUES (?, ?, ?, NULL, 0)
  `).run(session.userId, session.email, session.displayName);

  return {
    id: session.userId,
    preferenceId: ensureDefaultPreferencesForUser(db, session.userId),
  };
}

import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import os from 'node:os';
import path from 'node:path';
import { ZodError, z } from 'zod';
import {
  type DashboardSummary,
  type EmploymentType,
  type SourceType,
  type TransportMode,
  UpdateApplicationSchema,
  UpdateUserLocationSchema,
  type WorkDay,
  isSafeExternalHttpUrl,
  round2,
} from '@routemind/shared';
import { createDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { parseJobPosting } from './modules/ai-parser/parser.js';
import {
  clearGoogleSessionCookie,
  clearGoogleStateCookie,
  deleteGoogleCalendarEvent,
  exchangeGoogleCode,
  getGoogleSession,
  googleAuthorizationUrl,
  googleOAuthConfigured,
  googleSessionCookie,
  googleStateCookie,
  insertGoogleCalendarEvent,
  isGoogleOAuthSecure,
  makeGoogleOAuthState,
  matchesGoogleOAuthState,
  resolveFrontendAppUrl,
  resolveGoogleRedirectUri,
} from './modules/auth/google-oauth.js';
import {
  authenticateLocalUser,
  clearLocalSessionCookie,
  createLocalSession,
  createQuickSession,
  ensureLocalSessionUser,
  getLocalSession,
  localSessionCookie,
  registerLocalUser,
} from './modules/auth/local-auth.js';
import {
  calendarEventToIcs,
  createCalendarEvent,
  getCalendarEvent,
  listCalendarEvents,
  removeCalendarEvent,
  type CreateCalendarEventInput,
} from './modules/calendar/calendar.js';
import { BANGKOK_STATIONS } from './modules/geolocation/geocoder.js';
import { geocodeBangkokLocation } from './modules/geolocation/google-geocoder.js';
import { runAgentDiscoveryScan } from './modules/discovery/auto-agent.js';
import { fetchJobTextFromUrl } from './modules/discovery/url-fetcher.js';
import {
  type SearchFilterCriteria,
  evaluateAndRankJobs,
  parseNaturalLanguageQuery,
} from './modules/matching-ranking/evaluator.js';
import { planMultiModalRoutes, planOnlineJobRoute } from './modules/routes/route-planner.js';
import {
  ensureGoogleUser,
  getApplicationStatusMap,
  getJobById,
  getJobBySourceUrl,
  getSavedJobIds,
  getSourceReliabilityMap,
  getUserPreferences,
  getUserPreferenceId,
  getUserProfile,
  insertParsedJob,
  listAllJobs,
  listApplicationsDetailed,
  listNotifications,
  markAllNotificationsRead,
  persistRouteAndScore,
  toggleSavedJob,
  updateParsedJobFromFeed,
  updateUserLocation,
  updateUserPreferences,
  upsertApplication,
} from './modules/jobs/repository.js';

const ImportJobSchema = z.object({
  sourceUrl: z.string().trim().optional().default(''),
  rawText: z.string().optional().default(''),
  sourceType: z
    .enum([
      'facebook_page',
      'facebook_public_url',
      'job_website',
      'company_website',
      'user_url',
      'user_text',
    ])
    .optional(),
  postedAt: z.string().trim().nullable().optional(),
});

const RegisterSchema = z.object({
  email: z.string().trim().email('กรุณากรอกอีเมลให้ถูกต้อง'),
  password: z.string().min(6, 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร').max(128, 'รหัสผ่านยาวเกินไป'),
  displayName: z.string().trim().max(80, 'ชื่อที่แสดงยาวเกินไป').optional(),
});

const LoginSchema = z.object({
  email: z.string().trim().email('กรุณากรอกอีเมลให้ถูกต้อง'),
  password: z.string().min(1, 'กรุณากรอกรหัสผ่าน').max(128),
});

export interface BuildAppOptions {
  dbPath?: string;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const defaultDbPath = process.env.ROUTEMIND_DB_PATH
    ? process.env.ROUTEMIND_DB_PATH
    : process.env.VERCEL
    ? path.join(os.tmpdir(), 'routemind.sqlite')
    : path.resolve(process.cwd(), 'data', 'routemind.sqlite');
  const dbPath = options.dbPath ?? defaultDbPath;

  let db: ReturnType<typeof createDatabase>;
  try {
    db = createDatabase(dbPath);
  } catch {
    db = createDatabase(':memory:');
  }
  seedDatabase(db);

  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true, credentials: true });

  app.addHook('preHandler', async (req, reply) => {
    const pathname = req.url.split('?')[0];
    const publicPath =
      pathname === '/api/health' ||
      pathname === '/api/stations' ||
      pathname.startsWith('/api/auth/');
    if (
      publicPath ||
      !googleOAuthConfigured() ||
      getGoogleSession(req.headers.cookie) ||
      getLocalSession(req.headers.cookie)
    ) {
      return;
    }
    return reply.status(401).send({ error: 'กรุณาเข้าสู่ระบบก่อนใช้งานข้อมูลส่วนตัว' });
  });

  // Allow empty JSON body (e.g. POST /api/agent/discover with Content-Type: application/json and '')
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const str = typeof body === 'string' ? body.trim() : '';
    if (!str) {
      done(null, {});
      return;
    }
    try {
      done(null, JSON.parse(str));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: err.issues[0]?.message ?? 'ข้อมูลที่ส่งมาไม่ถูกต้อง',
        details: err.issues,
      });
    }
    const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
    return reply.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).send({
      error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดภายในระบบ',
    });
  });

  // Refresh live public feeds (JobBKK Bangkok + Remotive) and optional custom feed.
  const publicFeedsEnabled =
    dbPath !== ':memory:' && process.env.DISABLE_PUBLIC_LIVE_FEEDS !== '1';
  let agentTimer: ReturnType<typeof setInterval> | null = null;
  let inFlightLiveSync: Promise<void> | null = null;
  let lastLiveSyncAttemptMs = 0;

  async function ensureInitialLiveSync(userId: string): Promise<void> {
    if (!publicFeedsEnabled && !process.env.AUTHORIZED_JOB_FEED_URL?.trim()) return;
    if (listAllJobs(db).length > 0) return;
    if (Date.now() - lastLiveSyncAttemptMs < 60_000) return;
    if (!inFlightLiveSync) {
      lastLiveSyncAttemptMs = Date.now();
      inFlightLiveSync = runAgentDiscoveryScan(db, userId, {
        includePublicFeeds: publicFeedsEnabled,
      })
        .then(() => {})
        .catch(() => {})
        .finally(() => {
          inFlightLiveSync = null;
        });
    }
    await inFlightLiveSync;
  }

  const requestedInterval = Number(
    process.env.FEED_SYNC_INTERVAL_MINUTES ?? process.env.AGENT_SCAN_INTERVAL_MINUTES ?? 5
  );
  const intervalMin = Number.isFinite(requestedInterval) ? Math.max(0, requestedInterval) : 5;
  if (
    (publicFeedsEnabled || process.env.AUTHORIZED_JOB_FEED_URL?.trim()) &&
    Number.isFinite(intervalMin) &&
    intervalMin > 0 &&
    dbPath !== ':memory:' &&
    process.env.VERCEL !== '1'
  ) {
    const runScheduledSync = () => {
      void runAgentDiscoveryScan(db, 'user-default', {
        includePublicFeeds: publicFeedsEnabled,
      }).catch(() => {});
    };
    const startupSync = setTimeout(runScheduledSync, 0);
    startupSync.unref?.();
    agentTimer = setInterval(() => {
      runScheduledSync();
    }, intervalMin * 60 * 1000);
    agentTimer.unref?.();
  }

  app.addHook('onClose', async () => {
    if (agentTimer) clearInterval(agentTimer);
    db.close();
  });

  function getActiveProviders(): DashboardSummary['activeProviders'] {
    return {
      ai: process.env.GEMINI_API_KEY?.trim() ? 'gemini_structured' : 'thai_nlp_heuristic',
      maps: process.env.GOOGLE_MAPS_API_KEY?.trim()
        ? 'google_geocoding'
        : 'station_catalog',
      database: 'sqlite_local',
    };
  }

  function activeUserId(req: { headers: { cookie?: string } }): string {
    const googleSession = getGoogleSession(req.headers.cookie);
    if (googleSession) return ensureGoogleUser(db, googleSession).id;
    const localSession = getLocalSession(req.headers.cookie);
    if (localSession) return ensureLocalSessionUser(db, localSession).id;
    return 'user-default';
  }

  function buildAuthStatus(req: {
    protocol?: string;
    headers: Record<string, string | string[] | undefined>;
  }) {
    const cookieHeader = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
    const googleSession = getGoogleSession(cookieHeader);
    if (googleSession) {
      return {
        oauthConfigured: googleOAuthConfigured(),
        signedIn: true,
        authProvider: 'google' as const,
        calendarConnected: Boolean(googleSession.calendarGranted),
        email: googleSession.email,
        displayName: googleSession.name,
        redirectUri: resolveGoogleRedirectUri(req),
      };
    }
    const localSession = getLocalSession(cookieHeader);
    if (localSession) {
      return {
        oauthConfigured: googleOAuthConfigured(),
        signedIn: true,
        authProvider: 'email' as const,
        calendarConnected: false,
        email: localSession.email,
        displayName: localSession.displayName,
        redirectUri: resolveGoogleRedirectUri(req),
      };
    }
    return {
      oauthConfigured: googleOAuthConfigured(),
      signedIn: false,
      authProvider: null,
      calendarConnected: false,
      email: null,
      displayName: null,
      redirectUri: resolveGoogleRedirectUri(req),
    };
  }

  async function computeEvaluationsForCurrentUser(
    overrideFilters?: SearchFilterCriteria,
    userId = 'user-default'
  ) {
    const user = getUserProfile(db, userId);
    const pref = getUserPreferences(db, getUserPreferenceId(db, userId));
    const jobs = listAllJobs(db);
    const sourceScores = getSourceReliabilityMap(db);
    const savedIds = getSavedJobIds(db, userId);
    const appMap = getApplicationStatusMap(db, userId);

    const origin = user.homeLocation;

    const filters: SearchFilterCriteria = overrideFilters ?? {
      employmentTypes: pref.employmentTypes,
      minWageDaily: pref.minWageDaily,
      workDays: pref.workDays,
      maxDistanceKm: pref.maxDistanceKm,
      maxTravelTimeMin: pref.maxTravelTimeMin,
      preferredModes: pref.preferredModes,
      keywords: [],
    };

    const results = await evaluateAndRankJobs({
      jobs,
      origin,
      filters,
      sourceReliabilityMap: sourceScores,
      savedJobIds: savedIds,
      applicationMap: appMap,
    });

    return { user, pref, origin, filters, results };
  }

  app.get('/api/health', async () => ({
    status: 'ok',
    providers: getActiveProviders(),
    timestamp: new Date().toISOString(),
  }));

  app.get('/api/auth/status', async (req) => buildAuthStatus(req));

  app.get('/api/auth/google/status', async (req) => buildAuthStatus(req));

  app.post('/api/auth/quick-login', async (req, reply) => {
    const body = (req.body ?? {}) as { displayName?: unknown };
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 80)
        : undefined;
    const session = createQuickSession(displayName);
    ensureLocalSessionUser(db, session);
    const secure = isGoogleOAuthSecure(req);
    reply.header('Set-Cookie', [
      localSessionCookie(session, secure),
      clearGoogleSessionCookie(secure),
    ]);
    return {
      signedIn: true,
      authProvider: 'email',
      calendarConnected: false,
      email: session.email,
      displayName: session.displayName,
    };
  });

  app.post('/api/auth/register', async (req, reply) => {
    const body = RegisterSchema.parse(req.body ?? {});
    const user = registerLocalUser(db, body);
    const session = createLocalSession(user);
    const secure = isGoogleOAuthSecure(req);
    reply.header('Set-Cookie', [
      localSessionCookie(session, secure),
      clearGoogleSessionCookie(secure),
    ]);
    return reply.status(201).send({
      signedIn: true,
      authProvider: 'email',
      calendarConnected: false,
      email: user.email,
      displayName: user.displayName,
    });
  });

  app.post('/api/auth/login', async (req, reply) => {
    const body = LoginSchema.parse(req.body ?? {});
    const user = authenticateLocalUser(db, body);
    if (!user) {
      return reply.status(401).send({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    }
    const session = createLocalSession(user);
    const secure = isGoogleOAuthSecure(req);
    reply.header('Set-Cookie', [
      localSessionCookie(session, secure),
      clearGoogleSessionCookie(secure),
    ]);
    return {
      signedIn: true,
      authProvider: 'email',
      calendarConnected: false,
      email: user.email,
      displayName: user.displayName,
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const secure = isGoogleOAuthSecure(req);
    reply.header('Set-Cookie', [
      clearLocalSessionCookie(secure),
      clearGoogleSessionCookie(secure),
    ]);
    return { signedIn: false };
  });

  app.get('/api/auth/google', async (req, reply) => {
    if (!googleOAuthConfigured()) {
      return reply.status(503).send({
        error: 'ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID และ GOOGLE_CLIENT_SECRET บนเซิร์ฟเวอร์',
      });
    }
    const prodHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
    const requestHost =
      (Array.isArray(req.headers['x-forwarded-host'])
        ? req.headers['x-forwarded-host'][0]
        : req.headers['x-forwarded-host']
      )?.split(',')[0]?.trim() ||
      (Array.isArray(req.headers.host) ? req.headers.host[0] : req.headers.host)?.trim() ||
      '';
    if (
      !process.env.GOOGLE_REDIRECT_URI?.trim() &&
      prodHost &&
      requestHost &&
      requestHost.toLowerCase() !== prodHost.toLowerCase()
    ) {
      return reply.redirect(`https://${prodHost}/api/auth/google`);
    }
    const state = makeGoogleOAuthState();
    const redirectUri = resolveGoogleRedirectUri(req);
    reply.header('Set-Cookie', googleStateCookie(state, isGoogleOAuthSecure(req)));
    return reply.redirect(googleAuthorizationUrl(state, redirectUri));
  });

  app.get('/api/auth/google/callback', async (req, reply) => {
    const query = (req.query ?? {}) as { code?: string; state?: string; error?: string };
    const secure = isGoogleOAuthSecure(req);
    const buildFrontendRedirect = (status: 'connected' | 'failed', reason?: string) => {
      const target = new URL(resolveFrontendAppUrl(req));
      target.searchParams.set('googleAuth', status);
      if (reason) target.searchParams.set('reason', reason);
      return target.toString();
    };
    if (query.error || !query.code || !query.state || !googleOAuthConfigured()) {
      reply.header('Set-Cookie', [clearGoogleStateCookie(secure), clearGoogleSessionCookie(secure)]);
      return reply.redirect(
        buildFrontendRedirect('failed', query.error ? 'access_denied' : 'missing_code')
      );
    }
    if (!matchesGoogleOAuthState(req.headers.cookie, query.state)) {
      reply.header('Set-Cookie', clearGoogleStateCookie(secure));
      return reply.redirect(buildFrontendRedirect('failed', 'state_mismatch'));
    }
    try {
      const redirectUri = resolveGoogleRedirectUri(req);
      const session = await exchangeGoogleCode(query.code, redirectUri);
      ensureGoogleUser(db, session);
      reply.header('Set-Cookie', [
        googleSessionCookie(session, secure),
        clearGoogleStateCookie(secure),
        clearLocalSessionCookie(secure),
      ]);
      return reply.redirect(buildFrontendRedirect('connected'));
    } catch {
      reply.header('Set-Cookie', clearGoogleStateCookie(secure));
      return reply.redirect(buildFrontendRedirect('failed', 'token_exchange_failed'));
    }
  });

  app.post('/api/auth/google/logout', async (req, reply) => {
    const secure = isGoogleOAuthSecure(req);
    reply.header('Set-Cookie', [
      clearGoogleSessionCookie(secure),
      clearLocalSessionCookie(secure),
    ]);
    return { signedIn: false };
  });

  app.get('/api/stations', async () => ({
    stations: BANGKOK_STATIONS,
  }));

  app.get('/api/user', async (req) => {
    const userId = activeUserId(req);
    return {
      user: getUserProfile(db, userId),
      preferences: getUserPreferences(db, getUserPreferenceId(db, userId)),
    };
  });

  app.put('/api/user/location', async (req) => {
    const body = UpdateUserLocationSchema.parse(req.body ?? {});
    const user = updateUserLocation(db, body, activeUserId(req));
    return { user };
  });

  app.put('/api/user/preferences', async (req) => {
    const userId = activeUserId(req);
    const patch = (req.body ?? {}) as Partial<{
      profileName: string;
      employmentTypes: EmploymentType[];
      minWageDaily: number;
      workDays: WorkDay[];
      maxDistanceKm: number;
      maxTravelTimeMin: number;
      preferredModes: TransportMode[];
      keywords: string[];
      autoAlertEnabled: boolean;
    }>;
    const preferences = updateUserPreferences(db, patch, getUserPreferenceId(db, userId));
    return { preferences };
  });

  app.get('/api/dashboard', async (req) => {
    const userId = activeUserId(req);
    await ensureInitialLiveSync(userId);
    const { results, user, pref } = await computeEvaluationsForCurrentUser(undefined, userId);

    // Populate job_scores & routes tables on initial read if empty
    const existingScores = (
      db.prepare('SELECT COUNT(*) as c FROM job_scores WHERE user_id = ?').get(user.id) as {
        c: number;
      }
    ).c;
    if (existingScores === 0) {
      for (const r of results) {
        persistRouteAndScore(db, r, user.id, pref.id);
      }
    }

    const matched = results.filter((r) => r.matchPassed);
    const savedCount = (
      db.prepare('SELECT COUNT(*) as c FROM saved_jobs WHERE user_id = ?').get(user.id) as {
        c: number;
      }
    ).c;
    const appliedCount = (
      db.prepare('SELECT COUNT(*) as c FROM applications WHERE user_id = ?').get(user.id) as {
        c: number;
      }
    ).c;
    const unreadCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
        .get(user.id) as { c: number }
    ).c;

    const validIncomes = matched
      .map((m) => m.netIncomeDailyThb)
      .filter((v): v is number => v !== null && v > 0);
    const avgNet =
      validIncomes.length > 0
        ? round2(validIncomes.reduce((acc, v) => acc + v, 0) / validIncomes.length)
        : 0;

    const summary: DashboardSummary = {
      totalJobs: results.length,
      matchedJobs: matched.length,
      savedJobs: savedCount,
      appliedJobs: appliedCount,
      unreadNotifications: unreadCount,
      averageNetIncomeThb: avgNet,
      activeProviders: getActiveProviders(),
    };
    const feedSync = db
      .prepare('SELECT MAX(last_synced_at) AS last_synced_at FROM job_sources WHERE is_authorized_feed = 1')
      .get() as { last_synced_at: string | null };

    return {
      summary,
      jobFeed: {
        configured:
          publicFeedsEnabled ||
          Boolean(
            process.env.AUTHORIZED_JOB_FEED_URL?.trim() &&
              isSafeExternalHttpUrl(process.env.AUTHORIZED_JOB_FEED_URL.trim()).valid
          ),
        lastSyncedAt: feedSync.last_synced_at,
        syncIntervalMinutes: Number(
          Number.isFinite(requestedInterval) ? Math.max(0, requestedInterval) : 5
        ),
      },
      user,
      preferences: pref,
      topRecommendations: results.filter((r) => r.job.scamRiskScore < 60).slice(0, 6),
      allEvaluations: results,
    };
  });

  app.get('/api/jobs', async (req) => {
    const q = (req.query ?? {}) as Record<string, string | undefined>;
    const userId = activeUserId(req);
    const pref = getUserPreferences(db, getUserPreferenceId(db, userId));

    const parsedMinWage = q.minWageDaily !== undefined ? Number(q.minWageDaily) : NaN;
    const parsedMaxDist = q.maxDistanceKm !== undefined ? Number(q.maxDistanceKm) : NaN;
    const parsedMaxTime = q.maxTravelTimeMin !== undefined ? Number(q.maxTravelTimeMin) : NaN;

    const employmentTypes: EmploymentType[] =
      q.employmentType === 'all'
        ? []
        : q.employmentType
        ? [q.employmentType as EmploymentType]
        : pref.employmentTypes;

    const workDays: WorkDay[] =
      q.workDays === 'all'
        ? []
        : q.workDays !== undefined
        ? (q.workDays.split(',').filter(Boolean) as WorkDay[])
        : pref.workDays;

    const filters: SearchFilterCriteria = {
      employmentTypes,
      minWageDaily: Number.isFinite(parsedMinWage) ? parsedMinWage : pref.minWageDaily,
      workDays,
      maxDistanceKm: Number.isFinite(parsedMaxDist) ? parsedMaxDist : pref.maxDistanceKm,
      maxTravelTimeMin: Number.isFinite(parsedMaxTime) ? parsedMaxTime : pref.maxTravelTimeMin,
      preferredModes:
        q.mode && q.mode !== 'all' ? [q.mode as TransportMode] : pref.preferredModes,
      keywords: q.keyword ? [q.keyword.trim()].filter(Boolean) : [],
    };

    const { results, origin } = await computeEvaluationsForCurrentUser(filters, userId);
    return { origin, filters, results };
  });

  app.post('/api/search/natural', async (req) => {
    const body = (req.body ?? {}) as { query?: unknown };
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const parsedFilters = parseNaturalLanguageQuery(query);
    const { results, origin } = await computeEvaluationsForCurrentUser(parsedFilters, activeUserId(req));
    return {
      query,
      origin,
      parsedFilters,
      results,
    };
  });

  app.get('/api/jobs/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { results } = await computeEvaluationsForCurrentUser(undefined, activeUserId(req));
    const found = results.find((r) => r.job.id === id);
    if (!found) {
      return reply.status(404).send({ error: 'ไม่พบประกาศงานที่ระบุ' });
    }
    return { evaluation: found };
  });

  app.get('/api/jobs/:id/routes', async (req, reply) => {
    const { id } = req.params as { id: string };
    const job = getJobById(db, id);
    if (!job) {
      return reply.status(404).send({ error: 'ไม่พบประกาศงานที่ระบุ' });
    }
    const user = getUserProfile(db, activeUserId(req));
    const origin = user.homeLocation;

    if (job.employmentType === 'online' && origin) {
      return {
        job,
        origin,
        routePlan: planOnlineJobRoute(origin),
        locationPendingReview: false,
      };
    }

    if (!origin || !job.location) {
      return {
        job,
        origin,
        routePlan: null,
        locationPendingReview: true,
        reason: !origin ? 'origin_not_set' : 'job_location_unverified',
      };
    }

    if (!origin.nearestStationCode || !job.location.nearestStationCode) {
      return {
        job,
        origin,
        routePlan: null,
        locationPendingReview: true,
        reason: 'station_unavailable',
      };
    }

    const routePlan = await planMultiModalRoutes(origin, job.location);
    return { job, origin, routePlan, locationPendingReview: false };
  });

  app.post('/api/jobs/parse-preview', async (_req, reply) =>
    reply.status(410).send({ error: 'ประกาศงานอ่านจากฟีดสดที่ได้รับอนุญาตเท่านั้น' })
  );

  app.post('/api/jobs/ingest', async (_req, reply) =>
    reply.status(410).send({ error: 'เพิ่มประกาศด้วยตนเองถูกปิดไว้ ระบบใช้ข้อมูลจากฟีดสดเท่านั้น' })
  );

  app.post('/api/jobs/import', async (req, reply) => {
    const body = ImportJobSchema.parse(req.body ?? {});
    const rawUrl = body.sourceUrl.trim();
    let rawText = body.rawText.trim();
    let hints: { titleHint?: string | null; companyHint?: string | null } | undefined;

    if (rawUrl) {
      const check = isSafeExternalHttpUrl(rawUrl);
      if (!check.valid) {
        return reply.status(400).send({ error: check.reason ?? 'URL ไม่ปลอดภัยหรือไม่ถูกต้อง' });
      }
    }

    const isFacebookUrl =
      rawUrl !== '' && /(?:^|\.)(?:facebook\.com|fb\.me)$/i.test(new URL(rawUrl).hostname);

    if (!rawText && rawUrl) {
      if (isFacebookUrl) {
        return reply.status(400).send({
          error:
            'โพสต์ในกลุ่ม Facebook ติดหน้าล็อกอิน กรุณาวางข้อความโพสต์ร่วมกับลิงก์ หรือใช้ปุ่มลัด Bookmarklet บน Chrome',
        });
      }
      const fetched = await fetchJobTextFromUrl(rawUrl);
      if (!fetched.ok || !fetched.extracted?.combinedText?.trim()) {
        return reply.status(400).send({
          error:
            fetched.platformWarning ??
            'ไม่สามารถดึงข้อความจากลิงก์นี้ได้โดยตรง กรุณาก๊อปข้อความประกาศมาวางร่วมกับลิงก์ต้นทาง',
        });
      }
      rawText = fetched.extracted.combinedText.trim();
      hints = {
        titleHint: fetched.extracted.titleHint,
        companyHint: fetched.extracted.companyHint,
      };
    }

    if (!rawText) {
      return reply.status(400).send({
        error: 'กรุณาวางข้อความประกาศงาน (และลิงก์โพสต์ต้นทางถ้ามี)',
      });
    }

    const resolvedSourceType: SourceType =
      body.sourceType ??
      (isFacebookUrl
        ? 'facebook_public_url'
        : rawUrl
        ? 'user_url'
        : 'user_text');
    const canonicalSourceUrl =
      rawUrl || `https://user-submitted.invalid/post/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const postedAt =
      body.postedAt && Number.isFinite(Date.parse(body.postedAt))
        ? new Date(body.postedAt).toISOString()
        : new Date().toISOString();

    const parsed = await parseJobPosting(rawText, hints);
    const resolvedLocation =
      parsed.employmentType === 'online'
        ? null
        : await geocodeBangkokLocation(parsed.locationText ?? rawText);

    const existing = rawUrl ? getJobBySourceUrl(db, canonicalSourceUrl) : null;
    const savedJob = existing
      ? updateParsedJobFromFeed(db, existing.id, {
          parsed,
          rawText,
          sourceUrl: canonicalSourceUrl,
          sourceType: resolvedSourceType,
          resolvedLocation,
          postedAt,
        })
      : insertParsedJob(db, {
          parsed,
          rawText,
          sourceUrl: canonicalSourceUrl,
          sourceType: resolvedSourceType,
          authorizedFeed: true,
          resolvedLocation,
          postedAt,
        });

    const userId = activeUserId(req);
    const { results, pref } = await computeEvaluationsForCurrentUser(undefined, userId);
    const evaluation = results.find((r) => r.job.id === savedJob.id) ?? null;
    if (evaluation) {
      persistRouteAndScore(db, evaluation, userId, pref.id);
    }

    return reply.status(existing ? 200 : 201).send({
      status: existing ? 'updated' : 'imported',
      job: savedJob,
      evaluation,
    });
  });

  app.post('/api/jobs/:id/save', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!getJobById(db, id)) {
      return reply.status(404).send({ error: 'ไม่พบประกาศงานที่ระบุ' });
    }
    const body = (req.body ?? {}) as { notes?: string };
    return toggleSavedJob(db, id, typeof body.notes === 'string' ? body.notes : '', activeUserId(req));
  });

  app.get('/api/tracker', async (req) => {
    const userId = activeUserId(req);
    const { results } = await computeEvaluationsForCurrentUser(undefined, userId);
    const savedJobs = results.filter((r) => r.isSaved);
    const applications = listApplicationsDetailed(db, userId);
    return { savedJobs, applications };
  });

  app.put('/api/jobs/:id/application', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!getJobById(db, id)) {
      return reply.status(404).send({ error: 'ไม่พบประกาศงานที่ระบุ' });
    }
    const body = UpdateApplicationSchema.parse(req.body ?? {});
    const application = upsertApplication(db, id, body, activeUserId(req));
    return { application };
  });

  app.get('/api/notifications', async (req) => {
    const notifications = listNotifications(db, activeUserId(req));
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return { notifications, unreadCount };
  });

  app.post('/api/notifications/read-all', async (req) => {
    const unreadCount = markAllNotificationsRead(db, activeUserId(req));
    return { unreadCount };
  });

  app.post('/api/agent/discover', async (req) => {
    const body = (req.body ?? {}) as { includePublicFeeds?: boolean };
    const includePublic =
      typeof body.includePublicFeeds === 'boolean'
        ? body.includePublicFeeds
        : publicFeedsEnabled;
    return runAgentDiscoveryScan(db, activeUserId(req), {
      includePublicFeeds: includePublic,
    });
  });

  app.get('/api/calendar/events', async (req) => ({
    events: listCalendarEvents(db, activeUserId(req)),
  }));

  app.post('/api/calendar/events', async (req, reply) => {
    const body = (req.body ?? {}) as Partial<CreateCalendarEventInput>;
    const eventType = body.eventType ?? 'work_shift';
    if (
      !body.title?.trim() ||
      !body.workDate ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.workDate) ||
      !body.startTime ||
      !/^\d{2}:\d{2}$/.test(body.startTime) ||
      !body.endTime ||
      !/^\d{2}:\d{2}$/.test(body.endTime) ||
      !['work_shift', 'interview', 'reminder'].includes(eventType)
    ) {
      return reply.status(400).send({ error: 'กรุณาระบุชื่องาน วันที่ และเวลาให้ถูกต้อง' });
    }
    const dateValid = new Date(`${body.workDate}T12:00:00+07:00`);
    const start = new Date(`${body.workDate}T${body.startTime}:00+07:00`);
    const end = new Date(`${body.workDate}T${body.endTime}:00+07:00`);
    if (
      Number.isNaN(dateValid.getTime()) ||
      dateValid.toISOString().slice(0, 10) !== body.workDate ||
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end <= start
    ) {
      return reply.status(400).send({ error: 'วันที่หรือช่วงเวลาไม่ถูกต้อง' });
    }
    if (body.jobId && !getJobById(db, body.jobId)) {
      return reply.status(404).send({ error: 'ไม่พบประกาศงานที่เลือก' });
    }

    const input: CreateCalendarEventInput = {
      jobId: body.jobId ?? null,
      title: body.title.trim(),
      eventType,
      workDate: body.workDate,
      startTime: body.startTime,
      endTime: body.endTime,
      locationText: body.locationText?.trim() ?? '',
      notes: body.notes?.trim() ?? '',
    };
    const session = getGoogleSession(req.headers.cookie);
    let googleEventId: string | null = null;
    if (session?.calendarGranted) {
      try {
        const inserted = await insertGoogleCalendarEvent(session, {
          ...input,
          locationText: input.locationText ?? '',
          notes: input.notes ?? '',
        });
        googleEventId = inserted.googleEventId;
        if (inserted.refreshedSession) {
          reply.header(
            'Set-Cookie',
            googleSessionCookie(inserted.refreshedSession, isGoogleOAuthSecure(req))
          );
        }
      } catch (error) {
        return reply.status(502).send({
          error: error instanceof Error ? error.message : 'เพิ่มกิจกรรมลง Google Calendar ไม่สำเร็จ',
        });
      }
    }
    const event = createCalendarEvent(db, input, activeUserId(req), googleEventId);
    return reply.status(201).send({
      event,
      calendarProvider: googleEventId ? 'google_calendar' : 'template',
    });
  });

  app.get('/api/calendar/events/:id/ics', async (req, reply) => {
    const { id } = req.params as { id: string };
    const userId = activeUserId(req);
    const event = getCalendarEvent(db, id, userId);
    if (!event) return reply.status(404).send({ error: 'ไม่พบวันทำงานที่ระบุ' });
    reply.header('Content-Type', 'text/calendar; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="routemind-${event.workDate}.ics"`);
    return calendarEventToIcs(event);
  });

  app.delete('/api/calendar/events/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const userId = activeUserId(req);
    const event = getCalendarEvent(db, id, userId);
    if (!event) return reply.status(404).send({ error: 'ไม่พบวันทำงานที่ระบุ' });
    if (event.googleEventId) {
      const session = getGoogleSession(req.headers.cookie);
      if (!session) {
        return reply.status(401).send({ error: 'กรุณาเชื่อม Google Calendar อีกครั้งก่อนลบกิจกรรม' });
      }
      try {
        const deleted = await deleteGoogleCalendarEvent(session, event.googleEventId);
        if (deleted.refreshedSession) {
          reply.header(
            'Set-Cookie',
            googleSessionCookie(deleted.refreshedSession, isGoogleOAuthSecure(req))
          );
        }
      } catch (error) {
        return reply.status(502).send({
          error: error instanceof Error ? error.message : 'ลบกิจกรรมจาก Google Calendar ไม่สำเร็จ',
        });
      }
    }
    removeCalendarEvent(db, id, userId);
    return { deleted: true };
  });

  return app;
}

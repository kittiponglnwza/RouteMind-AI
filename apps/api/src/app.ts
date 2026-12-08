import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { ZodError } from 'zod';
import {
  type DashboardSummary,
  type EmploymentType,
  IngestJobInputSchema,
  type TransportMode,
  UpdateApplicationSchema,
  UpdateUserLocationSchema,
  type WorkDay,
  round2,
} from '@routemind/shared';
import { createDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { BANGKOK_STATIONS } from './modules/geolocation/geocoder.js';
import { checkDuplicateJob, parseJobPosting } from './modules/ai-parser/parser.js';
import { fetchJobTextFromUrl } from './modules/discovery/url-fetcher.js';
import { runAgentDiscoveryScan } from './modules/discovery/auto-agent.js';
import {
  type SearchFilterCriteria,
  evaluateAndRankJobs,
  parseNaturalLanguageQuery,
} from './modules/matching-ranking/evaluator.js';
import { planMultiModalRoutes, planOnlineJobRoute } from './modules/routes/route-planner.js';
import {
  createNotificationForMatch,
  getApplicationStatusMap,
  getJobById,
  getSavedJobIds,
  getSourceReliabilityMap,
  getUserPreferences,
  getUserProfile,
  insertParsedJob,
  listAllJobs,
  listApplicationsDetailed,
  listNotifications,
  markAllNotificationsRead,
  persistRouteAndScore,
  toggleSavedJob,
  updateUserLocation,
  updateUserPreferences,
  upsertApplication,
} from './modules/jobs/repository.js';

export interface BuildAppOptions {
  dbPath?: string;
}

const DEFAULT_FALLBACK_ORIGIN = {
  id: 'loc-victory',
  label: 'อนุสาวรีย์ชัยสมรภูมิ (BTS Victory Monument)',
  addressText: 'อนุสาวรีย์ชัยสมรภูมิ',
  district: 'ราชเทวี',
  province: 'กรุงเทพมหานคร',
  latitude: 13.7628,
  longitude: 100.5371,
  geocodeConfidence: 'exact' as const,
  nearestStationCode: 'BTS-N3',
};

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
  await app.register(cors, { origin: true });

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

  // Optional background AI Agent discovery interval when AGENT_SCAN_INTERVAL_MINUTES is set
  let agentTimer: ReturnType<typeof setInterval> | null = null;
  const intervalMin = Number(process.env.AGENT_SCAN_INTERVAL_MINUTES ?? 0);
  if (Number.isFinite(intervalMin) && intervalMin > 0 && dbPath !== ':memory:') {
    agentTimer = setInterval(() => {
      void runAgentDiscoveryScan(db).catch(() => {});
    }, intervalMin * 60 * 1000);
  }

  app.addHook('onClose', async () => {
    if (agentTimer) clearInterval(agentTimer);
    db.close();
  });

  function getActiveProviders(): DashboardSummary['activeProviders'] {
    return {
      ai: process.env.GEMINI_API_KEY?.trim() ? 'gemini_structured' : 'thai_nlp_heuristic',
      maps: process.env.GOOGLE_MAPS_API_KEY?.trim()
        ? 'google_routes_api'
        : 'bangkok_transit_engine',
      database: 'sqlite_local',
    };
  }

  async function computeEvaluationsForCurrentUser(overrideFilters?: SearchFilterCriteria) {
    const user = getUserProfile(db);
    const pref = getUserPreferences(db);
    const jobs = listAllJobs(db);
    const sourceScores = getSourceReliabilityMap(db);
    const savedIds = getSavedJobIds(db);
    const appMap = getApplicationStatusMap(db);

    const origin = user.homeLocation ?? DEFAULT_FALLBACK_ORIGIN;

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

  app.get('/api/stations', async () => ({
    stations: BANGKOK_STATIONS,
  }));

  app.get('/api/user', async () => ({
    user: getUserProfile(db),
    preferences: getUserPreferences(db),
  }));

  app.put('/api/user/location', async (req) => {
    const body = UpdateUserLocationSchema.parse(req.body ?? {});
    const user = updateUserLocation(db, body);
    return { user };
  });

  app.put('/api/user/preferences', async (req) => {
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
    const preferences = updateUserPreferences(db, patch);
    return { preferences };
  });

  app.get('/api/dashboard', async () => {
    const { results, user, pref } = await computeEvaluationsForCurrentUser();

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

    return {
      summary,
      user,
      preferences: pref,
      topRecommendations: results.filter((r) => r.job.scamRiskScore < 60).slice(0, 6),
      allEvaluations: results,
    };
  });

  app.get('/api/jobs', async (req) => {
    const q = (req.query ?? {}) as Record<string, string | undefined>;
    const pref = getUserPreferences(db);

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

    const { results, origin } = await computeEvaluationsForCurrentUser(filters);
    return { origin, filters, results };
  });

  app.post('/api/search/natural', async (req) => {
    const body = (req.body ?? {}) as { query?: unknown };
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const parsedFilters = parseNaturalLanguageQuery(query);
    const { results, origin } = await computeEvaluationsForCurrentUser(parsedFilters);
    return {
      query,
      origin,
      parsedFilters,
      results,
    };
  });

  app.get('/api/jobs/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { results } = await computeEvaluationsForCurrentUser();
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
    const user = getUserProfile(db);
    const origin = user.homeLocation ?? DEFAULT_FALLBACK_ORIGIN;

    if (job.employmentType === 'online') {
      return {
        job,
        origin,
        routePlan: planOnlineJobRoute(origin),
        locationPendingReview: false,
      };
    }

    if (!job.location) {
      return {
        job,
        origin,
        routePlan: null,
        locationPendingReview: true,
      };
    }

    const routePlan = await planMultiModalRoutes(origin, job.location);
    return { job, origin, routePlan, locationPendingReview: false };
  });

  app.post('/api/jobs/parse-preview', async (req) => {
    const input = IngestJobInputSchema.parse(req.body ?? {});
    let combinedText = input.rawText.trim();
    let hints: { titleHint?: string | null; companyHint?: string | null } = {};
    let platformWarning: string | null = null;

    if (input.sourceUrl) {
      const fetched = await fetchJobTextFromUrl(input.sourceUrl);
      platformWarning = fetched.platformWarning;
      if (fetched.extracted) {
        hints = fetched.extracted;
        if (!combinedText) {
          combinedText = fetched.extracted.combinedText;
        }
      }
    }

    const parsed = await parseJobPosting(combinedText, hints);
    const existing = listAllJobs(db);
    const duplicateCheck = checkDuplicateJob(
      {
        sourceUrl: input.sourceUrl,
        title: parsed.title,
        companyName: parsed.companyName,
        locationText: parsed.locationText,
        wageAmount: parsed.wageAmount,
        rawText: combinedText,
      },
      existing
    );

    return {
      parsed,
      duplicateCheck,
      platformWarning,
    };
  });

  app.post('/api/jobs/ingest', async (req, reply) => {
    const input = IngestJobInputSchema.parse(req.body ?? {});
    let combinedText = input.rawText.trim();
    let hints: { titleHint?: string | null; companyHint?: string | null } = {};
    let platformWarning: string | null = null;

    if (input.sourceUrl && !combinedText) {
      const fetched = await fetchJobTextFromUrl(input.sourceUrl);
      platformWarning = fetched.platformWarning;
      if (fetched.extracted?.combinedText) {
        hints = fetched.extracted;
        combinedText = fetched.extracted.combinedText;
      }
    }

    if (!combinedText) {
      return reply.status(400).send({
        error:
          platformWarning ??
          'กรุณาระบุข้อความประกาศงานหรือ URL ที่สามารถอ่านข้อมูลสาธารณะได้',
      });
    }

    const fullTextHash = crypto.createHash('sha256').update(combinedText).digest('hex').slice(0, 32);
    const effectiveUrl =
      input.sourceUrl?.trim() ||
      `https://submitted.routemind.ai/text/${fullTextHash}`;

    const parsed = await parseJobPosting(combinedText, hints);
    const existing = listAllJobs(db);
    const dup = checkDuplicateJob(
      {
        sourceUrl: effectiveUrl,
        title: parsed.title,
        companyName: parsed.companyName,
        locationText: parsed.locationText,
        wageAmount: parsed.wageAmount,
        rawText: combinedText,
      },
      existing
    );

    if (dup.isDuplicate) {
      return reply.status(409).send({
        isDuplicate: true,
        duplicateOfJobId: dup.duplicateOfJobId,
        similarity: dup.similarity,
        reason: dup.reason,
      });
    }

    const inserted = insertParsedJob(db, {
      parsed,
      rawText: combinedText,
      sourceUrl: effectiveUrl,
      sourceType: input.sourceType,
    });

    // Evaluate against full pool so totalWeightedScore is 100% consistent with /api/dashboard
    const { results, user, pref } = await computeEvaluationsForCurrentUser();
    const evaluation = results.find((r) => r.job.id === inserted.id)!;

    persistRouteAndScore(db, evaluation, user.id, pref.id);

    let notificationCreated = false;
    if (pref.autoAlertEnabled && evaluation.matchPassed) {
      createNotificationForMatch(db, evaluation, user.id, pref.id);
      notificationCreated = true;
    }

    return reply.status(201).send({
      evaluation,
      notificationCreated,
      platformWarning,
    });
  });

  app.post('/api/jobs/:id/save', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!getJobById(db, id)) {
      return reply.status(404).send({ error: 'ไม่พบประกาศงานที่ระบุ' });
    }
    const body = (req.body ?? {}) as { notes?: string };
    return toggleSavedJob(db, id, typeof body.notes === 'string' ? body.notes : '');
  });

  app.get('/api/tracker', async () => {
    const { results } = await computeEvaluationsForCurrentUser();
    const savedJobs = results.filter((r) => r.isSaved);
    const applications = listApplicationsDetailed(db);
    return { savedJobs, applications };
  });

  app.put('/api/jobs/:id/application', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!getJobById(db, id)) {
      return reply.status(404).send({ error: 'ไม่พบประกาศงานที่ระบุ' });
    }
    const body = UpdateApplicationSchema.parse(req.body ?? {});
    const application = upsertApplication(db, id, body);
    return { application };
  });

  app.get('/api/notifications', async () => {
    const notifications = listNotifications(db);
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return { notifications, unreadCount };
  });

  app.post('/api/notifications/read-all', async () => {
    const unreadCount = markAllNotificationsRead(db);
    return { unreadCount };
  });

  app.post('/api/agent/discover', async () => {
    return runAgentDiscoveryScan(db);
  });

  return app;
}

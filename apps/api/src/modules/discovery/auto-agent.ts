import type { DatabaseSync } from '../../db/database.js';
import { type SourceType, isSafeExternalHttpUrl } from '@routemind/shared';
import { checkDuplicateJob, parseJobPosting } from '../ai-parser/parser.js';
import { geocodeBangkokLocation } from '../geolocation/google-geocoder.js';
import { evaluateAndRankJobs } from '../matching-ranking/evaluator.js';
import {
  createNotificationForMatch,
  getApplicationStatusMap,
  getSavedJobIds,
  getSourceReliabilityMap,
  getUserPreferences,
  getUserPreferenceId,
  getUserProfile,
  insertParsedJob,
  getJobBySourceUrl,
  listAllJobs,
  persistRouteAndScore,
  updateParsedJobFromFeed,
} from '../jobs/repository.js';

interface AuthorizedFeedPost {
  sourceUrl: string;
  sourceType: SourceType;
  rawText: string;
  postedAt?: string | null;
}

export async function runAgentDiscoveryScan(db: DatabaseSync, userId = 'user-default'): Promise<{
  scannedCount: number;
  discoveredCount: number;
  skippedDuplicates: number;
  refreshedCount: number;
  notificationsCreated: number;
  newJobIds: string[];
  feedConfigured: boolean;
  message: string;
}> {
  const existing = listAllJobs(db);
  const user = getUserProfile(db, userId);
  const pref = getUserPreferences(db, getUserPreferenceId(db, userId));
  const sourceScores = getSourceReliabilityMap(db);
  const savedIds = getSavedJobIds(db, userId);
  const appMap = getApplicationStatusMap(db, userId);

  let discoveredCount = 0;
  let refreshedCount = 0;
  let skippedDuplicates = 0;
  let notificationsCreated = 0;
  const newJobIds: string[] = [];

  let feedPosts: AuthorizedFeedPost[] = [];
  const externalFeedUrl = process.env.AUTHORIZED_JOB_FEED_URL?.trim();
  const feedUrlValid = Boolean(externalFeedUrl && isSafeExternalHttpUrl(externalFeedUrl).valid);
  if (externalFeedUrl && feedUrlValid) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(externalFeedUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const payload = (await res.json()) as unknown;
        const items = Array.isArray(payload)
          ? payload
          : payload && typeof payload === 'object' && Array.isArray((payload as { items?: unknown }).items)
            ? (payload as { items: unknown[] }).items
            : [];
        if (Array.isArray(items)) {
          const allowedTypes: SourceType[] = [
            'facebook_page', 'facebook_public_url', 'job_website',
            'company_website', 'user_url',
          ];
          feedPosts = items.filter((item): item is AuthorizedFeedPost => {
            if (!item || typeof item !== 'object') return false;
            const entry = item as Partial<AuthorizedFeedPost>;
            if (typeof entry.rawText !== 'string' || !entry.rawText.trim() || typeof entry.sourceUrl !== 'string') return false;
            if (!entry.sourceType || !allowedTypes.includes(entry.sourceType)) return false;
            const sourceCheck = isSafeExternalHttpUrl(entry.sourceUrl);
            if (!sourceCheck.valid || /\.(?:example|invalid)$/i.test(new URL(entry.sourceUrl).hostname)) return false;
            return true;
          }).map((entry) => ({
            ...entry,
            postedAt:
              typeof (entry as AuthorizedFeedPost).postedAt === 'string' &&
              Number.isFinite(Date.parse((entry as AuthorizedFeedPost).postedAt!))
                ? new Date((entry as AuthorizedFeedPost).postedAt!).toISOString()
                : null,
          }));
        }
      }
    } catch {
      // Do not replace a failed live source with fabricated sample listings.
    }
  }

  if (!externalFeedUrl || !feedUrlValid) {
    return {
      scannedCount: 0,
      discoveredCount: 0,
      refreshedCount: 0,
      skippedDuplicates: 0,
      notificationsCreated: 0,
      newJobIds: [],
      feedConfigured: feedUrlValid,
      message: externalFeedUrl
        ? 'URL ฟีดงานไม่ถูกต้องหรือเข้าถึงไม่ได้ ระบบไม่ได้เพิ่มประกาศ'
        : 'ยังไม่ได้ตั้งค่าแหล่งฟีดงานที่ได้รับอนุญาต',
    };
  }

  if (feedPosts.length === 0) {
    return {
      scannedCount: 0,
      discoveredCount: 0,
      refreshedCount: 0,
      skippedDuplicates: 0,
      notificationsCreated: 0,
      newJobIds: [],
      feedConfigured: true,
      message: 'ตรวจฟีดแล้ว แต่ไม่มีประกาศที่อ่านได้ ระบบไม่ได้เพิ่มข้อมูลตัวอย่าง',
    };
  }

  for (const item of feedPosts) {
    const parsed = await parseJobPosting(item.rawText);
    const resolvedLocation = await geocodeBangkokLocation(parsed.locationText ?? item.rawText);
    const sameSource = getJobBySourceUrl(db, item.sourceUrl);
    if (sameSource) {
      const refreshed = updateParsedJobFromFeed(db, sameSource.id, {
        parsed,
        rawText: item.rawText,
        sourceUrl: item.sourceUrl,
        sourceType: item.sourceType,
        resolvedLocation,
        postedAt: item.postedAt,
      });
      const existingIndex = existing.findIndex((job) => job.id === refreshed.id);
      if (existingIndex >= 0) existing[existingIndex] = refreshed;
      else existing.push(refreshed);
      refreshedCount++;
      continue;
    }

    const dup = checkDuplicateJob(
      {
        sourceUrl: item.sourceUrl,
        title: parsed.title,
        companyName: parsed.companyName,
        locationText: parsed.locationText,
        wageAmount: parsed.wageAmount,
        rawText: item.rawText,
      },
      existing
    );

    if (dup.isDuplicate) {
      skippedDuplicates++;
      continue;
    }

    const inserted = insertParsedJob(db, {
      parsed,
      rawText: item.rawText,
      sourceUrl: item.sourceUrl,
      sourceType: item.sourceType,
      authorizedFeed: true,
      resolvedLocation,
      postedAt: item.postedAt,
    });
    existing.push(inserted);
    newJobIds.push(inserted.id);
    discoveredCount++;
  }

  if (newJobIds.length > 0 && user.homeLocation) {
    const allEvaluated = await evaluateAndRankJobs({
      jobs: existing,
      origin: user.homeLocation,
      filters: {
        employmentTypes: pref.employmentTypes,
        minWageDaily: pref.minWageDaily,
        workDays: pref.workDays,
        maxDistanceKm: pref.maxDistanceKm,
        maxTravelTimeMin: pref.maxTravelTimeMin,
        preferredModes: pref.preferredModes,
        keywords: [],
      },
      sourceReliabilityMap: sourceScores,
      savedJobIds: savedIds,
      applicationMap: appMap,
    });

    for (const newId of newJobIds) {
      const evalItem = allEvaluated.find((e) => e.job.id === newId);
      if (evalItem) {
        persistRouteAndScore(db, evalItem, user.id, pref.id);
        if (pref.autoAlertEnabled && evalItem.matchPassed) {
          createNotificationForMatch(db, evalItem, user.id, pref.id);
          notificationsCreated++;
        }
      }
    }
  }

  db.prepare("UPDATE job_sources SET last_synced_at = ? WHERE is_authorized_feed = 1").run(
    new Date().toISOString()
  );

  return {
    scannedCount: feedPosts.length,
    discoveredCount,
    skippedDuplicates,
    refreshedCount,
    notificationsCreated,
    newJobIds,
    feedConfigured: true,
    message: `ตรวจฟีดล่าสุด ${feedPosts.length} รายการ เพิ่ม ${discoveredCount} และอัปเดต ${refreshedCount} รายการ`,
  };
}

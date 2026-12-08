import type { DatabaseSync } from '../../db/database.js';
import { type SourceType, isSafeExternalHttpUrl } from '@routemind/shared';
import { checkDuplicateJob, parseJobPosting } from '../ai-parser/parser.js';
import { evaluateAndRankJobs } from '../matching-ranking/evaluator.js';
import {
  createNotificationForMatch,
  getApplicationStatusMap,
  getSavedJobIds,
  getSourceReliabilityMap,
  getUserPreferences,
  getUserProfile,
  insertParsedJob,
  listAllJobs,
  persistRouteAndScore,
} from '../jobs/repository.js';

interface AuthorizedFeedPost {
  sourceUrl: string;
  sourceType: SourceType;
  rawText: string;
}

const AUTHORIZED_AGENT_DISCOVERY_FEED: AuthorizedFeedPost[] = [
  {
    sourceUrl: 'https://careers.bangkokretail.example/feed/siam-event-ambassador-2026',
    sourceType: 'company_website',
    rawText:
      'บริษัท Siam Exhibition รับสตาฟต้อนรับงานนิทรรศการ พาร์ตไทม์ สยามพารากอน ติด BTS สยาม ค่าแรงวันละ 620 บาท ทำงานเสาร์-อาทิตย์ 10:00-19:00 ไม่จำกัดประสบการณ์ โทร 02-777-8811',
  },
  {
    sourceUrl: 'https://jobs.thaiparttime-portal.example/feed/sanampao-cafe-helper-2026',
    sourceType: 'job_website',
    rawText:
      'ร้าน Bean & Bloom รับบาริสต้าพาร์ตไทม์ ติด BTS สนามเป้า ค่าแรง 540 บาทต่อวัน ทำงานวันเสาร์และวันอาทิตย์ 08:30-17:30 ไม่ต้องมีประสบการณ์ LINE: @beanbloom',
  },
  {
    sourceUrl: 'https://facebook.com/bkktransitjobs.example/posts/feed-chidlom-tutor-2026',
    sourceType: 'facebook_page',
    rawText:
      'สถาบันภาษา Chidlom Academy รับผู้ช่วยจัดตารางเรียน พาร์ตไทม์ ติด BTS ชิดลม ค่าแรงวันละ 560 บาท ทำงานเสาร์อาทิตย์ 09:00-18:00 ติดต่อ hr@chidlomacademy.example',
  },
];

export async function runAgentDiscoveryScan(db: DatabaseSync): Promise<{
  scannedCount: number;
  discoveredCount: number;
  skippedDuplicates: number;
  notificationsCreated: number;
  newJobIds: string[];
}> {
  const existing = listAllJobs(db);
  const user = getUserProfile(db);
  const pref = getUserPreferences(db);
  const sourceScores = getSourceReliabilityMap(db);
  const savedIds = getSavedJobIds(db);
  const appMap = getApplicationStatusMap(db);

  let discoveredCount = 0;
  let skippedDuplicates = 0;
  let notificationsCreated = 0;
  const newJobIds: string[] = [];

  let feedPosts: AuthorizedFeedPost[] = [...AUTHORIZED_AGENT_DISCOVERY_FEED];
  const externalFeedUrl = process.env.AUTHORIZED_JOB_FEED_URL?.trim();
  if (externalFeedUrl && isSafeExternalHttpUrl(externalFeedUrl).valid) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(externalFeedUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const items = (await res.json()) as AuthorizedFeedPost[];
        if (Array.isArray(items)) {
          feedPosts = [...feedPosts, ...items.filter((x) => x && typeof x.rawText === 'string')];
        }
      }
    } catch {
      // Keep built-in authorized feed items on external network error
    }
  }

  for (const item of feedPosts) {
    const parsed = await parseJobPosting(item.rawText);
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
    notificationsCreated,
    newJobIds,
  };
}

import crypto from 'node:crypto';
import type { DatabaseSync } from '../../db/database.js';
import type {
  ApplicationStatus,
  JobEvaluationResult,
  JobRecord,
  LocationPoint,
  NotificationRecord,
  ParsedJobDraft,
  SourceType,
  UserPreferenceRecord,
  UserProfileRecord,
} from '@routemind/shared';
import { computeContentFingerprint, normalizeJobUrlHash } from '../ai-parser/parser.js';
import { findNearestStation, resolveBangkokLocation } from '../geolocation/geocoder.js';

export const DEFAULT_USER_ID = 'user-default';
export const DEFAULT_PREF_ID = 'pref-default';

export function ensureGoogleUser(
  db: DatabaseSync,
  identity: { sub: string; email: string; name: string }
): { id: string; preferenceId: string } {
  let user = db
    .prepare('SELECT id FROM users WHERE google_sub = ?')
    .get(identity.sub) as { id: string } | undefined;

  if (!user) {
    const byEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(identity.email) as
      | { id: string }
      | undefined;
    if (byEmail) {
      user = byEmail;
      db.prepare('UPDATE users SET google_sub = ?, display_name = ? WHERE id = ?').run(
        identity.sub,
        identity.name,
        user.id
      );
    } else {
      const id = `user-google-${crypto.createHash('sha256').update(identity.sub).digest('hex').slice(0, 24)}`;
      db.prepare(`
        INSERT INTO users (id, email, display_name, google_sub, home_location_id, gps_consent_granted)
        VALUES (?, ?, ?, ?, NULL, 0)
      `).run(id, identity.email, identity.name, identity.sub);
      user = { id };
    }
  } else {
    db.prepare('UPDATE users SET email = ?, display_name = ? WHERE id = ?').run(
      identity.email,
      identity.name,
      user.id
    );
  }

  const existingPreference = db
    .prepare('SELECT id FROM user_preferences WHERE user_id = ? LIMIT 1')
    .get(user.id) as { id: string } | undefined;
  if (existingPreference) return { id: user.id, preferenceId: existingPreference.id };

  const preferenceId = `pref-google-${crypto.createHash('sha256').update(identity.sub).digest('hex').slice(0, 24)}`;
  db.prepare(`
    INSERT INTO user_preferences
      (id, user_id, profile_name, employment_types_json, min_wage_daily,
       work_days_json, max_distance_km, max_travel_time_min,
       preferred_modes_json, experience_level, keywords_json, auto_alert_enabled)
    VALUES (?, ?, 'งานที่สนใจ', '["part_time","full_time","online","freelance"]',
      0, '[]', 15, 60, '["bts","mrt","bus","walk","grab"]', 'any', '[]', 0)
  `).run(preferenceId, user.id);
  return { id: user.id, preferenceId };
}

export function getUserPreferenceId(db: DatabaseSync, userId = DEFAULT_USER_ID): string {
  const row = db
    .prepare('SELECT id FROM user_preferences WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
    .get(userId) as { id: string } | undefined;
  if (!row) throw new Error(`Preferences for user ${userId} not found`);
  return row.id;
}

function mapLocationRow(row: Record<string, unknown> | undefined): LocationPoint | null {
  if (!row) return null;
  return {
    id: String(row.id),
    label: String(row.label),
    addressText: row.address_text ? String(row.address_text) : null,
    district: row.district ? String(row.district) : null,
    province: String(row.province ?? 'กรุงเทพมหานคร'),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    geocodeConfidence: (row.geocode_confidence as LocationPoint['geocodeConfidence']) ?? 'exact',
    nearestStationCode: row.nearest_station_code ? String(row.nearest_station_code) : null,
  };
}

export function getUserProfile(db: DatabaseSync, userId = DEFAULT_USER_ID): UserProfileRecord {
  const row = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) {
    throw new Error(`User ${userId} not found`);
  }
  const locRow = row.home_location_id
    ? (db
        .prepare('SELECT * FROM locations WHERE id = ?')
        .get(String(row.home_location_id)) as Record<string, unknown> | undefined)
    : undefined;

  return {
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    homeLocation: mapLocationRow(locRow),
    gpsConsentGranted: Boolean(row.gps_consent_granted),
    gpsConsentAt: row.gps_consent_at ? String(row.gps_consent_at) : null,
  };
}

export function updateUserLocation(
  db: DatabaseSync,
  input: {
    label: string;
    latitude: number;
    longitude: number;
    district?: string | null;
    gpsConsentGranted: boolean;
  },
  userId = DEFAULT_USER_ID
): UserProfileRecord {
  const nearest = findNearestStation(input.latitude, input.longitude);
  const nearestCode = nearest.distanceKm <= 20 ? nearest.station.code : null;
  const locId = `loc-user-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO locations (id, label, address_text, district, province, latitude, longitude, geocode_confidence, nearest_station_code, created_at)
     VALUES (?, ?, ?, ?, 'กรุงเทพมหานคร', ?, ?, 'exact', ?, ?)`
  ).run(
    locId,
    input.label,
    input.label,
    input.district ?? nearest.station.district,
    input.latitude,
    input.longitude,
    nearestCode,
    now
  );

  db.prepare(
    `UPDATE users
     SET home_location_id = ?,
         gps_consent_granted = ?,
         gps_consent_at = ?
     WHERE id = ?`
  ).run(locId, input.gpsConsentGranted ? 1 : 0, input.gpsConsentGranted ? now : null, userId);

  return getUserProfile(db, userId);
}

export function getUserPreferences(
  db: DatabaseSync,
  prefId = DEFAULT_PREF_ID
): UserPreferenceRecord {
  const row = db
    .prepare('SELECT * FROM user_preferences WHERE id = ?')
    .get(prefId) as Record<string, unknown> | undefined;
  if (!row) {
    throw new Error(`Preference ${prefId} not found`);
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    profileName: String(row.profile_name),
    employmentTypes: JSON.parse(String(row.employment_types_json)),
    minWageDaily: Number(row.min_wage_daily),
    workDays: JSON.parse(String(row.work_days_json)),
    maxDistanceKm: Number(row.max_distance_km),
    maxTravelTimeMin: Number(row.max_travel_time_min),
    preferredModes: JSON.parse(String(row.preferred_modes_json)),
    experienceLevel: String(row.experience_level),
    keywords: JSON.parse(String(row.keywords_json)),
    autoAlertEnabled: Boolean(row.auto_alert_enabled),
    updatedAt: String(row.updated_at),
  };
}

export function updateUserPreferences(
  db: DatabaseSync,
  patch: Partial<Omit<UserPreferenceRecord, 'id' | 'userId' | 'updatedAt'>>,
  prefId = DEFAULT_PREF_ID
): UserPreferenceRecord {
  const cur = getUserPreferences(db, prefId);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE user_preferences
     SET profile_name = ?,
         employment_types_json = ?,
         min_wage_daily = ?,
         work_days_json = ?,
         max_distance_km = ?,
         max_travel_time_min = ?,
         preferred_modes_json = ?,
         experience_level = ?,
         keywords_json = ?,
         auto_alert_enabled = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(
    patch.profileName ?? cur.profileName,
    JSON.stringify(patch.employmentTypes ?? cur.employmentTypes),
    patch.minWageDaily ?? cur.minWageDaily,
    JSON.stringify(patch.workDays ?? cur.workDays),
    patch.maxDistanceKm ?? cur.maxDistanceKm,
    patch.maxTravelTimeMin ?? cur.maxTravelTimeMin,
    JSON.stringify(patch.preferredModes ?? cur.preferredModes),
    patch.experienceLevel ?? cur.experienceLevel,
    JSON.stringify(patch.keywords ?? cur.keywords),
    (patch.autoAlertEnabled ?? cur.autoAlertEnabled) ? 1 : 0,
    now,
    prefId
  );

  return getUserPreferences(db, prefId);
}

export function getSourceReliabilityMap(db: DatabaseSync): Map<string, number> {
  const rows = db.prepare('SELECT id, reliability_base_score FROM job_sources').all() as Array<{
    id: string;
    reliability_base_score: number;
  }>;
  return new Map(rows.map((r) => [r.id, Number(r.reliability_base_score)]));
}

export function listAllJobs(db: DatabaseSync): JobRecord[] {
  const rows = db
    .prepare(
      `SELECT j.*, s.name AS source_name, s.source_type AS source_type,
              l.id AS loc_id, l.label AS loc_label, l.address_text AS loc_addr,
              l.district AS loc_district, l.province AS loc_province,
              l.latitude AS loc_lat, l.longitude AS loc_lng,
              l.geocode_confidence AS loc_conf, l.nearest_station_code AS loc_station
       FROM jobs j
       JOIN job_sources s ON s.id = j.source_id
       LEFT JOIN locations l ON l.id = j.location_id
       WHERE s.is_authorized_feed = 1
         AND j.feed_last_seen_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-24 hours')
       ORDER BY j.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map(mapJobRow);
}

export function getJobById(db: DatabaseSync, jobId: string): JobRecord | null {
  const row = db
    .prepare(
      `SELECT j.*, s.name AS source_name, s.source_type AS source_type,
              l.id AS loc_id, l.label AS loc_label, l.address_text AS loc_addr,
              l.district AS loc_district, l.province AS loc_province,
              l.latitude AS loc_lat, l.longitude AS loc_lng,
              l.geocode_confidence AS loc_conf, l.nearest_station_code AS loc_station
       FROM jobs j
       JOIN job_sources s ON s.id = j.source_id
       LEFT JOIN locations l ON l.id = j.location_id
       WHERE j.id = ?`
    )
    .get(jobId) as Record<string, unknown> | undefined;

  return row ? mapJobRow(row) : null;
}

export function getJobBySourceUrl(db: DatabaseSync, sourceUrl: string): JobRecord | null {
  const row = db
    .prepare('SELECT id FROM jobs WHERE normalized_url_hash = ?')
    .get(normalizeJobUrlHash(sourceUrl)) as { id: string } | undefined;
  return row ? getJobById(db, row.id) : null;
}

function mapJobRow(row: Record<string, unknown>): JobRecord {
  const location: LocationPoint | null = row.loc_id
    ? {
        id: String(row.loc_id),
        label: String(row.loc_label),
        addressText: row.loc_addr ? String(row.loc_addr) : null,
        district: row.loc_district ? String(row.loc_district) : null,
        province: String(row.loc_province ?? 'กรุงเทพมหานคร'),
        latitude: Number(row.loc_lat),
        longitude: Number(row.loc_lng),
        geocodeConfidence: (row.loc_conf as LocationPoint['geocodeConfidence']) ?? 'exact',
        nearestStationCode: row.loc_station ? String(row.loc_station) : null,
      }
    : null;

  return {
    id: String(row.id),
    sourceId: String(row.source_id),
    sourceName: row.source_name ? String(row.source_name) : undefined,
    sourceType: row.source_type ? (String(row.source_type) as SourceType) : undefined,
    sourceUrl: String(row.source_url),
    normalizedUrlHash: String(row.normalized_url_hash),
    contentFingerprint: String(row.content_fingerprint),
    title: String(row.title),
    companyName: row.company_name ? String(row.company_name) : null,
    description: String(row.description),
    rawText: String(row.raw_text),
    employmentType: String(row.employment_type) as JobRecord['employmentType'],
    wageAmount: row.wage_amount !== null && row.wage_amount !== undefined ? Number(row.wage_amount) : null,
    wageUnit: row.wage_unit ? (String(row.wage_unit) as JobRecord['wageUnit']) : null,
    normalizedDailyWage:
      row.normalized_daily_wage !== null && row.normalized_daily_wage !== undefined
        ? Number(row.normalized_daily_wage)
        : null,
    workingHoursPerDay:
      row.working_hours_per_day !== null && row.working_hours_per_day !== undefined
        ? Number(row.working_hours_per_day)
        : null,
    workDays: JSON.parse(String(row.work_days_json ?? '[]')),
    workScheduleText: row.work_schedule_text ? String(row.work_schedule_text) : null,
    locationId: row.location_id ? String(row.location_id) : null,
    locationText: row.location_text ? String(row.location_text) : null,
    location,
    qualifications: JSON.parse(String(row.qualifications_json ?? '[]')),
    experienceRequired: row.experience_required ? String(row.experience_required) : null,
    contactChannels: JSON.parse(String(row.contact_channels_json ?? '[]')),
    missingFields: JSON.parse(String(row.missing_fields_json ?? '[]')),
    ambiguousFields: JSON.parse(String(row.ambiguous_fields_json ?? '[]')),
    scamRiskScore: Number(row.scam_risk_score ?? 0),
    scamFlags: JSON.parse(String(row.scam_flags_json ?? '[]')),
    verificationStatus: String(row.verification_status) as JobRecord['verificationStatus'],
    postedAt: row.posted_at ? String(row.posted_at) : null,
    createdAt: String(row.created_at),
  };
}

function ensureSourceForType(
  db: DatabaseSync,
  sourceType: SourceType,
  sourceUrl: string,
  authorizedFeed = false
): string {
  let sourceOrigin = 'https://user-submitted.invalid';
  try {
    sourceOrigin = new URL(sourceUrl).origin;
  } catch {
    // Keep non-URL text submissions explicitly marked as user-provided.
  }
  const existing = db
    .prepare('SELECT id FROM job_sources WHERE source_type = ? AND base_url = ? LIMIT 1')
    .get(sourceType, sourceOrigin) as { id: string } | undefined;
  if (existing) {
    if (authorizedFeed) {
      db.prepare('UPDATE job_sources SET is_authorized_feed = 1, last_synced_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        existing.id
      );
    }
    return existing.id;
  }

  const id = `src-${sourceType}-${crypto.randomUUID().slice(0, 6)}`;
  const scoreMap: Record<SourceType, number> = {
    company_website: 95,
    job_website: 90,
    facebook_page: 82,
    facebook_public_url: 72,
    user_url: 70,
    user_text: 65,
  };
  const friendlyName =
    sourceType === 'user_text'
      ? 'ข้อความที่ผู้ใช้เพิ่ม'
      : sourceType === 'facebook_public_url' || sourceType === 'facebook_page'
      ? sourceUrl.includes('/groups/')
        ? 'กลุ่ม Facebook'
        : 'Facebook'
      : new URL(sourceOrigin).hostname.replace(/^www\./, '');
  db.prepare(
    `INSERT INTO job_sources (id, source_type, name, base_url, reliability_base_score, is_authorized_feed, last_synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    sourceType,
    friendlyName,
    sourceOrigin,
    scoreMap[sourceType] ?? 70,
    authorizedFeed ? 1 : 0,
    authorizedFeed ? new Date().toISOString() : null
  );
  return id;
}

export function insertParsedJob(
  db: DatabaseSync,
  params: {
    parsed: ParsedJobDraft;
    rawText: string;
    sourceUrl: string;
    sourceType: SourceType;
    authorizedFeed?: boolean;
    resolvedLocation?: LocationPoint | null;
    postedAt?: string | null;
  }
): JobRecord {
  const { parsed, rawText, sourceUrl, sourceType } = params;
  const sourceId = ensureSourceForType(db, sourceType, sourceUrl, params.authorizedFeed ?? false);
  const now = new Date().toISOString();
  const jobId = `job-${crypto.randomUUID().slice(0, 8)}`;

  let locationId: string | null = null;
  const resolvedLoc = Object.prototype.hasOwnProperty.call(params, 'resolvedLocation')
    ? params.resolvedLocation ?? null
    : resolveBangkokLocation(parsed.locationText ?? rawText);
  if (resolvedLoc) {
    if (resolvedLoc.id === 'loc-online') {
      const onlineExists = db.prepare("SELECT id FROM locations WHERE id = 'loc-online'").get();
      if (onlineExists) locationId = 'loc-online';
    } else {
      locationId = `loc-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO locations (id, label, address_text, district, province, latitude, longitude, geocode_confidence, nearest_station_code, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        locationId,
        resolvedLoc.label,
        resolvedLoc.addressText,
        resolvedLoc.district,
        resolvedLoc.province,
        resolvedLoc.latitude,
        resolvedLoc.longitude,
        resolvedLoc.geocodeConfidence,
        resolvedLoc.nearestStationCode,
        now
      );
    }
  }

  const urlHash = normalizeJobUrlHash(sourceUrl);
  const fingerprint = computeContentFingerprint({
    title: parsed.title,
    companyName: parsed.companyName,
    locationText: parsed.locationText,
    wageAmount: parsed.wageAmount,
  });

  db.prepare(
    `INSERT INTO jobs (
      id, source_id, source_url, normalized_url_hash, content_fingerprint,
      title, company_name, description, raw_text, employment_type,
      wage_amount, wage_unit, normalized_daily_wage, working_hours_per_day,
      work_days_json, work_schedule_text, location_id, location_text,
      qualifications_json, experience_required, contact_channels_json,
      missing_fields_json, ambiguous_fields_json, scam_risk_score, scam_flags_json,
      verification_status, posted_at, feed_last_seen_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    jobId,
    sourceId,
    sourceUrl,
    urlHash,
    fingerprint,
    parsed.title,
    parsed.companyName,
    parsed.description,
    rawText,
    parsed.employmentType,
    parsed.wageAmount,
    parsed.wageUnit,
    parsed.normalizedDailyWage,
    parsed.workingHoursPerDay,
    JSON.stringify(parsed.workDays),
    parsed.workScheduleText,
    locationId,
    parsed.locationText,
    JSON.stringify(parsed.qualifications),
    parsed.experienceRequired,
    JSON.stringify(parsed.contactChannels),
    JSON.stringify(parsed.missingFields),
    JSON.stringify(parsed.ambiguousFields),
    parsed.scamRiskScore,
    JSON.stringify(parsed.scamFlags),
    parsed.verificationStatus,
    params.authorizedFeed ? params.postedAt ?? null : null,
    params.authorizedFeed ? now : null,
    now
  );

  return getJobById(db, jobId)!;
}

export function updateParsedJobFromFeed(
  db: DatabaseSync,
  jobId: string,
  params: {
    parsed: ParsedJobDraft;
    rawText: string;
    sourceUrl: string;
    sourceType: SourceType;
    resolvedLocation?: LocationPoint | null;
    postedAt?: string | null;
  }
): JobRecord {
  const { parsed, rawText, sourceUrl, sourceType } = params;
  const sourceId = ensureSourceForType(db, sourceType, sourceUrl, true);
  const now = new Date().toISOString();
  const resolvedLoc = Object.prototype.hasOwnProperty.call(params, 'resolvedLocation')
    ? params.resolvedLocation ?? null
    : resolveBangkokLocation(parsed.locationText ?? rawText);
  const existingLocRow = db
    .prepare('SELECT location_id FROM jobs WHERE id = ?')
    .get(jobId) as { location_id: string | null } | undefined;
  let locationId: string | null = null;
  if (resolvedLoc) {
    if (resolvedLoc.id === 'loc-online') {
      const onlineExists = db.prepare("SELECT id FROM locations WHERE id = 'loc-online'").get() as
        | { id: string }
        | undefined;
      locationId = onlineExists?.id ?? null;
    } else if (existingLocRow?.location_id && existingLocRow.location_id !== 'loc-online') {
      locationId = existingLocRow.location_id;
      db.prepare(
        `UPDATE locations
         SET label = ?, address_text = ?, district = ?, province = ?, latitude = ?, longitude = ?,
             geocode_confidence = ?, nearest_station_code = ?
         WHERE id = ?`
      ).run(
        resolvedLoc.label,
        resolvedLoc.addressText,
        resolvedLoc.district,
        resolvedLoc.province,
        resolvedLoc.latitude,
        resolvedLoc.longitude,
        resolvedLoc.geocodeConfidence,
        resolvedLoc.nearestStationCode,
        locationId
      );
    } else {
      locationId = `loc-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO locations (id, label, address_text, district, province, latitude, longitude, geocode_confidence, nearest_station_code, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        locationId,
        resolvedLoc.label,
        resolvedLoc.addressText,
        resolvedLoc.district,
        resolvedLoc.province,
        resolvedLoc.latitude,
        resolvedLoc.longitude,
        resolvedLoc.geocodeConfidence,
        resolvedLoc.nearestStationCode,
        now
      );
    }
  }

  const fingerprint = computeContentFingerprint({
    title: parsed.title,
    companyName: parsed.companyName,
    locationText: parsed.locationText,
    wageAmount: parsed.wageAmount,
  });
  db.prepare(`
    UPDATE jobs SET
      source_id = ?, source_url = ?, normalized_url_hash = ?, content_fingerprint = ?,
      title = ?, company_name = ?, description = ?, raw_text = ?, employment_type = ?,
      wage_amount = ?, wage_unit = ?, normalized_daily_wage = ?, working_hours_per_day = ?,
      work_days_json = ?, work_schedule_text = ?, location_id = ?, location_text = ?,
      qualifications_json = ?, experience_required = ?, contact_channels_json = ?,
      missing_fields_json = ?, ambiguous_fields_json = ?, scam_risk_score = ?, scam_flags_json = ?,
      verification_status = ?, posted_at = ?, feed_last_seen_at = ?
    WHERE id = ?
  `).run(
    sourceId,
    sourceUrl,
    normalizeJobUrlHash(sourceUrl),
    fingerprint,
    parsed.title,
    parsed.companyName,
    parsed.description,
    rawText,
    parsed.employmentType,
    parsed.wageAmount,
    parsed.wageUnit,
    parsed.normalizedDailyWage,
    parsed.workingHoursPerDay,
    JSON.stringify(parsed.workDays),
    parsed.workScheduleText,
    locationId,
    parsed.locationText,
    JSON.stringify(parsed.qualifications),
    parsed.experienceRequired,
    JSON.stringify(parsed.contactChannels),
    JSON.stringify(parsed.missingFields),
    JSON.stringify(parsed.ambiguousFields),
    parsed.scamRiskScore,
    JSON.stringify(parsed.scamFlags),
    parsed.verificationStatus,
    params.postedAt ?? null,
    now,
    jobId
  );

  return getJobById(db, jobId)!;
}

export function persistRouteAndScore(
  db: DatabaseSync,
  evaluation: JobEvaluationResult,
  userId = DEFAULT_USER_ID,
  prefId = DEFAULT_PREF_ID
): void {
  const plan = evaluation.routePlan;
  let bestOptId: string | null = null;

  if (plan && evaluation.job.locationId) {
    const originExists = db
      .prepare('SELECT id FROM locations WHERE id = ?')
      .get(plan.origin.id) as { id: string } | undefined;
    const destExists = db
      .prepare('SELECT id FROM locations WHERE id = ?')
      .get(evaluation.job.locationId) as { id: string } | undefined;

    if (originExists && destExists) {
      db.prepare(
        `INSERT OR REPLACE INTO routes (id, origin_location_id, destination_location_id, straight_distance_km, recommended_option_id, provider_source, calculated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        plan.routeId,
        plan.origin.id,
        evaluation.job.locationId,
        plan.straightDistanceKm,
        plan.recommendedOptionId,
        plan.providerSource,
        plan.calculatedAt
      );

      const insOpt = db.prepare(
        `INSERT OR REPLACE INTO route_options (
          id, route_id, mode, summary_label, origin_stop, destination_stop,
          station_or_stop_count, transfers_count, distance_km, duration_one_way_min,
          fare_one_way_thb, fare_round_trip_thb, steps_json, deep_link_url,
          is_estimated, disclaimer_text, calculated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const opt of plan.options) {
        insOpt.run(
          opt.id,
          plan.routeId,
          opt.mode,
          opt.summaryLabel,
          opt.originStop,
          opt.destinationStop,
          opt.stationOrStopCount,
          opt.transfersCount,
          opt.distanceKm,
          opt.durationOneWayMin,
          opt.fareOneWayThb,
          opt.fareRoundTripThb,
          JSON.stringify(opt.steps),
          opt.deepLinkUrl,
          opt.isEstimated ? 1 : 0,
          opt.disclaimerText,
          opt.calculatedAt
        );
      }
      bestOptId = evaluation.bestRouteOption?.id ?? null;
    }
  }

  db.prepare('DELETE FROM job_scores WHERE user_id = ? AND job_id = ?').run(
    userId,
    evaluation.job.id
  );
  db.prepare(
    `INSERT INTO job_scores (
      id, user_id, preference_id, job_id, route_option_id,
      net_income_daily_thb, effective_hourly_income_thb,
      income_norm_score, travel_time_norm_score, job_match_norm_score,
      distance_norm_score, reliability_norm_score, total_weighted_score,
      match_passed, match_reasons_json, unmet_criteria_json,
      ai_recommendation_reason, calculated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `score-${crypto.randomUUID().slice(0, 8)}`,
    userId,
    prefId,
    evaluation.job.id,
    bestOptId,
    evaluation.netIncomeDailyThb,
    evaluation.effectiveHourlyIncomeThb,
    evaluation.incomeNormScore,
    evaluation.travelTimeNormScore,
    evaluation.jobMatchNormScore,
    evaluation.distanceNormScore,
    evaluation.reliabilityNormScore,
    evaluation.totalWeightedScore,
    evaluation.matchPassed ? 1 : 0,
    JSON.stringify(evaluation.matchReasons),
    JSON.stringify(evaluation.unmetCriteria),
    evaluation.aiRecommendationReason,
    new Date().toISOString()
  );
}

export function getSavedJobIds(db: DatabaseSync, userId = DEFAULT_USER_ID): Set<string> {
  const rows = db
    .prepare('SELECT job_id FROM saved_jobs WHERE user_id = ?')
    .all(userId) as Array<{ job_id: string }>;
  return new Set(rows.map((r) => r.job_id));
}

export function toggleSavedJob(
  db: DatabaseSync,
  jobId: string,
  notes = '',
  userId = DEFAULT_USER_ID
): { saved: boolean } {
  const existing = db
    .prepare('SELECT id FROM saved_jobs WHERE user_id = ? AND job_id = ?')
    .get(userId, jobId) as { id: string } | undefined;

  if (existing) {
    db.prepare('DELETE FROM saved_jobs WHERE id = ?').run(existing.id);
    return { saved: false };
  }

  db.prepare(
    'INSERT INTO saved_jobs (id, user_id, job_id, notes, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(`saved-${crypto.randomUUID().slice(0, 8)}`, userId, jobId, notes, new Date().toISOString());
  return { saved: true };
}

export function getApplicationStatusMap(
  db: DatabaseSync,
  userId = DEFAULT_USER_ID
): Map<string, ApplicationStatus> {
  const rows = db
    .prepare('SELECT job_id, status FROM applications WHERE user_id = ?')
    .all(userId) as Array<{ job_id: string; status: ApplicationStatus }>;
  return new Map(rows.map((r) => [r.job_id, r.status]));
}

export function listApplicationsDetailed(db: DatabaseSync, userId = DEFAULT_USER_ID) {
  return db
    .prepare(
      `SELECT a.*, j.title AS job_title, j.company_name, j.source_url, j.normalized_daily_wage, j.location_text
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE a.user_id = ?
       ORDER BY a.updated_at DESC`
    )
    .all(userId);
}

export function upsertApplication(
  db: DatabaseSync,
  jobId: string,
  input: { status: ApplicationStatus; appliedVia?: string; notes?: string },
  userId = DEFAULT_USER_ID
) {
  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT id FROM applications WHERE user_id = ? AND job_id = ?')
    .get(userId, jobId) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE applications
       SET status = ?, applied_via = COALESCE(?, applied_via), notes = COALESCE(?, notes), updated_at = ?
       WHERE id = ?`
    ).run(input.status, input.appliedVia ?? null, input.notes ?? null, now, existing.id);
  } else {
    db.prepare(
      `INSERT INTO applications (id, user_id, job_id, status, applied_via, applied_at, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `app-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      jobId,
      input.status,
      input.appliedVia ?? null,
      now,
      input.notes ?? '',
      now
    );
  }

  return db
    .prepare('SELECT * FROM applications WHERE user_id = ? AND job_id = ?')
    .get(userId, jobId);
}

export function createNotificationForMatch(
  db: DatabaseSync,
  evaluation: JobEvaluationResult,
  userId = DEFAULT_USER_ID,
  prefId = DEFAULT_PREF_ID
): NotificationRecord {
  const id = `notif-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const title = `งานใหม่ตรงเงื่อนไข (${Math.round(evaluation.totalWeightedScore)} คะแนน): ${evaluation.job.title}`;
  const message =
    evaluation.netIncomeDailyThb !== null
      ? `รายได้สุทธิ ${evaluation.netIncomeDailyThb.toLocaleString()} บ./วัน | เดินทาง ${evaluation.bestRouteOption?.durationOneWayMin ?? 0} นาที (${evaluation.bestRouteOption?.summaryLabel ?? '-'})`
      : `${evaluation.job.locationText ?? 'กรุงเทพฯ'} — คลิกดูเส้นทางและรายละเอียด`;

  db.prepare(
    `INSERT INTO notifications (id, user_id, job_id, preference_id, title, message, match_score, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, evaluation.job.id, prefId, title, message, evaluation.totalWeightedScore, now);

  return {
    id,
    userId,
    jobId: evaluation.job.id,
    jobTitle: evaluation.job.title,
    companyName: evaluation.job.companyName,
    preferenceId: prefId,
    title,
    message,
    matchScore: evaluation.totalWeightedScore,
    isRead: false,
    createdAt: now,
  };
}

export function listNotifications(
  db: DatabaseSync,
  userId = DEFAULT_USER_ID
): NotificationRecord[] {
  const rows = db
    .prepare(
      `SELECT n.*, j.title AS job_title, j.company_name
       FROM notifications n
       JOIN jobs j ON j.id = n.job_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    jobId: String(r.job_id),
    jobTitle: r.job_title ? String(r.job_title) : undefined,
    companyName: r.company_name ? String(r.company_name) : null,
    preferenceId: r.preference_id ? String(r.preference_id) : null,
    title: String(r.title),
    message: String(r.message),
    matchScore: Number(r.match_score),
    isRead: Boolean(r.is_read),
    createdAt: String(r.created_at),
  }));
}

export function markAllNotificationsRead(db: DatabaseSync, userId = DEFAULT_USER_ID): number {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
  const row = db
    .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(userId) as { c: number };
  return row.c;
}

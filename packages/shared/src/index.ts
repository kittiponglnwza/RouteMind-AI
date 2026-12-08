import { z } from 'zod';

export type EmploymentType = 'part_time' | 'full_time' | 'online' | 'freelance' | 'unknown';
export type WageUnit = 'day' | 'hour' | 'month';
export type WorkDay =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';
export type TransportMode = 'bts' | 'mrt' | 'bus' | 'grab' | 'walk' | 'mixed';
export type VerificationStatus = 'verified' | 'needs_review' | 'unverified';
export type ApplicationStatus = 'interested' | 'applied' | 'interview' | 'accepted' | 'rejected';
export type SourceType =
  | 'facebook_page'
  | 'facebook_public_url'
  | 'job_website'
  | 'company_website'
  | 'user_url'
  | 'user_text';

export interface AmbiguousField {
  field: string;
  reason: string;
  rawSnippet?: string;
}

export interface LocationPoint {
  id: string;
  label: string;
  addressText: string | null;
  district: string | null;
  province: string;
  latitude: number;
  longitude: number;
  geocodeConfidence: 'exact' | 'approximate' | 'unknown';
  nearestStationCode: string | null;
}

export interface JobSourceRecord {
  id: string;
  sourceType: SourceType;
  name: string;
  baseUrl: string;
  reliabilityBaseScore: number;
  isAuthorizedFeed: boolean;
  lastSyncedAt: string | null;
}

export interface JobRecord {
  id: string;
  sourceId: string;
  sourceName?: string;
  sourceType?: SourceType;
  sourceUrl: string;
  normalizedUrlHash: string;
  contentFingerprint: string;
  title: string;
  companyName: string | null;
  description: string;
  rawText: string;
  employmentType: EmploymentType;
  wageAmount: number | null;
  wageUnit: WageUnit | null;
  normalizedDailyWage: number | null;
  workingHoursPerDay: number | null;
  workDays: WorkDay[];
  workScheduleText: string | null;
  locationId: string | null;
  locationText: string | null;
  location?: LocationPoint | null;
  qualifications: string[];
  experienceRequired: string | null;
  contactChannels: string[];
  missingFields: string[];
  ambiguousFields: AmbiguousField[];
  scamRiskScore: number;
  scamFlags: string[];
  verificationStatus: VerificationStatus;
  postedAt: string | null;
  createdAt: string;
}

export interface ParsedJobDraft {
  title: string;
  companyName: string | null;
  description: string;
  employmentType: EmploymentType;
  wageAmount: number | null;
  wageUnit: WageUnit | null;
  normalizedDailyWage: number | null;
  workingHoursPerDay: number | null;
  workDays: WorkDay[];
  workScheduleText: string | null;
  locationText: string | null;
  qualifications: string[];
  experienceRequired: string | null;
  contactChannels: string[];
  missingFields: string[];
  ambiguousFields: AmbiguousField[];
  scamRiskScore: number;
  scamFlags: string[];
  verificationStatus: VerificationStatus;
  parserProvider: 'gemini_structured' | 'thai_nlp_heuristic';
}

export interface RouteStepDetail {
  instruction: string;
  mode: TransportMode;
  durationMin: number;
  distanceKm: number;
  fareThb: number;
  lineName?: string;
}

export interface RouteStation {
  code: string;
  system: 'bts' | 'mrt';
  line: 'sukhumvit' | 'silom' | 'blue' | 'purple';
  nameTh: string;
  nameEn: string;
  latitude: number;
  longitude: number;
}

export interface RouteGeometrySegment {
  mode: TransportMode;
  lineName: string;
  geometry: Array<[number, number]>;
}

export interface RouteOptionRecord {
  id: string;
  routeId: string;
  mode: TransportMode;
  summaryLabel: string;
  originStop: string | null;
  destinationStop: string | null;
  stationOrStopCount: number;
  transfersCount: number;
  distanceKm: number;
  durationOneWayMin: number;
  fareOneWayThb: number;
  fareRoundTripThb: number;
  steps: RouteStepDetail[];
  geometry: Array<[number, number]>;
  segments: RouteGeometrySegment[];
  boardStation?: RouteStation | null;
  alightStation?: RouteStation | null;
  deepLinkUrl: string | null;
  isEstimated: boolean;
  disclaimerText: string;
  calculatedAt: string;
}

export interface CalendarEventRecord {
  id: string;
  userId: string;
  jobId: string | null;
  title: string;
  eventType: 'work_shift' | 'interview' | 'reminder';
  workDate: string;
  startTime: string;
  endTime: string;
  locationText: string;
  notes: string;
  googleEventId: string | null;
  googleCalendarTemplateUrl: string;
  createdAt: string;
}

export interface RoutePlanResult {
  routeId: string;
  origin: LocationPoint;
  destination: LocationPoint;
  straightDistanceKm: number;
  providerSource: 'google_routes_api' | 'bangkok_transit_engine';
  calculatedAt: string;
  recommendedOptionId: string;
  options: RouteOptionRecord[];
}

export interface WeightedScoreInputs {
  incomeNorm: number;
  travelTimeNorm: number;
  jobMatchNorm: number;
  distanceNorm: number;
  reliabilityNorm: number;
}

export interface JobEvaluationResult {
  job: JobRecord;
  routePlan: RoutePlanResult | null;
  bestRouteOption: RouteOptionRecord | null;
  distanceKm: number | null;
  netIncomeDailyThb: number | null;
  effectiveHourlyIncomeThb: number | null;
  incomeNormScore: number;
  travelTimeNormScore: number;
  jobMatchNormScore: number;
  distanceNormScore: number;
  reliabilityNormScore: number;
  totalWeightedScore: number;
  matchPassed: boolean;
  matchReasons: string[];
  unmetCriteria: string[];
  aiRecommendationReason: string;
  isSaved?: boolean;
  applicationStatus?: ApplicationStatus | null;
}

export interface UserPreferenceRecord {
  id: string;
  userId: string;
  profileName: string;
  employmentTypes: EmploymentType[];
  minWageDaily: number;
  workDays: WorkDay[];
  maxDistanceKm: number;
  maxTravelTimeMin: number;
  preferredModes: TransportMode[];
  experienceLevel: string;
  keywords: string[];
  autoAlertEnabled: boolean;
  updatedAt: string;
}

export interface UserProfileRecord {
  id: string;
  email: string;
  displayName: string;
  homeLocation: LocationPoint | null;
  gpsConsentGranted: boolean;
  gpsConsentAt: string | null;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  jobId: string;
  jobTitle?: string;
  companyName?: string | null;
  preferenceId: string | null;
  title: string;
  message: string;
  matchScore: number;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardSummary {
  totalJobs: number;
  matchedJobs: number;
  savedJobs: number;
  appliedJobs: number;
  unreadNotifications: number;
  averageNetIncomeThb: number;
  activeProviders: {
    ai: 'gemini_structured' | 'thai_nlp_heuristic';
    maps: 'google_geocoding' | 'station_catalog';
    database: 'sqlite_local' | 'postgres_configured';
  };
}

export function isSafeExternalHttpUrl(rawUrl: string): { valid: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'รูปแบบ URL ไม่ถูกต้อง' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'ไม่อนุญาตโปรโตคอลที่ไม่ใช่ HTTP/HTTPS' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^(fc|fd|fe80):/i.test(host)
  ) {
    return {
      valid: false,
      reason: 'ไม่อนุญาตให้เข้าถึง URL เครือข่ายภายในหรือ Localhost เพื่อความปลอดภัย (SSRF Protection)',
    };
  }

  return { valid: true };
}

export const IngestJobInputSchema = z.object({
  rawText: z.string().optional().default(''),
  sourceUrl: z
    .string()
    .trim()
    .refine((u) => isSafeExternalHttpUrl(u).valid, {
      message: 'ไม่อนุญาตให้ใช้ URL ภายในเครือข่ายหรือโปรโตคอลที่ไม่ปลอดภัย',
    })
    .optional(),
  sourceType: z
    .enum([
      'facebook_page',
      'facebook_public_url',
      'job_website',
      'company_website',
      'user_url',
      'user_text',
    ])
    .optional()
    .default('user_text'),
  saveToDatabase: z.boolean().optional().default(true),
});

export const UpdateUserLocationSchema = z.object({
  label: z.string().trim().min(1, 'กรุณาระบุชื่อสถานที่'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  district: z.string().nullable().optional(),
  gpsConsentGranted: z.boolean(),
});

export const UpdateApplicationSchema = z.object({
  status: z.enum(['interested', 'applied', 'interview', 'accepted', 'rejected']),
  appliedVia: z.string().optional(),
  notes: z.string().optional(),
});

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * README §4.1: Net Income = Wage - Travel Cost (Round-Trip)
 * Returns null if dailyWage is unknown (never fabricates wage).
 */
export function calculateNetIncome(
  dailyWageThb: number | null,
  roundTripTravelCostThb: number
): number | null {
  if (dailyWageThb === null || dailyWageThb === undefined || Number.isNaN(dailyWageThb)) {
    return null;
  }
  return round2(dailyWageThb - Math.max(0, roundTripTravelCostThb));
}

/**
 * README §4.2: Effective Hourly Income = Net Income / (Working Hours + Travel Hours)
 */
export function calculateEffectiveHourlyIncome(
  netIncomeDailyThb: number | null,
  workingHoursPerDay: number | null,
  roundTripTravelMinutes: number
): number | null {
  if (
    netIncomeDailyThb === null ||
    workingHoursPerDay === null ||
    workingHoursPerDay <= 0
  ) {
    return null;
  }
  const travelHours = Math.max(0, roundTripTravelMinutes) / 60;
  const totalHours = workingHoursPerDay + travelHours;
  if (totalHours <= 0) return null;
  return round2(netIncomeDailyThb / totalHours);
}

/**
 * Normalizes wage into daily THB without inventing missing working hours.
 */
export function normalizeDailyWage(
  wageAmount: number | null,
  wageUnit: WageUnit | null,
  workingHoursPerDay: number | null,
  workDaysPerMonth = 22
): number | null {
  if (wageAmount === null || wageAmount === undefined || wageUnit === null) {
    return null;
  }
  if (wageUnit === 'day') {
    return round2(wageAmount);
  }
  if (wageUnit === 'hour') {
    if (!workingHoursPerDay || workingHoursPerDay <= 0) {
      return null;
    }
    return round2(wageAmount * workingHoursPerDay);
  }
  if (wageUnit === 'month') {
    const divisor = workDaysPerMonth > 0 ? workDaysPerMonth : 22;
    return round2(wageAmount / divisor);
  }
  return null;
}

/**
 * README §4.4: Job Score = (Income * 0.35) + (Travel Time * 0.20) + (Job Match * 0.20) + (Distance * 0.10) + (Reliability * 0.15)
 */
export function calculateWeightedJobScore(inputs: WeightedScoreInputs): number {
  const income = clamp(inputs.incomeNorm, 0, 100);
  const travelTime = clamp(inputs.travelTimeNorm, 0, 100);
  const jobMatch = clamp(inputs.jobMatchNorm, 0, 100);
  const distance = clamp(inputs.distanceNorm, 0, 100);
  const reliability = clamp(inputs.reliabilityNorm, 0, 100);

  const raw =
    income * 0.35 +
    travelTime * 0.2 +
    jobMatch * 0.2 +
    distance * 0.1 +
    reliability * 0.15;

  return round2(raw);
}

/**
 * Haversine great-circle distance in kilometers.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return round2(R * c);
}

import type {
  ApplicationStatus,
  DashboardSummary,
  EmploymentType,
  JobEvaluationResult,
  JobRecord,
  LocationPoint,
  NotificationRecord,
  ParsedJobDraft,
  RoutePlanResult,
  SourceType,
  TransportMode,
  UserPreferenceRecord,
  UserProfileRecord,
  WorkDay,
} from '@routemind/shared';

export interface TransitStationDto {
  code: string;
  system: 'bts' | 'mrt';
  line: string;
  nameTh: string;
  nameEn: string;
  district: string;
  latitude: number;
  longitude: number;
}

export interface DashboardResponse {
  summary: DashboardSummary;
  user: UserProfileRecord;
  preferences: UserPreferenceRecord;
  topRecommendations: JobEvaluationResult[];
  allEvaluations: JobEvaluationResult[];
}

export interface SearchFilterState {
  employmentTypes: EmploymentType[];
  minWageDaily: number;
  workDays: WorkDay[];
  maxDistanceKm: number;
  maxTravelTimeMin: number;
  preferredModes: TransportMode[];
  keywords: string[];
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${url}`, {
    ...init,
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.reason || data?.error || `HTTP ${res.status}`) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export const api = {
  getDashboard: () => requestJson<DashboardResponse>('/api/dashboard'),

  getStations: () => requestJson<{ stations: TransitStationDto[] }>('/api/stations'),

  searchJobs: (params: {
    employmentType?: string;
    minWageDaily?: number;
    workDays?: WorkDay[];
    maxDistanceKm?: number;
    maxTravelTimeMin?: number;
    mode?: string;
    keyword?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set('employmentType', params.employmentType || 'all');
    if (params.minWageDaily !== undefined) qs.set('minWageDaily', String(params.minWageDaily));
    qs.set(
      'workDays',
      params.workDays && params.workDays.length > 0 ? params.workDays.join(',') : 'all'
    );
    if (params.maxDistanceKm !== undefined) qs.set('maxDistanceKm', String(params.maxDistanceKm));
    if (params.maxTravelTimeMin !== undefined)
      qs.set('maxTravelTimeMin', String(params.maxTravelTimeMin));
    qs.set('mode', params.mode || 'all');
    if (params.keyword) qs.set('keyword', params.keyword);
    return requestJson<{
      origin: LocationPoint;
      filters: SearchFilterState;
      results: JobEvaluationResult[];
    }>(`/api/jobs?${qs.toString()}`);
  },

  naturalSearch: (query: string) =>
    requestJson<{
      query: string;
      origin: LocationPoint;
      parsedFilters: SearchFilterState;
      results: JobEvaluationResult[];
    }>('/api/search/natural', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),

  getJobRoutes: (jobId: string) =>
    requestJson<{
      job: JobRecord;
      origin: LocationPoint;
      routePlan: RoutePlanResult | null;
      locationPendingReview?: boolean;
    }>(`/api/jobs/${encodeURIComponent(jobId)}/routes`),

  previewParseJob: (input: { rawText: string; sourceUrl?: string; sourceType?: SourceType }) =>
    requestJson<{
      parsed: ParsedJobDraft;
      duplicateCheck: {
        isDuplicate: boolean;
        duplicateOfJobId: string | null;
        similarity: number;
        reason: string | null;
      };
      platformWarning: string | null;
    }>('/api/jobs/parse-preview', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  ingestJob: (input: { rawText: string; sourceUrl?: string; sourceType?: SourceType }) =>
    requestJson<{
      evaluation: JobEvaluationResult;
      notificationCreated: boolean;
      platformWarning: string | null;
    }>('/api/jobs/ingest', {
      method: 'POST',
      body: JSON.stringify({ ...input, saveToDatabase: true }),
    }),

  toggleSaveJob: (jobId: string, notes = '') =>
    requestJson<{ saved: boolean }>(`/api/jobs/${encodeURIComponent(jobId)}/save`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),

  updateApplication: (
    jobId: string,
    input: { status: ApplicationStatus; appliedVia?: string; notes?: string }
  ) =>
    requestJson<{ application: Record<string, unknown> }>(
      `/api/jobs/${encodeURIComponent(jobId)}/application`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    ),

  getTracker: () =>
    requestJson<{
      savedJobs: JobEvaluationResult[];
      applications: Array<{
        id: string;
        job_id: string;
        job_title: string;
        company_name: string | null;
        source_url: string;
        normalized_daily_wage: number | null;
        location_text: string | null;
        status: ApplicationStatus;
        applied_via: string | null;
        notes: string;
        updated_at: string;
      }>;
    }>('/api/tracker'),

  getNotifications: () =>
    requestJson<{ notifications: NotificationRecord[]; unreadCount: number }>(
      '/api/notifications'
    ),

  markAllNotificationsRead: () =>
    requestJson<{ unreadCount: number }>('/api/notifications/read-all', { method: 'POST' }),

  updateUserLocation: (input: {
    label: string;
    latitude: number;
    longitude: number;
    district?: string | null;
    gpsConsentGranted: boolean;
  }) =>
    requestJson<{ user: UserProfileRecord }>('/api/user/location', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  updateUserPreferences: (patch: Partial<UserPreferenceRecord>) =>
    requestJson<{ preferences: UserPreferenceRecord }>('/api/user/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  runAgentDiscovery: () =>
    requestJson<{
      scannedCount: number;
      discoveredCount: number;
      skippedDuplicates: number;
      notificationsCreated: number;
      newJobIds: string[];
    }>('/api/agent/discover', { method: 'POST' }),
};

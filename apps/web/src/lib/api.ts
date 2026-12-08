import type {
  ApplicationStatus,
  CalendarEventRecord,
  DashboardSummary,
  EmploymentType,
  JobEvaluationResult,
  JobRecord,
  LocationPoint,
  NotificationRecord,
  RoutePlanResult,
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
  jobFeed: { configured: boolean; lastSyncedAt: string | null; syncIntervalMinutes: number };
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
export const googleSignInUrl = `${API_BASE}/api/auth/google`;
export const calendarIcsUrl = (eventId: string) =>
  `${API_BASE}/api/calendar/events/${encodeURIComponent(eventId)}/ics`;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${url}`, {
    ...init,
    credentials: 'include',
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
      origin: LocationPoint | null;
      filters: SearchFilterState;
      results: JobEvaluationResult[];
    }>(`/api/jobs?${qs.toString()}`);
  },

  naturalSearch: (query: string) =>
    requestJson<{
      query: string;
      origin: LocationPoint | null;
      parsedFilters: SearchFilterState;
      results: JobEvaluationResult[];
    }>('/api/search/natural', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),

  getJobRoutes: (jobId: string) =>
    requestJson<{
      job: JobRecord;
      origin: LocationPoint | null;
      routePlan: RoutePlanResult | null;
      locationPendingReview?: boolean;
      reason?: 'origin_not_set' | 'job_location_unverified' | 'station_unavailable';
    }>(`/api/jobs/${encodeURIComponent(jobId)}/routes`),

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
      feedConfigured: boolean;
      message: string;
    }>('/api/agent/discover', { method: 'POST' }),

  getGoogleAuthStatus: () =>
    requestJson<{
      oauthConfigured: boolean;
      signedIn: boolean;
      calendarConnected: boolean;
      email: string | null;
      displayName: string | null;
    }>('/api/auth/google/status'),

  signOutGoogle: () =>
    requestJson<{ signedIn: boolean }>('/api/auth/google/logout', { method: 'POST' }),

  getCalendarEvents: () => requestJson<{ events: CalendarEventRecord[] }>('/api/calendar/events'),

  createCalendarEvent: (input: {
    jobId?: string | null;
    title: string;
    eventType: CalendarEventRecord['eventType'];
    workDate: string;
    startTime: string;
    endTime: string;
    locationText?: string;
    notes?: string;
  }) =>
    requestJson<{
      event: CalendarEventRecord;
      calendarProvider: 'google_calendar' | 'template';
    }>('/api/calendar/events', { method: 'POST', body: JSON.stringify(input) }),

  deleteCalendarEvent: (eventId: string) =>
    requestJson<{ deleted: boolean }>(`/api/calendar/events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
    }),
};

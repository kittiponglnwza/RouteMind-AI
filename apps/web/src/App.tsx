import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Compass,
  LayoutDashboard,
  LogOut,
  Map,
  Rss,
  Search,
} from 'lucide-react';
import type {
  ApplicationStatus,
  CalendarEventRecord,
  JobEvaluationResult,
  NotificationRecord,
  WorkDay,
} from '@routemind/shared';
import {
  type AuthStatusResponse,
  type DashboardResponse,
  type SearchFilterState,
  type TransitStationDto,
  api,
  googleSignInUrl,
} from './lib/api';
import { LocationConsentBar } from './components/LocationConsentBar';
import { DashboardView } from './features/DashboardView';
import { JobSearchView } from './features/JobSearchView';
import { RouteComparisonView } from './features/RouteComparisonView';
import { JobFeedView } from './features/JobFeedView';
import { TrackerAlertsView } from './features/TrackerAlertsView';
import { CalendarScheduleView } from './features/CalendarScheduleView';
import { LoginView } from './features/LoginView';

type ActiveTab = 'dashboard' | 'search' | 'routes' | 'ingest' | 'tracker';

const VALID_TABS: ActiveTab[] = ['dashboard', 'search', 'routes', 'ingest', 'tracker'];

function getInitialTabFromUrl(): ActiveTab {
  if (typeof window === 'undefined') return 'dashboard';
  const param = new URLSearchParams(window.location.search).get('tab') as ActiveTab | null;
  return param && VALID_TABS.includes(param) ? param : 'dashboard';
}

function loadErrorMessage(error: unknown): string {
  const status =
    error && typeof error === 'object' && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : null;
  if (status === 404) return 'ไม่พบเส้นทาง API ที่ต้องการ กรุณารีสตาร์ตเซิร์ฟเวอร์หรือตรวจสอบการ deploy';
  return error instanceof Error ? error.message : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ API ได้';
}

function oauthFailureNotice(reason: string | null): string {
  if (reason === 'access_denied') return 'คุณยกเลิกการอนุญาตบัญชี Google ลองเข้าสู่ระบบอีกครั้งได้';
  if (reason === 'state_mismatch') return 'เซสชันการเชื่อมต่อ Google หมดอายุ กรุณากดเข้าสู่ระบบด้วย Google ใหม่อีกครั้ง';
  if (reason === 'token_exchange_failed') {
    return 'แลกสิทธิ์กับ Google ไม่สำเร็จ กรุณาตรวจสอบ GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET และ Authorized Redirect URI';
  }
  return 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง';
}

export function App() {
  const [activeTab, setActiveTabState] = useState<ActiveTab>(getInitialTabFromUrl);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [stations, setStations] = useState<TransitStationDto[]>([]);
  const [evaluations, setEvaluations] = useState<JobEvaluationResult[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [activeFilters, setActiveFilters] = useState<SearchFilterState | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventRecord[]>([]);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [applications, setApplications] = useState<
    Array<{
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
    }>
  >([]);

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{ url: string; text: string }>(() => {
    if (typeof window === 'undefined') return { url: '', text: '' };
    const params = new URLSearchParams(window.location.search);
    const url = params.get('importUrl') ?? '';
    const text = params.get('importText') ?? '';
    if (url || text) {
      try {
        window.sessionStorage.setItem('routemind_pending_import', JSON.stringify({ url, text }));
      } catch {
        // ignore storage restrictions
      }
      return { url, text };
    }
    try {
      const saved = window.sessionStorage.getItem('routemind_pending_import');
      if (saved) return JSON.parse(saved) as { url: string; text: string };
    } catch {
      // ignore storage parse issues
    }
    return { url: '', text: '' };
  });

  const showToast = useCallback((msg: string) => {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((cur) => (cur === msg ? null : cur));
    }, 4500);
  }, []);

  const setActiveTab = useCallback(
    (tab: ActiveTab) => {
      setActiveTabState(tab);
      if (tab === 'routes') {
        const cur = evaluations.find((e) => e.job.id === selectedJobId);
        if (!cur || cur.job.employmentType === 'online' || !cur.job.location?.nearestStationCode) {
          const firstOnsite = evaluations.find(
            (e) => e.job.employmentType !== 'online' && Boolean(e.job.location?.nearestStationCode)
          );
          if (firstOnsite) setSelectedJobId(firstOnsite.job.id);
        }
      }
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('tab', tab);
        window.history.replaceState({}, '', url.toString());
      }
    },
    [evaluations, selectedJobId]
  );

  const loadAll = useCallback(async () => {
    setServerError(null);
    const authData = await api.getAuthStatus();
    setAuthStatus(authData);
    if (!authData.signedIn) {
      setDashboard(null);
      setEvaluations([]);
      setApplications([]);
      setNotifications([]);
      setCalendarEvents([]);
      return;
    }

    const [dashData, stData, trackerData, notifData, calendarData] = await Promise.all([
      api.getDashboard(),
      api.getStations(),
      api.getTracker(),
      api.getNotifications(),
      api.getCalendarEvents(),
    ]);
    setDashboard(dashData);
    setStations(stData.stations);
    setEvaluations(dashData.allEvaluations);
    setApplications(trackerData.applications);
    setNotifications(notifData.notifications);
    setCalendarEvents(calendarData.events);
    setSelectedJobId((prev) => {
      if (prev && dashData.allEvaluations.some((e) => e.job.id === prev)) return prev;
      if (activeTabRef.current === 'routes') {
        const firstOnsite = dashData.allEvaluations.find(
          (e) => e.job.employmentType !== 'online' && Boolean(e.job.location?.nearestStationCode)
        );
        if (firstOnsite) return firstOnsite.job.id;
      }
      return dashData.allEvaluations[0]?.job.id ?? null;
    });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authResult = params.get('googleAuth');
    const authReason = params.get('reason');
    const hasImportParams = params.has('importUrl') || params.has('importText');
    if (authResult || hasImportParams) {
      params.delete('googleAuth');
      params.delete('reason');
      params.delete('importUrl');
      params.delete('importText');
      if (hasImportParams) {
        params.set('tab', 'ingest');
        setActiveTabState('ingest');
      }
      const query = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
      if (authResult === 'connected') {
        showToast('เข้าสู่ระบบด้วย Google และเชื่อมบัญชีเรียบร้อยแล้ว');
      } else if (authResult) {
        setLoginNotice(oauthFailureNotice(authReason));
      }
    }

    loadAll()
      .catch((err) => {
        const msg = loadErrorMessage(err);
        setServerError(msg);
        setBannerMessage(msg);
      })
      .finally(() => setIsInitialLoading(false));
  }, [loadAll, showToast]);

  const handleSignOut = async () => {
    setIsBusy(true);
    try {
      await api.signOut();
      setLoginNotice(null);
      setBannerMessage(null);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ออกจากระบบไม่สำเร็จ');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectOrigin = async (input: {
    label: string;
    latitude: number;
    longitude: number;
    district?: string | null;
    gpsConsentGranted: boolean;
  }) => {
    setIsBusy(true);
    try {
      await api.updateUserLocation(input);
      await loadAll();
      showToast(`เปลี่ยนจุดเริ่มต้นเป็น "${input.label}" และคำนวณค่าเดินทางใหม่ทั้งหมดแล้ว`);
    } finally {
      setIsBusy(false);
    }
  };

  const handlePickOriginOnMap = (lat: number, lng: number) => {
    void handleSelectOrigin({
      label: `หมุดบนแผนที่ (${lat}, ${lng})`,
      latitude: lat,
      longitude: lng,
      district: 'ปักหมุดเองบนแผนที่',
      gpsConsentGranted: dashboard?.user.gpsConsentGranted ?? false,
    });
  };

  const handleRunNaturalSearch = async (prompt: string) => {
    setIsBusy(true);
    try {
      const res = await api.naturalSearch(prompt);
      setEvaluations(res.results);
      setActiveFilters(res.parsedFilters);
      if (res.results[0]) setSelectedJobId(res.results[0].job.id);
      const passed = res.results.filter((r) => r.matchPassed).length;
      showToast(`ปรับเงื่อนไขจากข้อความแล้ว พบงานที่ผ่านเกณฑ์ ${passed} รายการ`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunStructuredFilter = async (params: {
    employmentType?: string;
    minWageDaily?: number;
    workDays?: WorkDay[];
    maxDistanceKm?: number;
    maxTravelTimeMin?: number;
    mode?: string;
    keyword?: string;
  }) => {
    setIsBusy(true);
    try {
      const res = await api.searchJobs(params);
      setEvaluations(res.results);
      setActiveFilters(res.filters);
      if (res.results[0]) setSelectedJobId(res.results[0].job.id);
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleSave = async (jobId: string) => {
    try {
      const res = await api.toggleSaveJob(jobId);
      setEvaluations((prev) =>
        prev.map((e) => (e.job.id === jobId ? { ...e, isSaved: res.saved } : e))
      );
      const [dashData, trackerData] = await Promise.all([api.getDashboard(), api.getTracker()]);
      setDashboard(dashData);
      setApplications(trackerData.applications);
      showToast(res.saved ? 'บันทึกงานเข้าสู่รายการโปรดแล้ว' : 'นำงานออกจากรายการบันทึกแล้ว');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'บันทึกงานไม่สำเร็จ');
    }
  };

  const handleUpdateApplication = async (jobId: string, status: ApplicationStatus) => {
    try {
      await api.updateApplication(jobId, { status });
      setEvaluations((prev) =>
        prev.map((e) => (e.job.id === jobId ? { ...e, applicationStatus: status } : e))
      );
      const [dashData, trackerData] = await Promise.all([api.getDashboard(), api.getTracker()]);
      setDashboard(dashData);
      setApplications(trackerData.applications);
      showToast(`อัปเดตสถานะการสมัครเป็น "${status}" เรียบร้อยแล้ว`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
    }
  };

  const handleRunAgentScan = async () => {
    setIsBusy(true);
    try {
      const res = await api.runAgentDiscovery();
      await loadAll();
      showToast(res.message);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ตรวจฟีดงานไม่สำเร็จ');
    } finally {
      setIsBusy(false);
    }
  };

  if (isInitialLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 text-fg">
        <div className="flex items-center gap-3 rounded-xl border border-line bg-card px-5 py-3.5 text-sm text-fg-muted">
          <Compass className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>กำลังตรวจสอบสถานะบัญชี...</span>
        </div>
      </div>
    );
  }

  if (!authStatus?.signedIn) {
    return (
      <LoginView
        auth={authStatus}
        initialNotice={loginNotice}
        serverError={serverError}
        onSignedIn={async () => {
          setLoginNotice(null);
          await loadAll();
        }}
        onRetryConnection={async () => {
          setIsInitialLoading(true);
          try {
            await loadAll();
          } catch (err) {
            setServerError(loadErrorMessage(err));
          } finally {
            setIsInitialLoading(false);
          }
        }}
      />
    );
  }

  const navItems: Array<{
    key: ActiveTab;
    label: string;
    Icon: React.ElementType;
    badge?: number;
  }> = [
    { key: 'dashboard', label: 'ภาพรวม', Icon: LayoutDashboard },
    { key: 'search', label: 'ค้นหา & จัดอันดับ', Icon: Search },
    { key: 'routes', label: 'เส้นทางและแผนที่', Icon: Map },
    { key: 'ingest', label: 'แหล่งประกาศสด', Icon: Rss },
    {
      key: 'tracker',
      label: 'ติดตาม / ปฏิทิน',
      Icon: CalendarDays,
      badge: dashboard?.summary.unreadNotifications || undefined,
    },
  ];

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-ink"
      >
        ข้ามไปยังเนื้อหาหลัก
      </a>

      <div className="flex min-h-dvh flex-col lg:flex-row">
        {/* Desktop App Shell Sidebar (#0D1420 Dark Navy) */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-line bg-sidebar p-5 lg:flex">
          <div className="space-y-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-ink">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-heading text-base font-medium leading-tight text-fg">
                  RouteMind AI
                </p>
                <p className="text-[11px] font-medium text-fg-muted">
                  Job Hunter &amp; Route Planner
                </p>
              </div>
            </div>

            <nav aria-label="เมนูหลัก" className="space-y-1.5">
              {navItems.map(({ key, label, Icon, badge }) => {
                const active = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-accent/15 text-accent ring-1 ring-inset ring-accent/40'
                        : 'text-fg-muted hover:bg-card hover:text-fg'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </span>
                    {badge !== undefined && badge > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                          active ? 'bg-accent text-ink' : 'bg-success text-ink'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="rounded-xl border border-line bg-card p-3.5 text-xs text-fg-muted">
            <p className="font-heading font-medium text-fg">Weighted Score Formula</p>
            <p className="mt-1 leading-relaxed">
              รายได้สุทธิ 35% • เวลาเดินทาง 20% • ความเหมาะสม 20% • ความน่าเชื่อถือ 15% • ระยะทาง 10%
            </p>
          </div>
        </aside>

        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between border-b border-line bg-sidebar px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-ink">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-heading text-sm font-medium text-fg">RouteMind AI</span>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={isBusy}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs text-fg-muted hover:bg-well hover:text-fg"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>ออกจากระบบ</span>
          </button>
        </header>

        {/* Main Content Workspace */}
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1400px] flex-1 space-y-5 px-4 pb-24 pt-5 sm:px-6 lg:pb-10"
        >
          {bannerMessage && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-accent bg-card px-4 py-3 text-sm font-medium text-fg shadow-sm"
            >
              {bannerMessage}
            </div>
          )}

          {/* Header & Account Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <div>
              <h1 className="font-heading text-xl font-medium text-fg">
                {
                  {
                    dashboard: 'ภาพรวม',
                    search: 'ค้นหางาน',
                    routes: 'เส้นทางไปทำงาน',
                    ingest: 'แหล่งประกาศสด',
                    tracker: 'ติดตามและตารางงาน',
                  }[activeTab]
                }
              </h1>
              <p className="mt-1 text-sm text-fg-muted">
                ดูประกาศตามแหล่งต้นทางและเส้นทางจากพิกัดที่ระบุ
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-right">
                <p className="max-w-52 truncate text-sm font-medium text-fg">
                  {authStatus.displayName ?? authStatus.email}
                </p>
                <p className="max-w-52 truncate text-xs text-fg-muted">
                  {authStatus.calendarConnected
                    ? 'เชื่อมต่อ Google Calendar แล้ว'
                    : authStatus.email?.endsWith('@routemind.local')
                    ? 'โหมดใช้งานทันที'
                    : authStatus.email}
                </p>
              </div>
              {authStatus.oauthConfigured && !authStatus.calendarConnected && (
                <a
                  href={googleSignInUrl}
                  className="inline-flex min-h-10 items-center rounded-lg border border-accent/50 bg-accent/10 px-3 text-sm font-medium text-accent transition-colors hover:bg-accent/20"
                >
                  เชื่อม Google Calendar
                </a>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 text-sm text-fg transition-colors hover:bg-well"
              >
                <LogOut className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          </div>

          <LocationConsentBar
            user={dashboard?.user ?? null}
            stations={stations}
            onSelectOrigin={handleSelectOrigin}
            isUpdating={isBusy}
          />

          {!dashboard ? (
            <section className="rounded-2xl border border-line bg-card p-8 text-sm text-fg-muted">
              กำลังโหลดข้อมูลบัญชีของคุณ...
            </section>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  summary={dashboard.summary}
                  topRecommendations={dashboard.topRecommendations}
                  jobFeed={dashboard.jobFeed}
                  onOpenJobDetail={(jobId) => {
                    setSelectedJobId(jobId);
                    setActiveTab('search');
                  }}
                  onOpenRouteCompare={(jobId) => {
                    setSelectedJobId(jobId);
                    setActiveTab('routes');
                  }}
                  onRunAgentScan={handleRunAgentScan}
                  isRunningAgent={isBusy}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}

              {activeTab === 'search' && (
                <JobSearchView
                  evaluations={evaluations}
                  selectedJobId={selectedJobId}
                  onSelectJob={setSelectedJobId}
                  onRunNaturalSearch={handleRunNaturalSearch}
                  onRunStructuredFilter={handleRunStructuredFilter}
                  onToggleSave={handleToggleSave}
                  onUpdateApplication={handleUpdateApplication}
                  onOpenRouteCompare={(jobId) => {
                    setSelectedJobId(jobId);
                    setActiveTab('routes');
                  }}
                  activeFilters={activeFilters}
                  isSearching={isBusy}
                />
              )}

              {activeTab === 'routes' && dashboard.user.homeLocation && (
                <RouteComparisonView
                  origin={dashboard.user.homeLocation}
                  evaluations={evaluations}
                  selectedJobId={selectedJobId}
                  onSelectJob={setSelectedJobId}
                  onPickOriginOnMap={handlePickOriginOnMap}
                />
              )}
              {activeTab === 'routes' && !dashboard.user.homeLocation && (
                <section className="rounded-xl border border-line bg-card p-6">
                  <h2 className="font-heading text-lg font-medium text-fg">
                    ตั้งจุดเริ่มต้นก่อนดูเส้นทาง
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-fg-muted">
                    เลือกสถานีหรือใช้ GPS ด้านบน ระบบจะใช้พิกัดนั้นหาสถานีรถไฟฟ้าที่ใกล้ที่สุดและคำนวณเส้นทาง
                  </p>
                </section>
              )}

              {activeTab === 'ingest' && (
                <JobFeedView
                  configured={dashboard.jobFeed.configured}
                  lastSyncedAt={dashboard.jobFeed.lastSyncedAt}
                  syncIntervalMinutes={dashboard.jobFeed.syncIntervalMinutes}
                  totalJobs={dashboard.summary.totalJobs}
                  isBusy={isBusy}
                  initialImportUrl={pendingImport.url}
                  initialImportText={pendingImport.text}
                  onSync={() => void handleRunAgentScan()}
                  onImportedJob={async () => {
                    setPendingImport({ url: '', text: '' });
                    try {
                      window.sessionStorage.removeItem('routemind_pending_import');
                    } catch {
                      // ignore
                    }
                    await loadAll();
                    showToast('นำเข้าประกาศงานและวิเคราะห์ช่องทางติดต่อแล้ว');
                  }}
                  onOpenRouteCompare={(jobId) => {
                    setSelectedJobId(jobId);
                    setActiveTab('routes');
                  }}
                  onOpenJobDetail={(jobId) => {
                    setSelectedJobId(jobId);
                    setActiveTab('search');
                  }}
                />
              )}

              {activeTab === 'tracker' && (
                <div className="space-y-6">
                  <TrackerAlertsView
                    savedJobs={dashboard.allEvaluations.filter((e) => e.isSaved)}
                    applications={applications}
                    notifications={notifications}
                    preferences={dashboard.preferences}
                    onToggleSave={handleToggleSave}
                    onUpdateApplication={handleUpdateApplication}
                    onMarkAllRead={async () => {
                      await api.markAllNotificationsRead();
                      await loadAll();
                    }}
                    onSavePreferences={async (patch) => {
                      await api.updateUserPreferences(patch);
                      await loadAll();
                    }}
                    onOpenJobInSearch={(jobId) => {
                      setSelectedJobId(jobId);
                      setActiveTab('search');
                    }}
                  />
                  <CalendarScheduleView
                    evaluations={evaluations}
                    events={calendarEvents}
                    calendarConnected={authStatus.calendarConnected}
                    onReload={loadAll}
                  />
                </div>
              )}
            </>
          )}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="เมนูมือถือ"
          className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-line bg-sidebar px-1 py-1.5 lg:hidden"
        >
          {navItems.map(({ key, label, Icon, badge }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`relative flex min-h-[48px] cursor-pointer flex-col items-center justify-center rounded-lg px-1 text-[11px] font-medium ${
                  active ? 'text-accent' : 'text-fg-muted'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="mt-0.5 truncate">{label.split(' ')[0]}</span>
                {badge !== undefined && badge > 0 && (
                  <span className="absolute right-2 top-1 rounded-full bg-success px-1.5 text-[10px] font-bold text-ink">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Compass,
  LayoutDashboard,
  Map,
  Rss,
  Search,
} from 'lucide-react';
import type {
  ApplicationStatus,
  JobEvaluationResult,
  NotificationRecord,
  WorkDay,
  CalendarEventRecord,
} from '@routemind/shared';
import {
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

type ActiveTab = 'dashboard' | 'search' | 'routes' | 'ingest' | 'tracker';

const VALID_TABS: ActiveTab[] = ['dashboard', 'search', 'routes', 'ingest', 'tracker'];

function getInitialTabFromUrl(): ActiveTab {
  if (typeof window === 'undefined') return 'dashboard';
  const param = new URLSearchParams(window.location.search).get('tab') as ActiveTab | null;
  return param && VALID_TABS.includes(param) ? param : 'dashboard';
}

function loadErrorMessage(error: unknown): string {
  const status = error && typeof error === 'object' && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : null;
  if (status === 404) return 'API ที่กำลังรันเป็นเวอร์ชันเก่า กรุณารีสตาร์ตเซิร์ฟเวอร์ API';
  return error instanceof Error ? error.message : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ API ได้';
}

export function App() {
  const [activeTab, setActiveTabState] = useState<ActiveTab>(getInitialTabFromUrl);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [stations, setStations] = useState<TransitStationDto[]>([]);
  const [evaluations, setEvaluations] = useState<JobEvaluationResult[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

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
  const [activeFilters, setActiveFilters] = useState<SearchFilterState | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventRecord[]>([]);
  const [googleAuth, setGoogleAuth] = useState<{
    oauthConfigured: boolean;
    signedIn: boolean;
    calendarConnected: boolean;
    email: string | null;
    displayName: string | null;
  } | null>(null);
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

  const loadAll = useCallback(async () => {
    const authData = await api.getGoogleAuthStatus();
    setGoogleAuth(authData);
    if (authData.oauthConfigured && !authData.signedIn) {
      setDashboard(null);
      setEvaluations([]);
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
      if (prev) return prev;
      if (activeTab === 'routes') {
          const firstOnsite = dashData.allEvaluations.find(
          (e) => e.job.employmentType !== 'online' && Boolean(e.job.location?.nearestStationCode)
        );
        if (firstOnsite) return firstOnsite.job.id;
      }
      return dashData.allEvaluations[0]?.job.id ?? null;
    });
  }, [activeTab]);

  useEffect(() => {
    loadAll()
      .catch((err) => {
        setBannerMessage(
          loadErrorMessage(err)
        );
      })
      .finally(() => setIsInitialLoading(false));
  }, [loadAll]);

  const showToast = (msg: string) => {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((cur) => (cur === msg ? null : cur));
    }, 4500);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authResult = params.get('googleAuth');
    if (!authResult) return;
    params.delete('googleAuth');
    const query = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    void loadAll()
      .then(() => {
        showToast(authResult === 'connected' ? 'เข้าสู่ระบบและเชื่อม Google Calendar แล้ว' : 'เชื่อม Google ไม่สำเร็จ');
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'โหลดข้อมูลบัญชีไม่สำเร็จ');
      });
  }, [loadAll]);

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
      showToast(err instanceof Error ? err.message : 'รัน AI Agent ไม่สำเร็จ');
    } finally {
      setIsBusy(false);
    }
  };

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
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-ink shadow-sm">
                <Compass className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-heading text-base font-bold leading-tight text-fg">
                  RouteMind AI
                </h1>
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
                    className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors duration-150 ${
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
            <p className="font-heading font-bold text-fg">Weighted Score Formula</p>
            <p className="mt-1 leading-relaxed">
              รายได้สุทธิ 35% • เวลาเดินทาง 20% • ความเหมาะสม 20% • ความน่าเชื่อถือ 15% • ระยะทาง 10%
            </p>
          </div>
        </aside>

        {/* Mobile Top Bar */}
        <header className="flex items-center justify-between border-b border-line bg-sidebar px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-ink">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="font-heading text-sm font-bold text-fg">
              RouteMind AI
            </span>
          </div>
          <span className="text-xs font-medium text-fg-muted">
            หางานและวางแผนเดินทาง
          </span>
        </header>

        {/* Main Content Workspace */}
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1400px] flex-1 space-y-5 px-4 pb-24 pt-5 sm:px-6 lg:pb-10"
        >
          {/* Live Aria Status Toast */}
          {bannerMessage && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-accent bg-card px-4 py-3 text-sm font-semibold text-fg shadow-sm"
            >
              {bannerMessage}
            </div>
          )}

          {/* Global User Origin & PDPA Consent Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <div>
              <h1 className="font-heading text-xl font-medium text-fg">
                {{ dashboard: 'ภาพรวม', search: 'ค้นหางาน', routes: 'เส้นทางไปทำงาน', ingest: 'แหล่งประกาศสด', tracker: 'ติดตามและตารางงาน' }[activeTab]}
              </h1>
              <p className="mt-1 text-sm text-fg-muted">
                ดูประกาศตามแหล่งต้นทางและเส้นทางจากพิกัดที่ระบุ
              </p>
            </div>
            <div className="flex items-center gap-2">
              {googleAuth?.signedIn ? (
                <>
                  <span className="max-w-48 truncate text-sm text-fg-muted">
                    {googleAuth.displayName ?? googleAuth.email}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.signOutGoogle();
                      await loadAll();
                      showToast('ออกจาก Google แล้ว');
                    }}
                    className="min-h-10 cursor-pointer rounded-lg border border-line px-3 text-sm text-fg transition-colors hover:bg-well"
                  >
                    ออกจากระบบ
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!googleAuth?.oauthConfigured}
                  onClick={() => { window.location.assign(googleSignInUrl); }}
                  title={googleAuth?.oauthConfigured ? 'เข้าสู่ระบบและเชื่อม Google Calendar' : 'ต้องตั้งค่า Google OAuth ก่อน'}
                  className="min-h-10 cursor-pointer rounded-lg border border-line px-3 text-sm text-fg transition-colors hover:bg-well disabled:cursor-not-allowed disabled:text-fg-muted"
                >
                  {googleAuth?.oauthConfigured ? 'เข้าสู่ระบบด้วย Google' : 'Google ยังไม่ตั้งค่า'}
                </button>
              )}
            </div>
          </div>
          <LocationConsentBar
            user={dashboard?.user ?? null}
            stations={stations}
            onSelectOrigin={handleSelectOrigin}
            isUpdating={isBusy}
          />

          {isInitialLoading ? (
            <div className="rounded-2xl border border-line bg-card p-12 text-center text-sm font-medium text-fg-muted">
              กำลังโหลดข้อมูลประกาศและเส้นทาง...
            </div>
          ) : googleAuth?.oauthConfigured && !googleAuth.signedIn ? (
            <section className="rounded-2xl border border-line bg-card p-8 sm:p-10">
              <p className="text-sm text-fg-muted">บัญชี RouteMind</p>
              <h2 className="mt-2 font-heading text-2xl font-medium text-fg">เข้าสู่ระบบเพื่อดูงานและเชื่อมปฏิทิน</h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-fg-muted">
                เมื่อเข้าสู่ระบบด้วย Google ข้อมูลติดตามงานและวันทำงานจะผูกกับบัญชีของคุณ
              </p>
              <a href={googleSignInUrl} className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-accent px-4 text-sm font-medium text-ink transition-colors hover:bg-accent/90">
                เข้าสู่ระบบด้วย Google
              </a>
            </section>
          ) : !dashboard ? (
            <section className="rounded-2xl border border-line bg-card p-8 text-sm text-fg-muted">
              เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ลองโหลดหน้าใหม่อีกครั้ง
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
                  <h2 className="font-heading text-lg font-medium text-fg">ตั้งจุดเริ่มต้นก่อนดูเส้นทาง</h2>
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
                  isBusy={isBusy}
                  onSync={() => void handleRunAgentScan()}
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
                  calendarConnected={googleAuth?.calendarConnected ?? false}
                  onReload={loadAll}
                />
                </div>
              )}
            </>
          )}
        </main>

        {/* Mobile Bottom Navigation (<= 5 items per ui-ux-pro-max Navigation rule #9) */}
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
                className={`relative flex min-h-[48px] cursor-pointer flex-col items-center justify-center rounded-lg px-1 text-[11px] font-semibold ${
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

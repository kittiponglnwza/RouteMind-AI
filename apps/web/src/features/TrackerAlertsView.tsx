import React, { useState } from 'react';
import {
  Bell,
  Bookmark,
  CheckCheck,
  ClipboardList,
  ExternalLink,
  Sliders,
  Trash2,
} from 'lucide-react';
import type {
  ApplicationStatus,
  JobEvaluationResult,
  NotificationRecord,
  UserPreferenceRecord,
} from '@routemind/shared';
import { ScorePill, TransitBadge } from '../components/TransitBadge';

export function TrackerAlertsView({
  savedJobs,
  applications,
  notifications,
  preferences,
  onToggleSave,
  onUpdateApplication,
  onMarkAllRead,
  onSavePreferences,
  onOpenJobInSearch,
}: {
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
  notifications: NotificationRecord[];
  preferences: UserPreferenceRecord;
  onToggleSave: (jobId: string) => Promise<void>;
  onUpdateApplication: (jobId: string, status: ApplicationStatus) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onSavePreferences: (patch: Partial<UserPreferenceRecord>) => Promise<void>;
  onOpenJobInSearch: (jobId: string) => void;
}) {
  const [minWage, setMinWage] = useState(preferences.minWageDaily);
  const [maxDist, setMaxDist] = useState(preferences.maxDistanceKm);
  const [maxTime, setMaxTime] = useState(preferences.maxTravelTimeMin);
  const [autoAlert, setAutoAlert] = useState(preferences.autoAlertEnabled);
  const [prefSavedToast, setPrefSavedToast] = useState(false);

  const handlePrefSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSavePreferences({
      minWageDaily: minWage,
      maxDistanceKm: maxDist,
      maxTravelTimeMin: maxTime,
      autoAlertEnabled: autoAlert,
    });
    setPrefSavedToast(true);
    setTimeout(() => setPrefSavedToast(false), 2500);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Saved Jobs & Application Pipeline */}
      <div className="space-y-6 lg:col-span-7">
        {/* Saved Jobs */}
        <section className="rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-[#0369A1]" aria-hidden="true" />
            <h2 className="font-heading text-base font-bold text-[#0C4A6E]">
              งานที่บันทึกไว้ ({savedJobs.length})
            </h2>
          </div>

          {savedJobs.length === 0 ? (
            <p className="mt-3 text-xs text-[#475569]">
              ยังไม่มีงานที่บันทึก สามารถกดปุ่ม &ldquo;บันทึกงาน&rdquo; ในหน้าค้นหางานเพื่อเก็บไว้เปรียบเทียบได้
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {savedJobs.map((item) => (
                <div
                  key={item.job.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => onOpenJobInSearch(item.job.id)}
                      className="cursor-pointer text-left font-heading text-sm font-bold text-[#0C4A6E] hover:text-[#0369A1] hover:underline"
                    >
                      {item.job.title}
                    </button>
                    <p className="text-xs text-[#475569]">
                      {item.job.companyName ?? 'ไม่ระบุบริษัท'} • รายได้สุทธิ{' '}
                      <strong className="tabular-nums text-[#16A34A]">
                        {item.netIncomeDailyThb !== null
                          ? `฿${item.netIncomeDailyThb}/วัน`
                          : 'รอตรวจสอบ'}
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.bestRouteOption && <TransitBadge mode={item.bestRouteOption.mode} />}
                    <ScorePill score={item.totalWeightedScore} />
                    <button
                      type="button"
                      onClick={() => onToggleSave(item.job.id)}
                      aria-label={`ลบ ${item.job.title} ออกจากรายการบันทึก`}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Application Status Pipeline */}
        <section className="rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-[#0369A1]" aria-hidden="true" />
            <h2 className="font-heading text-base font-bold text-[#0C4A6E]">
              ประวัติและสถานะการสมัครงาน ({applications.length})
            </h2>
          </div>

          {applications.length === 0 ? (
            <p className="mt-3 text-xs text-[#475569]">ยังไม่มีประวัติการสมัครงาน</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {applications.map((app) => (
                <div
                  key={app.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-heading text-sm font-bold text-[#0C4A6E]">
                      {app.job_title}
                    </div>
                    <div className="text-[#475569]">
                      {app.company_name ?? 'ไม่ระบุบริษัท'} • {app.location_text ?? 'กรุงเทพฯ'}
                    </div>
                    {app.notes && <div className="text-[#0369A1]">บันทึก: {app.notes}</div>}
                    <a
                      href={app.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#475569] hover:text-[#0369A1] hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      <span>ลิงก์ประกาศต้นฉบับ</span>
                    </a>
                  </div>

                  <div>
                    <label htmlFor={`status-${app.id}`} className="sr-only">
                      เปลี่ยนสถานะการสมัคร
                    </label>
                    <select
                      id={`status-${app.id}`}
                      value={app.status}
                      onChange={(e) =>
                        void onUpdateApplication(app.job_id, e.target.value as ApplicationStatus)
                      }
                      className="min-h-[38px] cursor-pointer rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-1.5 text-xs font-semibold text-[#0C4A6E]"
                    >
                      <option value="interested">สนใจ</option>
                      <option value="applied">ส่งใบสมัครแล้ว</option>
                      <option value="interview">นัดสัมภาษณ์</option>
                      <option value="accepted">ผ่านการคัดเลือก</option>
                      <option value="rejected">ไม่ผ่าน</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Notification Center & Agent Alert Preferences */}
      <div className="space-y-6 lg:col-span-5">
        {/* Notification Center */}
        <section className="rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-[#0369A1]" aria-hidden="true" />
              <h2 className="font-heading text-base font-bold text-[#0C4A6E]">
                แจ้งเตือนงานใหม่ที่ตรงเกณฑ์ ({notifications.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0369A1] hover:bg-[#F0F9FF]"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>อ่านทั้งหมดแล้ว</span>
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            {notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => onOpenJobInSearch(n.jobId)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onOpenJobInSearch(n.jobId)}
                className={`cursor-pointer rounded-xl border p-3 text-xs transition-colors ${
                  n.isRead
                    ? 'border-slate-200 bg-white'
                    : 'border-[#0369A1] bg-[#F0F9FF]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-[#0C4A6E]">{n.title}</span>
                  {!n.isRead && (
                    <span className="shrink-0 rounded bg-[#16A34A] px-1.5 py-0.5 text-[10px] font-bold text-black">
                      ใหม่
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[#475569]">{n.message}</p>
              </div>
            ))}
          </div>
        </section>

        {/* User Preference Alert Settings */}
        <section className="rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-[#0369A1]" aria-hidden="true" />
            <h2 className="font-heading text-base font-bold text-[#0C4A6E]">
              ตั้งค่าเงื่อนไขแจ้งเตือน AI Agent ส่วนตัว
            </h2>
          </div>

          <form onSubmit={handlePrefSubmit} className="mt-4 space-y-3 text-xs">
            <div>
              <label htmlFor="pref-min-wage" className="block font-semibold text-[#0C4A6E]">
                ค่าแรงขั้นต่ำที่ต้องการแจ้งเตือน (บาท/วัน)
              </label>
              <input
                id="pref-min-wage"
                type="number"
                value={minWage}
                onChange={(e) => setMinWage(Number(e.target.value))}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pref-max-dist" className="block font-semibold text-[#0C4A6E]">
                  ระยะทางไม่เกิน (กม.)
                </label>
                <input
                  id="pref-max-dist"
                  type="number"
                  value={maxDist}
                  onChange={(e) => setMaxDist(Number(e.target.value))}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="pref-max-time" className="block font-semibold text-[#0C4A6E]">
                  เดินทางไม่เกิน (นาที)
                </label>
                <input
                  id="pref-max-time"
                  type="number"
                  value={maxTime}
                  onChange={(e) => setMaxTime(Number(e.target.value))}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm tabular-nums"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 pt-1 font-semibold text-[#0C4A6E]">
              <input
                type="checkbox"
                checked={autoAlert}
                onChange={(e) => setAutoAlert(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0369A1]"
              />
              <span>เปิดรับการแจ้งเตือนอัตโนมัติเมื่อมีประกาศงานใหม่ตรงเกณฑ์</span>
            </label>

            {prefSavedToast && (
              <p className="rounded-lg bg-emerald-50 p-2 font-semibold text-emerald-900">
                บันทึกเงื่อนไข Personal AI Job Agent เรียบร้อยแล้ว
              </p>
            )}

            <button
              type="submit"
              className="min-h-[42px] w-full cursor-pointer rounded-lg bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              บันทึกเงื่อนไขการแจ้งเตือน
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

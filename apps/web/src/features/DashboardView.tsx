import React from 'react';
import { ArrowRight, CalendarDays, ExternalLink, MapPinned, Plus, RefreshCw } from 'lucide-react';
import type { JobEvaluationResult } from '@routemind/shared';
import type { DashboardResponse } from '../lib/api';
import { ContactChips, safeExternalHref } from '../components/ContactChips';

function displayDate(value: string | null | undefined): string {
  if (!value) return 'วันที่ประกาศไม่ระบุ';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'วันที่ประกาศไม่ระบุ';
  return new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium' }).format(date);
}

function Metric({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className="border-l-2 border-line pl-4 first:border-0 first:pl-0">
      <p className="text-sm text-fg-muted">{label}</p>
      <p className="mt-1 font-heading text-2xl font-semibold tabular-nums text-fg">{value}</p>
      <p className="mt-1 text-xs text-fg-muted">{detail}</p>
    </div>
  );
}

export function DashboardView({
  summary,
  topRecommendations,
  jobFeed,
  onOpenJobDetail,
  onOpenRouteCompare,
  onRunAgentScan,
  isRunningAgent,
  onNavigateTab,
}: {
  summary: DashboardResponse['summary'];
  topRecommendations: JobEvaluationResult[];
  jobFeed: DashboardResponse['jobFeed'];
  onOpenJobDetail: (jobId: string) => void;
  onOpenRouteCompare: (jobId: string) => void;
  onRunAgentScan: () => void;
  isRunningAgent: boolean;
  onNavigateTab: (tab: 'ingest' | 'tracker') => void;
}) {
  const hasFeed = jobFeed.configured;
  const lastSynced = jobFeed.lastSyncedAt
    ? new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(jobFeed.lastSyncedAt))
    : null;

  return (
    <div className="space-y-8">
      <section className="grid gap-6 border-b border-line pb-7 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-accent">งานและการเดินทางในกรุงเทพฯ</p>
          <h2 className="mt-2 font-heading text-3xl font-medium leading-tight text-fg">
            เลือกงานจากประกาศต้นทางและเส้นทางที่พอคำนวณได้
          </h2>
          <p className="mt-3 text-sm leading-6 text-fg-muted">
            วันที่ประกาศและแหล่งที่มาจะแสดงตามข้อมูลที่ได้รับ ส่วนเวลาและค่าโดยสารรถไฟฟ้าเป็นค่าประมาณ
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('ingest')}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-ink transition-colors hover:bg-accent/90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> นำเข้าจากกลุ่ม Facebook
          </button>
          <button
            type="button"
            onClick={onRunAgentScan}
            disabled={!hasFeed || isRunningAgent}
            title={hasFeed ? 'ดึงประกาศงานล่าสุดจากแหล่งจริง' : 'ยังไม่ได้ตั้งค่าแหล่งฟีดงาน'}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-fg transition-colors hover:bg-well disabled:cursor-not-allowed disabled:text-fg-muted"
          >
            <RefreshCw className={`h-4 w-4 ${isRunningAgent ? 'animate-spin' : ''}`} aria-hidden="true" />
            {isRunningAgent ? 'กำลังดึงงานสด' : 'ดึงงานสดตอนนี้'}
          </button>
        </div>
      </section>

      <section aria-label="สถานะข้อมูลประกาศ" className="flex flex-col gap-3 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium text-fg">{hasFeed ? 'เชื่อมต่อฟีดประกาศที่กำหนดไว้' : 'ยังไม่มีฟีดประกาศอัตโนมัติ'}</p>
          <p className="mt-1 text-sm text-fg-muted">
            {hasFeed
              ? lastSynced ? `ตรวจฟีดล่าสุด ${lastSynced}` : 'ยังไม่มีประวัติการตรวจฟีด'
              : 'กำหนดฟีด JSON ที่ได้รับอนุญาตในระบบเพื่อดึงประกาศอัตโนมัติ'}
          </p>
        </div>
        <span className="text-xs text-fg-muted">ระบบไม่สร้างประกาศตัวอย่าง</span>
      </section>

      <section aria-label="สรุปงาน" className="grid grid-cols-2 gap-y-6 border-b border-line pb-6 sm:grid-cols-4 sm:gap-4">
        <Metric label="ประกาศในระบบ" value={summary.totalJobs} detail="รายการที่นำเข้าจริง" />
        <Metric label="ตรงกับเงื่อนไข" value={summary.matchedJobs} detail="คำนวณจากโปรไฟล์ปัจจุบัน" />
        <Metric label="บันทึกไว้" value={summary.savedJobs} detail="งานที่คุณเลือกติดตาม" />
        <Metric
          label="รายได้สุทธิเฉลี่ย"
          value={summary.averageNetIncomeThb > 0 ? `฿${summary.averageNetIncomeThb.toLocaleString('th-TH')}` : '—'}
          detail="ประมาณการหลังหักค่าเดินทางไปกลับ"
        />
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h3 className="font-heading text-xl font-medium text-fg">งานที่น่าดู</h3>
            <p className="mt-1 text-sm text-fg-muted">เรียงตามความเหมาะสมกับเงื่อนไขและการเดินทาง</p>
          </div>
          {topRecommendations.length > 0 && (
            <button type="button" onClick={() => onNavigateTab('tracker')} className="inline-flex items-center gap-1 text-sm text-accent hover:underline">
              งานที่บันทึกไว้ <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {topRecommendations.length === 0 ? (
          <div className="border-y border-line py-10 text-center">
            <p className="font-medium text-fg">ยังไม่มีประกาศงานในระบบ</p>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-fg-muted">
              กำหนด URL ฟีด JSON ที่ได้รับอนุญาตในเซิร์ฟเวอร์ แล้วกดดึงฟีดเพื่อโหลดประกาศล่าสุด
            </p>
            <button type="button" onClick={() => onNavigateTab('ingest')} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm font-medium text-fg hover:bg-well">
              <Plus className="h-4 w-4" aria-hidden="true" /> ตั้งค่าแหล่งงาน
            </button>
          </div>
        ) : (
          <div className="divide-y divide-line border-y border-line">
            {topRecommendations.map((evaluation) => {
              const { job, bestRouteOption: route } = evaluation;
              const href = safeExternalHref(job.sourceUrl);
              return (
                <article key={job.id} className="grid gap-4 py-5 md:grid-cols-[minmax(0,1fr)_220px] md:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                      <span>{job.companyName || 'ไม่ระบุบริษัท'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{displayDate(job.postedAt)}</span>
                      {job.sourceName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="rounded bg-well px-1.5 py-0.5 text-[11px] text-accent">
                            {job.sourceName}
                          </span>
                        </>
                      )}
                      {job.verificationStatus === 'needs_review' && <span className="text-warn">ต้องตรวจสอบรายละเอียด</span>}
                    </div>
                    <h4 className="mt-1 font-heading text-lg font-medium text-fg">{job.title}</h4>
                    <p className="mt-1 text-sm text-fg-muted">{job.locationText || 'ไม่ระบุสถานที่ทำงาน'}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                      {job.normalizedDailyWage !== null ? (
                        <span className="font-medium tabular-nums text-fg">฿{job.normalizedDailyWage.toLocaleString('th-TH')} / วัน</span>
                      ) : <span className="text-fg-muted">ไม่ระบุค่าจ้าง</span>}
                      <span className="inline-flex items-center gap-1.5 text-fg-muted">
                        <MapPinned className="h-4 w-4" aria-hidden="true" />
                        {route ? `${route.mode.toUpperCase()} · ประมาณ ${route.durationOneWayMin} นาที` : 'เลือกจุดเริ่มต้นเพื่อดูเส้นทาง'}
                      </span>
                      {href ? (
                        <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                          เปิดโพสต์ต้นทาง <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-fg-muted">ที่มา: {job.sourceName || 'ผู้ใช้เพิ่มเอง'}</span>
                      )}
                    </div>
                    {job.contactChannels.length > 0 && (
                      <div className="mt-2.5">
                        <ContactChips contacts={job.contactChannels} compact />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 md:justify-end">
                    <button type="button" onClick={() => onOpenJobDetail(job.id)} className="min-h-10 cursor-pointer rounded-lg border border-line px-3.5 text-sm font-medium text-fg hover:bg-well">
                      ดูรายละเอียด
                    </button>
                    {job.location?.nearestStationCode && job.location.geocodeConfidence !== 'unknown' && (
                      <button type="button" onClick={() => onOpenRouteCompare(job.id)} className="min-h-10 cursor-pointer rounded-lg bg-accent px-3.5 text-sm font-semibold text-ink hover:bg-accent/90">
                        ดูเส้นทาง
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <p className="flex items-start gap-2 text-xs leading-5 text-fg-muted">
        <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        วันประกาศอ้างอิงจากประกาศต้นทางเมื่อมีข้อมูล ค่าเดินทางและรายได้สุทธิเป็นค่าประมาณ และอาจต่างจากการเดินทางจริง
      </p>
    </div>
  );
}

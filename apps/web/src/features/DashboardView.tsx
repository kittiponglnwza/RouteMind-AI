import React from 'react';
import {
  ArrowRight,
  BellRing,
  BookmarkCheck,
  Bot,
  Briefcase,
  CheckCircle,
  Clock,
  ExternalLink,
  RefreshCw,
  Send,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { DashboardSummary, JobEvaluationResult } from '@routemind/shared';
import {
  EmploymentBadge,
  EmptyFieldTag,
  ScorePill,
  TransitBadge,
  VerificationBadge,
} from '../components/TransitBadge';

export function DashboardView({
  summary,
  topRecommendations,
  onOpenJobDetail,
  onOpenRouteCompare,
  onRunAgentScan,
  isRunningAgent,
  onNavigateTab,
}: {
  summary: DashboardSummary;
  topRecommendations: JobEvaluationResult[];
  onOpenJobDetail: (jobId: string) => void;
  onOpenRouteCompare: (jobId: string) => void;
  onRunAgentScan: () => Promise<void>;
  isRunningAgent: boolean;
  onNavigateTab: (tab: 'search' | 'ingest' | 'tracker') => void;
}) {
  const maxWageInChart = Math.max(
    650,
    ...topRecommendations.map((r) => r.job.normalizedDailyWage ?? 0)
  );

  return (
    <div className="space-y-6">
      {/* Personal AI Agent Status & Action Strip */}
      <section
        aria-label="สถานะ Personal AI Job Agent"
        className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm lg:flex-row lg:items-center"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-ink">
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              Personal AI Job Agent พร้อมทำงาน
            </span>
            <span className="rounded-md border border-line bg-well px-2 py-0.5 text-xs font-medium text-fg">
              AI: {summary.activeProviders.ai === 'gemini_structured' ? 'Gemini Structured API' : 'Thai NLP Engine'}
            </span>
            <span className="rounded-md border border-line bg-well px-2 py-0.5 text-xs font-medium text-fg">
              Routes: {summary.activeProviders.maps === 'google_routes_api' ? 'Google Routes API' : 'Bangkok Transit Graph'}
            </span>
            <span className="rounded-md border border-line bg-well px-2 py-0.5 text-xs font-medium text-fg">
              DB: {summary.activeProviders.database === 'postgres_configured' ? 'Supabase PostGIS' : 'SQLite 11-Table Local'}
            </span>
          </div>
          <h2 className="font-heading text-lg font-bold text-fg">
            วิเคราะห์ความคุ้มค่าจากรายได้สุทธิหลังหักค่าเดินทาง ไม่ใช่แค่ค่าแรงหน้าประกาศ
          </h2>
          <p className="text-sm text-fg-muted">
            เปรียบเทียบ BTS, MRT, รถเมล์, Grab และเดินเท้า พร้อมตรวจสอบประกาศซ้ำและความเสี่ยงมิจฉาชีพโดยอัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isRunningAgent}
            onClick={onRunAgentScan}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-success px-4 py-2.5 text-sm font-semibold text-ink transition-opacity duration-200 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRunningAgent ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isRunningAgent ? 'กำลังสแกนแหล่งงาน...' : 'รัน AI Agent ดึงงานใหม่'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('ingest')}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-2 border-accent bg-card px-4 py-2 text-sm font-semibold text-accent transition-colors duration-200 hover:bg-well"
          >
            <span>เพิ่ม URL / ข้อความประกาศ</span>
          </button>
        </div>
      </section>

      {/* KPI Cards (README §7.1) */}
      <section aria-label="ตัวชี้วัดภาพรวม" className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="text-xs font-semibold">งานที่ค้นพบทั้งหมด</span>
            <Briefcase className="h-4 w-4 text-accent" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-fg">
            {summary.totalJobs}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">ประกาศในฐานข้อมูล</p>
        </div>

        <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="text-xs font-semibold">ตรงเงื่อนไขความคุ้มค่า</span>
            <CheckCircle className="h-4 w-4 text-success" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-success">
            {summary.matchedJobs}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">ผ่านเกณฑ์ระยะทางและเวลา</p>
        </div>

        <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="text-xs font-semibold">รายได้สุทธิเฉลี่ย</span>
            <Wallet className="h-4 w-4 text-accent" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-fg">
            ฿{summary.averageNetIncomeThb.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">ต่อวัน (หักค่าเดินทางไป-กลับ)</p>
        </div>

        <div
          onClick={() => onNavigateTab('tracker')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigateTab('tracker');
            }
          }}
          className="cursor-pointer rounded-xl border border-line bg-card p-4 shadow-sm transition-colors hover:bg-well"
        >
          <div className="flex items-center justify-between text-fg-muted">
            <span className="text-xs font-semibold">บันทึก / สมัครแล้ว</span>
            <BookmarkCheck className="h-4 w-4 text-accent" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-fg">
            {summary.savedJobs} / {summary.appliedJobs}
          </p>
          <p className="mt-0.5 text-xs text-accent">คลิกเปิดกระดานติดตาม</p>
        </div>

        <div
          onClick={() => onNavigateTab('tracker')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigateTab('tracker');
            }
          }}
          className="col-span-2 cursor-pointer rounded-xl border border-line bg-card p-4 shadow-sm transition-colors hover:bg-well sm:col-span-1"
        >
          <div className="flex items-center justify-between text-fg-muted">
            <span className="text-xs font-semibold">แจ้งเตือนงานใหม่</span>
            <BellRing className="h-4 w-4 text-warn" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-fg">
            {summary.unreadNotifications}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">รายการยังไม่อ่าน</p>
        </div>
      </section>

      {/* Net Income vs Travel Cost Horizontal Bar Comparison (UI Pro Max Chart A11y Compliant) */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-bold text-fg">
              เปรียบเทียบรายได้สุทธิ vs ค่าเดินทางไป-กลับ (6 อันดับสูงสุด)
            </h3>
            <p className="text-xs text-fg-muted">
              สูตร: Net Income = Wage - Round-Trip Travel Cost | Effective Hourly = Net Income / (Working Hours + Travel Hours)
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-success">
              <span className="inline-block h-3 w-3 rounded-sm bg-success" /> รายได้สุทธิคงเหลือ
            </span>
            <span className="inline-flex items-center gap-1.5 text-warn">
              <span className="inline-block h-3 w-3 rounded-sm bg-warn" /> ค่าเดินทางไป-กลับ
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {topRecommendations.map((item) => {
            const wage = item.job.normalizedDailyWage ?? 0;
            const net = Math.max(0, item.netIncomeDailyThb ?? 0);
            const cost = item.bestRouteOption?.fareRoundTripThb ?? 0;
            const netPct = Math.min(100, Math.round((net / maxWageInChart) * 100));
            const costPct = Math.min(100 - netPct, Math.round((cost / maxWageInChart) * 100));

            return (
              <div
                key={item.job.id}
                onClick={() => onOpenJobDetail(item.job.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenJobDetail(item.job.id);
                  }
                }}
                className="cursor-pointer rounded-xl border border-line p-3 transition-colors hover:border-accent hover:bg-well/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 font-semibold text-fg">
                    <span>{item.job.title}</span>
                    <span className="text-xs font-normal text-fg-muted">
                      ({item.job.locationText ?? 'กรุงเทพฯ'})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                    <span className="font-semibold text-success">
                      สุทธิ: {item.netIncomeDailyThb !== null ? `฿${item.netIncomeDailyThb.toLocaleString()}` : 'รอตรวจสอบ'}
                    </span>
                    <span className="text-warn">ค่าเดินทางไป-กลับ: ฿{cost}</span>
                    {item.effectiveHourlyIncomeThb !== null && (
                      <span className="font-medium text-accent">
                        (฿{item.effectiveHourlyIncomeThb}/ชม.จริง)
                      </span>
                    )}
                    <span className="font-heading font-bold text-fg">
                      {Math.round(item.totalWeightedScore)} คะแนน
                    </span>
                  </div>
                </div>
                <div
                  className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-well"
                  aria-label={`รายได้สุทธิ ${net} บาท ค่าเดินทาง ${cost} บาท จากค่าแรงรวม ${wage} บาท`}
                >
                  <div
                    style={{ width: `${netPct}%` }}
                    className="bg-success transition-all duration-300"
                  />
                  <div
                    style={{ width: `${costPct}%` }}
                    className="bg-warn transition-all duration-300"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* AI Recommendation Cards (README §7.5) */}
      <section aria-label="งานที่ AI แนะนำ">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
            <h3 className="font-heading text-lg font-bold text-fg">
              งานที่ AI แนะนำตามความคุ้มค่าสูงสุดสำหรับคุณ
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('search')}
            className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-accent hover:underline"
          >
            <span>ดูและกรองทั้งหมด</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {topRecommendations.map((item) => (
            <article
              key={item.job.id}
              className="flex flex-col justify-between rounded-2xl border border-line bg-card p-5 shadow-sm transition-colors duration-200 hover:border-accent"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <EmploymentBadge type={item.job.employmentType} />
                      <VerificationBadge
                        status={item.job.verificationStatus}
                        scamRiskScore={item.job.scamRiskScore}
                      />
                    </div>
                    <h4 className="font-heading text-base font-bold text-fg">
                      {item.job.title}
                    </h4>
                    <p className="text-xs font-medium text-fg-muted">
                      {item.job.companyName ?? 'ไม่ระบุชื่อร้าน/บริษัท'} •{' '}
                      {item.job.locationText ?? 'ไม่ระบุสถานที่'}
                    </p>
                  </div>
                  <ScorePill score={item.totalWeightedScore} />
                </div>

                {/* Net Income & Travel Highlight Box */}
                <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl bg-well p-3 tabular-nums">
                  <div>
                    <span className="text-[11px] font-semibold text-fg-muted">
                      รายได้สุทธิ / วัน
                    </span>
                    <p className="font-heading text-lg font-bold text-success">
                      {item.netIncomeDailyThb !== null ? (
                        `฿${item.netIncomeDailyThb.toLocaleString()}`
                      ) : (
                        <EmptyFieldTag />
                      )}
                    </p>
                    {item.effectiveHourlyIncomeThb !== null && (
                      <span className="text-[11px] text-fg">
                        ฿{item.effectiveHourlyIncomeThb}/ชม.จริง
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-fg-muted">
                      วิธีเดินทางแนะนำ
                    </span>
                    <div className="mt-0.5">
                      {item.bestRouteOption ? (
                        <TransitBadge mode={item.bestRouteOption.mode} />
                      ) : (
                        <EmptyFieldTag text="ไม่มีข้อมูลเส้นทาง" />
                      )}
                    </div>
                    {item.bestRouteOption && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-fg-muted">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {item.bestRouteOption.durationOneWayMin} นาที (ไป-กลับ ฿
                        {item.bestRouteOption.fareRoundTripThb})
                      </span>
                    )}
                  </div>
                </div>

                {/* AI Explanation */}
                <p className="mt-3 rounded-lg border border-accent/20 bg-accent/10 p-2.5 text-xs leading-relaxed text-fg">
                  <strong className="font-semibold">เหตุผลจาก AI:</strong>{' '}
                  {item.aiRecommendationReason}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <a
                  href={item.job.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-fg-muted hover:text-accent hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ลิงก์ประกาศต้นฉบับ</span>
                </a>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenRouteCompare(item.job.id)}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-accent px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-well"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>เทียบ 5 เส้นทาง</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenJobDetail(item.job.id)}
                    className="inline-flex min-h-[38px] cursor-pointer items-center rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-ink transition-opacity hover:opacity-90"
                  >
                    รายละเอียด
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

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
        className="flex flex-col justify-between gap-4 rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm lg:flex-row lg:items-center"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0369A1] px-2.5 py-1 text-xs font-semibold text-white">
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              Personal AI Job Agent พร้อมทำงาน
            </span>
            <span className="rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2 py-0.5 text-xs font-medium text-[#0C4A6E]">
              AI: {summary.activeProviders.ai === 'gemini_structured' ? 'Gemini Structured API' : 'Thai NLP Engine'}
            </span>
            <span className="rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2 py-0.5 text-xs font-medium text-[#0C4A6E]">
              Routes: {summary.activeProviders.maps === 'google_routes_api' ? 'Google Routes API' : 'Bangkok Transit Graph'}
            </span>
            <span className="rounded-md border border-[#BAE6FD] bg-[#F0F9FF] px-2 py-0.5 text-xs font-medium text-[#0C4A6E]">
              DB: {summary.activeProviders.database === 'postgres_configured' ? 'Supabase PostGIS' : 'SQLite 11-Table Local'}
            </span>
          </div>
          <h2 className="font-heading text-lg font-bold text-[#0C4A6E]">
            วิเคราะห์ความคุ้มค่าจากรายได้สุทธิหลังหักค่าเดินทาง ไม่ใช่แค่ค่าแรงหน้าประกาศ
          </h2>
          <p className="text-sm text-[#475569]">
            เปรียบเทียบ BTS, MRT, รถเมล์, Grab และเดินเท้า พร้อมตรวจสอบประกาศซ้ำและความเสี่ยงมิจฉาชีพโดยอัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isRunningAgent}
            onClick={onRunAgentScan}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-black transition-opacity duration-200 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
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
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-2 border-[#0369A1] bg-white px-4 py-2 text-sm font-semibold text-[#0369A1] transition-colors duration-200 hover:bg-[#F0F9FF]"
          >
            <span>เพิ่ม URL / ข้อความประกาศ</span>
          </button>
        </div>
      </section>

      {/* KPI Cards (README §7.1) */}
      <section aria-label="ตัวชี้วัดภาพรวม" className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#BAE6FD] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[#475569]">
            <span className="text-xs font-semibold">งานที่ค้นพบทั้งหมด</span>
            <Briefcase className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-[#0C4A6E]">
            {summary.totalJobs}
          </p>
          <p className="mt-0.5 text-xs text-[#475569]">ประกาศในฐานข้อมูล</p>
        </div>

        <div className="rounded-xl border border-[#BAE6FD] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[#475569]">
            <span className="text-xs font-semibold">ตรงเงื่อนไขความคุ้มค่า</span>
            <CheckCircle className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-[#15803D]">
            {summary.matchedJobs}
          </p>
          <p className="mt-0.5 text-xs text-[#475569]">ผ่านเกณฑ์ระยะทางและเวลา</p>
        </div>

        <div className="rounded-xl border border-[#BAE6FD] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[#475569]">
            <span className="text-xs font-semibold">รายได้สุทธิเฉลี่ย</span>
            <Wallet className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-[#0C4A6E]">
            ฿{summary.averageNetIncomeThb.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs text-[#475569]">ต่อวัน (หักค่าเดินทางไป-กลับ)</p>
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
          className="cursor-pointer rounded-xl border border-[#BAE6FD] bg-white p-4 shadow-sm transition-colors hover:bg-[#F0F9FF]"
        >
          <div className="flex items-center justify-between text-[#475569]">
            <span className="text-xs font-semibold">บันทึก / สมัครแล้ว</span>
            <BookmarkCheck className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-[#0C4A6E]">
            {summary.savedJobs} / {summary.appliedJobs}
          </p>
          <p className="mt-0.5 text-xs text-[#0369A1]">คลิกเปิดกระดานติดตาม</p>
        </div>

        <div
          onClick={() => onNavigateTab('tracker')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && onNavigateTab('tracker')}
          className="col-span-2 cursor-pointer rounded-xl border border-[#BAE6FD] bg-white p-4 shadow-sm transition-colors hover:bg-[#F0F9FF] sm:col-span-1"
        >
          <div className="flex items-center justify-between text-[#475569]">
            <span className="text-xs font-semibold">แจ้งเตือนงานใหม่</span>
            <BellRing className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-heading text-2xl font-bold tabular-nums text-[#0C4A6E]">
            {summary.unreadNotifications}
          </p>
          <p className="mt-0.5 text-xs text-[#475569]">รายการยังไม่อ่าน</p>
        </div>
      </section>

      {/* Net Income vs Travel Cost Horizontal Bar Comparison (UI Pro Max Chart A11y Compliant) */}
      <section className="rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-bold text-[#0C4A6E]">
              เปรียบเทียบรายได้สุทธิ vs ค่าเดินทางไป-กลับ (6 อันดับสูงสุด)
            </h3>
            <p className="text-xs text-[#475569]">
              สูตร: Net Income = Wage - Round-Trip Travel Cost | Effective Hourly = Net Income / (Working Hours + Travel Hours)
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-emerald-800">
              <span className="inline-block h-3 w-3 rounded-sm bg-[#16A34A]" /> รายได้สุทธิคงเหลือ
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-800">
              <span className="inline-block h-3 w-3 rounded-sm bg-amber-500" /> ค่าเดินทางไป-กลับ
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
                onKeyDown={(e) => e.key === 'Enter' && onOpenJobDetail(item.job.id)}
                className="cursor-pointer rounded-xl border border-slate-200 p-3 transition-colors hover:border-[#0369A1] hover:bg-[#F0F9FF]/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 font-semibold text-[#0C4A6E]">
                    <span>{item.job.title}</span>
                    <span className="text-xs font-normal text-[#475569]">
                      ({item.job.locationText ?? 'กรุงเทพฯ'})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                    <span className="font-semibold text-emerald-800">
                      สุทธิ: {item.netIncomeDailyThb !== null ? `฿${item.netIncomeDailyThb.toLocaleString()}` : 'รอตรวจสอบ'}
                    </span>
                    <span className="text-amber-800">ค่าเดินทางไป-กลับ: ฿{cost}</span>
                    {item.effectiveHourlyIncomeThb !== null && (
                      <span className="font-medium text-[#0369A1]">
                        (฿{item.effectiveHourlyIncomeThb}/ชม.จริง)
                      </span>
                    )}
                    <span className="font-heading font-bold text-[#0C4A6E]">
                      {Math.round(item.totalWeightedScore)} คะแนน
                    </span>
                  </div>
                </div>
                <div
                  className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-slate-100"
                  aria-label={`รายได้สุทธิ ${net} บาท ค่าเดินทาง ${cost} บาท จากค่าแรงรวม ${wage} บาท`}
                >
                  <div
                    style={{ width: `${netPct}%` }}
                    className="bg-[#16A34A] transition-all duration-300"
                  />
                  <div
                    style={{ width: `${costPct}%` }}
                    className="bg-amber-500 transition-all duration-300"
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
            <Sparkles className="h-5 w-5 text-[#0369A1]" aria-hidden="true" />
            <h3 className="font-heading text-lg font-bold text-[#0C4A6E]">
              งานที่ AI แนะนำตามความคุ้มค่าสูงสุดสำหรับคุณ
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('search')}
            className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-[#0369A1] hover:underline"
          >
            <span>ดูและกรองทั้งหมด</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {topRecommendations.map((item) => (
            <article
              key={item.job.id}
              className="flex flex-col justify-between rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm transition-colors duration-200 hover:border-[#0369A1]"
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
                    <h4 className="font-heading text-base font-bold text-[#0C4A6E]">
                      {item.job.title}
                    </h4>
                    <p className="text-xs font-medium text-[#475569]">
                      {item.job.companyName ?? 'ไม่ระบุชื่อร้าน/บริษัท'} •{' '}
                      {item.job.locationText ?? 'ไม่ระบุสถานที่'}
                    </p>
                  </div>
                  <ScorePill score={item.totalWeightedScore} />
                </div>

                {/* Net Income & Travel Highlight Box */}
                <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl bg-[#F0F9FF] p-3 tabular-nums">
                  <div>
                    <span className="text-[11px] font-semibold text-[#475569]">
                      รายได้สุทธิ / วัน
                    </span>
                    <p className="font-heading text-lg font-bold text-[#15803D]">
                      {item.netIncomeDailyThb !== null ? (
                        `฿${item.netIncomeDailyThb.toLocaleString()}`
                      ) : (
                        <EmptyFieldTag />
                      )}
                    </p>
                    {item.effectiveHourlyIncomeThb !== null && (
                      <span className="text-[11px] text-[#0C4A6E]">
                        ฿{item.effectiveHourlyIncomeThb}/ชม.จริง
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-[#475569]">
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
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#475569]">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {item.bestRouteOption.durationOneWayMin} นาที (ไป-กลับ ฿
                        {item.bestRouteOption.fareRoundTripThb})
                      </span>
                    )}
                  </div>
                </div>

                {/* AI Explanation */}
                <p className="mt-3 rounded-lg border border-sky-100 bg-sky-50/70 p-2.5 text-xs leading-relaxed text-[#0C4A6E]">
                  <strong className="font-semibold">เหตุผลจาก AI:</strong>{' '}
                  {item.aiRecommendationReason}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <a
                  href={item.job.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0369A1] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ลิงก์ประกาศต้นฉบับ</span>
                </a>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenRouteCompare(item.job.id)}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-[#0369A1] px-3 py-1.5 text-xs font-semibold text-[#0369A1] transition-colors hover:bg-[#F0F9FF]"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>เทียบ 5 เส้นทาง</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenJobDetail(item.job.id)}
                    className="inline-flex min-h-[38px] cursor-pointer items-center rounded-lg bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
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

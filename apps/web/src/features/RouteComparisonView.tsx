import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Navigation,
  Repeat,
  Wallet,
} from 'lucide-react';
import {
  type JobEvaluationResult,
  type LocationPoint,
  type RouteOptionRecord,
  calculateEffectiveHourlyIncome,
  calculateNetIncome,
} from '@routemind/shared';
import { BangkokRouteMap } from '../components/BangkokRouteMap';
import { EmptyFieldTag, TransitBadge } from '../components/TransitBadge';

export function RouteComparisonView({
  origin,
  evaluations,
  selectedJobId,
  onSelectJob,
  onPickOriginOnMap,
}: {
  origin: LocationPoint;
  evaluations: JobEvaluationResult[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  onPickOriginOnMap: (lat: number, lng: number) => void;
}) {
  const activeEval =
    evaluations.find((e) => e.job.id === selectedJobId) ?? evaluations[0] ?? null;
  const plan = activeEval?.routePlan ?? null;
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);

  const activeOption: RouteOptionRecord | null =
    plan?.options.find((o) => o.id === selectedOptionId) ??
    plan?.options.find((o) => o.id === plan.recommendedOptionId) ??
    plan?.options[0] ??
    null;

  return (
    <div className="space-y-5">
      {/* Job Selector Header */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#BAE6FD] bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-semibold uppercase text-[#475569]">
            เปรียบเทียบเส้นทางและค่าเดินทางไปสถานที่ทำงาน (5 รูปแบบ)
          </span>
          <h2 className="font-heading text-lg font-bold text-[#0C4A6E]">
            {activeEval ? activeEval.job.title : 'เลือกตำแหน่งงานเพื่อดูเส้นทาง'}
          </h2>
          {activeEval && (
            <p className="text-xs text-[#475569]">
              จาก <strong>{origin.label}</strong> →{' '}
              <strong>{activeEval.job.locationText ?? 'สถานที่ทำงาน'}</strong>
              {plan && ` (ระยะเส้นตรง ${plan.straightDistanceKm} กม.)`}
            </p>
          )}
        </div>

        <div className="min-w-[260px]">
          <label htmlFor="route-job-picker" className="block text-xs font-semibold text-[#475569]">
            เลือกงานที่ต้องการเปรียบเทียบเส้นทาง
          </label>
          <select
            id="route-job-picker"
            value={activeEval?.job.id ?? ''}
            onChange={(e) => {
              onSelectJob(e.target.value);
              setSelectedOptionId(null);
            }}
            className="mt-1 min-h-[42px] w-full cursor-pointer rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-sm font-semibold text-[#0C4A6E]"
          >
            {evaluations.map((ev) => (
              <option key={ev.job.id} value={ev.job.id}>
                [{Math.round(ev.totalWeightedScore)} คะแนน] {ev.job.title} (
                {ev.job.locationText ?? 'ไม่ระบุ'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Interactive Map */}
      <BangkokRouteMap
        origin={origin}
        evaluations={evaluations}
        selectedJobId={activeEval?.job.id ?? null}
        onSelectJob={(id) => {
          onSelectJob(id);
          setSelectedOptionId(null);
        }}
        onPickOriginOnMap={onPickOriginOnMap}
      />

      {/* 5-Mode Side-by-Side Comparison Cards & Table (README §3.5 & §7.4) */}
      {activeEval && plan && (
        <section className="space-y-4 rounded-2xl border border-[#BAE6FD] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-base font-bold text-[#0C4A6E]">
                ตารางเปรียบเทียบวิธีเดินทางและรายได้สุทธิคงเหลือ
              </h3>
              <p className="text-xs text-[#475569]">
                แหล่งข้อมูลเส้นทาง:{' '}
                <strong>
                  {plan.providerSource === 'google_routes_api'
                    ? 'Google Maps Routes API + Bangkok Fare Engine'
                    : 'Bangkok Multi-Modal Transit Engine'}
                </strong>{' '}
                | คำนวณเมื่อ: {new Date(plan.calculatedAt).toLocaleString('th-TH')}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-[#BAE6FD] bg-[#F0F9FF] text-xs font-bold text-[#0C4A6E]">
                  <th className="px-3 py-2.5">รูปแบบเดินทาง</th>
                  <th className="px-3 py-2.5">ต้นทาง → ปลายทาง</th>
                  <th className="px-3 py-2.5">เวลา (ขาเดียว)</th>
                  <th className="px-3 py-2.5">เปลี่ยนสาย</th>
                  <th className="px-3 py-2.5">ค่าโดยสารไป-กลับ</th>
                  <th className="px-3 py-2.5">รายได้สุทธิ / วัน</th>
                  <th className="px-3 py-2.5">รายได้ / ชม.จริง</th>
                  <th className="px-3 py-2.5">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plan.options.map((opt) => {
                  const isRec = opt.id === plan.recommendedOptionId;
                  const isChosen = activeOption?.id === opt.id;
                  const netForOpt = calculateNetIncome(
                    activeEval.job.normalizedDailyWage,
                    opt.fareRoundTripThb
                  );
                  const hourlyForOpt = calculateEffectiveHourlyIncome(
                    netForOpt,
                    activeEval.job.workingHoursPerDay,
                    opt.durationOneWayMin * 2
                  );

                  return (
                    <tr
                      key={opt.id}
                      tabIndex={0}
                      onClick={() => setSelectedOptionId(opt.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedOptionId(opt.id);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        isChosen ? 'bg-sky-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TransitBadge mode={opt.mode} />
                          {isRec && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#16A34A] px-1.5 py-0.5 text-[10px] font-bold text-black">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              แนะนำ
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#0C4A6E]">
                        <div className="font-semibold">{opt.summaryLabel}</div>
                        <div className="text-[#475569]">
                          {opt.distanceKm} กม.{' '}
                          {opt.stationOrStopCount > 0 && `• ${opt.stationOrStopCount} สถานี/ป้าย`}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-semibold text-[#0C4A6E]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#0369A1]" aria-hidden="true" />
                          {opt.durationOneWayMin} นาที
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#475569]">
                        <span className="inline-flex items-center gap-1">
                          <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                          {opt.transfersCount} ครั้ง
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-amber-800">฿{opt.fareRoundTripThb}</div>
                        <div className="text-[11px] text-[#475569]">
                          (ขาละ ฿{opt.fareOneWayThb})
                        </div>
                      </td>
                      <td className="px-3 py-3 font-heading font-bold text-[#15803D]">
                        {netForOpt !== null ? (
                          <span className="inline-flex items-center gap-1">
                            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />฿
                            {netForOpt.toLocaleString()}
                          </span>
                        ) : (
                          <EmptyFieldTag />
                        )}
                      </td>
                      <td className="px-3 py-3 font-semibold text-[#0369A1]">
                        {hourlyForOpt !== null ? `฿${hourlyForOpt}/ชม.` : '-'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOptionId(opt.id)}
                            className="min-h-[36px] cursor-pointer rounded-lg border border-[#0369A1] px-2.5 py-1 text-xs font-semibold text-[#0369A1] hover:bg-[#F0F9FF]"
                          >
                            ดูขั้นตอน
                          </button>
                          {opt.deepLinkUrl && (
                            <a
                              href={opt.deepLinkUrl}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                            >
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>เปิดแอป Grab</span>
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Step-by-Step Timeline for Selected Option */}
          {activeOption && (
            <div className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 font-heading text-sm font-bold text-[#0C4A6E]">
                  <Navigation className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
                  <span>ขั้นตอนการเดินทาง: {activeOption.summaryLabel}</span>
                </h4>
                <span className="text-xs font-semibold tabular-nums text-[#0369A1]">
                  รวมขาเดียว {activeOption.durationOneWayMin} นาที • ไป-กลับ ฿
                  {activeOption.fareRoundTripThb}
                </span>
              </div>

              <ol className="mt-3 space-y-2 text-xs text-[#0C4A6E]">
                {activeOption.steps.map((st, idx) => (
                  <li
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 shadow-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0369A1] text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <TransitBadge mode={st.mode} />
                      <span className="font-medium">{st.instruction}</span>
                    </div>
                    <span className="tabular-nums text-[#475569]">
                      {st.durationMin} นาที • {st.distanceKm} กม. • ฿{st.fareThb}
                    </span>
                  </li>
                ))}
              </ol>

              <p className="mt-3 flex items-start gap-1.5 text-[11px] text-[#475569]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0369A1]" aria-hidden="true" />
                <span>หมายเหตุ: {activeOption.disclaimerText}</span>
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

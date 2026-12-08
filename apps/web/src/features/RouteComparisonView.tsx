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
import { ContactChips, safeExternalHref } from '../components/ContactChips';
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
  const routeableEvaluations = evaluations.filter(
    (evaluation) => evaluation.job.location?.nearestStationCode && evaluation.routePlan?.options.length
  );
  const activeEval =
    routeableEvaluations.find((e) => e.job.id === selectedJobId) ??
    routeableEvaluations[0] ??
    null;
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
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-card p-4 shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-medium text-fg-muted">
            เส้นทางรถไฟฟ้าจากตำแหน่งที่เลือก
          </span>
          <h2 className="font-heading text-lg font-bold text-fg">
            {activeEval ? activeEval.job.title : 'เลือกตำแหน่งงานเพื่อดูเส้นทาง'}
          </h2>
          {activeEval && (
            <div className="mt-1 space-y-2">
              <p className="text-xs text-fg-muted">
                จาก <strong>{origin.label}</strong> →{' '}
                <strong>{activeEval.job.locationText ?? 'สถานที่ทำงาน'}</strong>
                {plan && ` (ระยะเส้นตรง ${plan.straightDistanceKm} กม.)`}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {safeExternalHref(activeEval.job.sourceUrl) && (
                  <a
                    href={safeExternalHref(activeEval.job.sourceUrl)!}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent/20"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    <span>เปิดโพสต์ต้นทาง</span>
                  </a>
                )}
                <ContactChips contacts={activeEval.job.contactChannels} compact />
              </div>
            </div>
          )}
        </div>

        <div className="min-w-[260px]">
          <label htmlFor="route-job-picker" className="block text-xs font-semibold text-fg-muted">
            เลือกงานที่ต้องการเปรียบเทียบเส้นทาง
          </label>
          <select
            id="route-job-picker"
            value={activeEval?.job.id ?? ''}
            onChange={(e) => {
              onSelectJob(e.target.value);
              setSelectedOptionId(null);
            }}
            className="mt-1 min-h-[42px] w-full cursor-pointer rounded-lg border border-line bg-well px-3 py-2 text-sm font-semibold text-fg"
          >
            {routeableEvaluations.length === 0 && <option value="">ไม่มีงานที่มีพิกัดสถานีให้วางเส้นทาง</option>}
            {routeableEvaluations.map((ev) => (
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
        selectedRouteOption={activeOption}
        onSelectJob={(id) => {
          onSelectJob(id);
          setSelectedOptionId(null);
        }}
        onPickOriginOnMap={onPickOriginOnMap}
      />

      {routeableEvaluations.length === 0 && (
        <section className="border-y border-line py-8">
          <h3 className="font-medium text-fg">ยังวางเส้นทางรถไฟฟ้าไม่ได้</h3>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-fg-muted">
            ต้องมีจุดเริ่มต้นที่เลือกไว้ และประกาศงานที่ระบุพิกัดซึ่งเชื่อมกับสถานีในโครงข่าย ระบบจะซ่อนเส้นทางเมื่อระบุตำแหน่งหรือสถานีไม่ได้
          </p>
        </section>
      )}

      {activeEval && plan && (
        <section className="space-y-4 rounded-2xl border border-line bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-base font-medium text-fg">
                BTS และ MRT ที่เชื่อมต่อได้จากพิกัดนี้
              </h3>
              <p className="text-xs leading-5 text-fg-muted">
                เส้นทึบแสดงลำดับสถานีจากโครงข่ายในระบบ เส้นประเป็นช่วงต่อจากจุดเริ่มต้นหรือไปที่ทำงาน เวลาและค่าโดยสารเป็นค่าประมาณ ไม่ใช่ข้อมูลรถหรือการจราจรสด
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm tabular-nums">
              <thead>
                <tr className="border-b border-line bg-well text-xs font-bold text-fg">
                  <th className="px-3 py-2.5">รูปแบบเดินทาง</th>
                  <th className="px-3 py-2.5">สถานีต้นทาง → ปลายทาง</th>
                  <th className="px-3 py-2.5">เวลาโดยประมาณ</th>
                  <th className="px-3 py-2.5">เปลี่ยนสาย</th>
                  <th className="px-3 py-2.5">ค่าโดยสารไป-กลับโดยประมาณ</th>
                  <th className="px-3 py-2.5">รายได้หลังหักค่าเดินทางโดยประมาณ</th>
                  <th className="px-3 py-2.5">รายได้ / ชม.โดยประมาณ</th>
                  <th className="px-3 py-2.5">รายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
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
                        isChosen ? 'bg-accent/10' : 'hover:bg-well'
                      }`}
                    >
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <TransitBadge mode={opt.mode} />
                          {isRec && (
                            <span className="inline-flex items-center gap-1 rounded bg-success px-1.5 py-0.5 text-[10px] font-bold text-ink">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              แนะนำ
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-fg">
                        <div className="font-semibold">{opt.summaryLabel}</div>
                        <div className="text-fg-muted">
                          {opt.distanceKm} กม.{' '}
                          {opt.stationOrStopCount > 0 && `• ${opt.stationOrStopCount} สถานี/ป้าย`}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-semibold text-fg">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          {opt.durationOneWayMin} นาที
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-fg-muted">
                        <span className="inline-flex items-center gap-1">
                          <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                          {opt.transfersCount} ครั้ง
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-warn">฿{opt.fareRoundTripThb}</div>
                        <div className="text-[11px] text-fg-muted">
                          (ขาละ ฿{opt.fareOneWayThb})
                        </div>
                      </td>
                      <td className="px-3 py-3 font-heading font-bold text-success">
                        {netForOpt !== null ? (
                          <span className="inline-flex items-center gap-1">
                            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />฿
                            {netForOpt.toLocaleString()}
                          </span>
                        ) : (
                          <EmptyFieldTag />
                        )}
                      </td>
                      <td className="px-3 py-3 font-semibold text-accent">
                        {hourlyForOpt !== null ? `฿${hourlyForOpt}/ชม.` : '-'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOptionId(opt.id)}
                            className="min-h-[36px] cursor-pointer rounded-lg border border-accent px-2.5 py-1 text-xs font-semibold text-accent hover:bg-well"
                          >
                            ดูขั้นตอน
                          </button>
                          {opt.deepLinkUrl && (
                            <a
                              href={opt.deepLinkUrl}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-success px-2.5 py-1.5 text-xs font-semibold text-ink hover:opacity-90"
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
            <div className="rounded-xl border border-line bg-well p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 font-heading text-sm font-bold text-fg">
                  <Navigation className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>ขั้นตอนการเดินทาง: {activeOption.summaryLabel}</span>
                </h4>
                <span className="text-xs font-semibold tabular-nums text-accent">
                  รวมขาเดียว {activeOption.durationOneWayMin} นาที • ไป-กลับ ฿
                  {activeOption.fareRoundTripThb}
                </span>
              </div>

              <ol className="mt-3 space-y-2 text-xs text-fg">
                {activeOption.steps.map((st, idx) => (
                  <li
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 shadow-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-ink">
                        {idx + 1}
                      </span>
                      <TransitBadge mode={st.mode} />
                      <span className="font-medium">{st.instruction}</span>
                    </div>
                    <span className="tabular-nums text-fg-muted">
                      {st.durationMin} นาที • {st.distanceKm} กม. • ฿{st.fareThb}
                    </span>
                  </li>
                ))}
              </ol>

              <p className="mt-3 flex items-start gap-1.5 text-[11px] text-fg-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>หมายเหตุ: {activeOption.disclaimerText}</span>
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

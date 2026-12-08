import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  ApplicationStatus,
  EmploymentType,
  JobEvaluationResult,
  TransportMode,
  WorkDay,
} from '@routemind/shared';
import type { SearchFilterState } from '../lib/api';
import {
  EmploymentBadge,
  EmptyFieldTag,
  ScorePill,
  TransitBadge,
  VerificationBadge,
} from '../components/TransitBadge';
import { ContactChips, safeExternalHref } from '../components/ContactChips';

const SAMPLE_NL_PROMPTS = [
  'หางานพาร์ตไทม์วันเสาร์และอาทิตย์ ค่าแรงขั้นต่ำ 400 บาทต่อวัน อยู่ห่างจากตำแหน่งปัจจุบันไม่เกิน 10 กิโลเมตร และใช้เวลาเดินทางไม่เกิน 45 นาที',
  'หางานบาริสต้าหรือคาเฟ่ พาร์ตไทม์ ค่าแรงขั้นต่ำ 500 บาท เดินทางด้วย BTS ไม่เกิน 30 นาที',
  'หางานออนไลน์ Work From Home เสาร์และอาทิตย์ ค่าแรงขั้นต่ำ 450 บาท',
  'หางานประจำ จันทร์-ศุกร์ ห่างไม่เกิน 8 กม.',
];

const WORK_DAY_LABELS: Array<{ key: WorkDay; label: string }> = [
  { key: 'saturday', label: 'เสาร์' },
  { key: 'sunday', label: 'อาทิตย์' },
  { key: 'monday', label: 'จันทร์' },
  { key: 'tuesday', label: 'อังคาร' },
  { key: 'wednesday', label: 'พุธ' },
  { key: 'thursday', label: 'พฤหัสบดี' },
  { key: 'friday', label: 'ศุกร์' },
];

export function JobSearchView({
  evaluations,
  selectedJobId,
  onSelectJob,
  onRunNaturalSearch,
  onRunStructuredFilter,
  onToggleSave,
  onUpdateApplication,
  onOpenRouteCompare,
  activeFilters,
  isSearching,
}: {
  evaluations: JobEvaluationResult[];
  selectedJobId: string | null;
  onSelectJob: (id: string) => void;
  onRunNaturalSearch: (prompt: string) => Promise<void>;
  onRunStructuredFilter: (params: {
    employmentType?: string;
    minWageDaily?: number;
    workDays?: WorkDay[];
    maxDistanceKm?: number;
    maxTravelTimeMin?: number;
    mode?: string;
    keyword?: string;
  }) => Promise<void>;
  onToggleSave: (jobId: string) => Promise<void>;
  onUpdateApplication: (jobId: string, status: ApplicationStatus) => Promise<void>;
  onOpenRouteCompare: (jobId: string) => void;
  activeFilters: SearchFilterState | null;
  isSearching: boolean;
}) {
  const [nlPrompt, setNlPrompt] = useState(SAMPLE_NL_PROMPTS[0]);
  const [empType, setEmpType] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [minWage, setMinWage] = useState<number>(activeFilters?.minWageDaily ?? 400);
  const [maxDist, setMaxDist] = useState<number>(activeFilters?.maxDistanceKm ?? 12);
  const [maxTime, setMaxTime] = useState<number>(activeFilters?.maxTravelTimeMin ?? 45);
  const [modeFilter, setModeFilter] = useState<string>('');
  const [selectedDays, setSelectedDays] = useState<WorkDay[]>(
    activeFilters?.workDays ?? ['saturday', 'sunday']
  );
  const [onlyMatched, setOnlyMatched] = useState<boolean>(false);

  useEffect(() => {
    if (!activeFilters) return;
    setEmpType(activeFilters.employmentTypes.length === 1 ? activeFilters.employmentTypes[0] : '');
    setMinWage(activeFilters.minWageDaily);
    setMaxDist(activeFilters.maxDistanceKm);
    setMaxTime(activeFilters.maxTravelTimeMin);
    setSelectedDays(activeFilters.workDays);
    setModeFilter(activeFilters.preferredModes.length === 1 ? activeFilters.preferredModes[0] : '');
    setKeyword(activeFilters.keywords.join(' '));
  }, [activeFilters]);

  const selectedEval =
    evaluations.find((e) => e.job.id === selectedJobId) ?? evaluations[0] ?? null;

  const displayedList = onlyMatched
    ? evaluations.filter((e) => e.matchPassed)
    : evaluations;

  const toggleDay = (day: WorkDay) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleApplyStructured = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRunStructuredFilter({
      employmentType: empType || undefined,
      minWageDaily: minWage,
      workDays: selectedDays,
      maxDistanceKm: maxDist,
      maxTravelTimeMin: maxTime,
      mode: modeFilter || undefined,
      keyword: keyword.trim() || undefined,
    });
  };

  const handleNaturalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlPrompt.trim()) return;
    await onRunNaturalSearch(nlPrompt.trim());
  };

  return (
    <div className="space-y-5">
      {/* Natural Language AI Search Box (README §2.1 & Phase 4) */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-sm">
        <form onSubmit={handleNaturalSubmit} className="space-y-3">
          <label
            htmlFor="nl-search-input"
            className="flex items-center gap-2 font-heading text-sm font-bold text-fg"
          >
            <span>ค้นหางานด้วยคำบรรยาย</span>
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="nl-search-input"
              type="text"
              value={nlPrompt}
              onChange={(e) => setNlPrompt(e.target.value)}
              placeholder="พิมพ์ความต้องการ เช่น หางานพาร์ตไทม์เสาร์-อาทิตย์ ค่าแรง 450+ ห่างไม่เกิน 10 กม..."
              className="min-h-[46px] flex-1 rounded-lg border border-line bg-well px-4 py-2.5 text-sm text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
            <button
              type="submit"
              disabled={isSearching}
              className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-success px-5 py-2.5 text-sm font-semibold text-ink transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{isSearching ? 'กำลังค้นหา...' : 'ค้นหาและจัดอันดับ'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs font-semibold text-fg-muted">ตัวอย่างคำสั่ง:</span>
            {SAMPLE_NL_PROMPTS.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setNlPrompt(sample);
                  void onRunNaturalSearch(sample);
                }}
                className="cursor-pointer rounded-md border border-line bg-well px-2.5 py-1 text-left text-xs font-medium text-accent transition-colors hover:bg-accent/15"
              >
                {sample.length > 52 ? `${sample.slice(0, 52)}...` : sample}
              </button>
            ))}
          </div>
        </form>

        {/* Always-Visible Structured Filter Strip (MASTER.md: No hidden filters!) */}
        <form
          onSubmit={handleApplyStructured}
          className="mt-4 border-t border-line pt-4"
          aria-label="ตัวกรองเงื่อนไขแบบละเอียด"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label htmlFor="filter-keyword" className="block text-xs font-semibold text-fg-muted">
                คำค้นหาตำแหน่ง/ย่าน
              </label>
              <input
                id="filter-keyword"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="เช่น บาริสต้า, สยาม"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-line bg-well px-3 py-1.5 text-sm text-fg"
              />
            </div>

            <div>
              <label htmlFor="filter-emp-type" className="block text-xs font-semibold text-fg-muted">
                ประเภทงาน
              </label>
              <select
                id="filter-emp-type"
                value={empType}
                onChange={(e) => setEmpType(e.target.value as EmploymentType | '')}
                className="mt-1 min-h-[42px] w-full cursor-pointer rounded-lg border border-line bg-well px-3 py-1.5 text-sm text-fg"
              >
                <option value="">ทุกประเภท (พาร์ตไทม์/ประจำ/ออนไลน์)</option>
                <option value="part_time">พาร์ตไทม์ (Part-time)</option>
                <option value="full_time">งานประจำ (Full-time)</option>
                <option value="online">ออนไลน์ (Work From Home)</option>
              </select>
            </div>

            <div>
              <label htmlFor="filter-min-wage" className="block text-xs font-semibold text-fg-muted">
                ค่าแรงขั้นต่ำ (บาท/วัน): <strong className="tabular-nums text-fg">฿{minWage}</strong>
              </label>
              <input
                id="filter-min-wage"
                type="number"
                min={0}
                step={50}
                value={minWage}
                onChange={(e) => setMinWage(Number(e.target.value))}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-line bg-well px-3 py-1.5 text-sm tabular-nums text-fg"
              />
            </div>

            <div>
              <label htmlFor="filter-max-dist" className="block text-xs font-semibold text-fg-muted">
                ระยะทางสูงสุด (กม.): <strong className="tabular-nums text-fg">{maxDist} กม.</strong>
              </label>
              <input
                id="filter-max-dist"
                type="number"
                min={1}
                max={50}
                value={maxDist}
                onChange={(e) => setMaxDist(Number(e.target.value))}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-line bg-well px-3 py-1.5 text-sm tabular-nums text-fg"
              />
            </div>

            <div>
              <label htmlFor="filter-max-time" className="block text-xs font-semibold text-fg-muted">
                เวลาเดินทางสูงสุด (นาที): <strong className="tabular-nums text-fg">{maxTime} น.</strong>
              </label>
              <input
                id="filter-max-time"
                type="number"
                min={5}
                max={180}
                step={5}
                value={maxTime}
                onChange={(e) => setMaxTime(Number(e.target.value))}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-line bg-well px-3 py-1.5 text-sm tabular-nums text-fg"
              />
            </div>

            <div>
              <label htmlFor="filter-mode" className="block text-xs font-semibold text-fg-muted">
                วิธีเดินทางที่ต้องการ
              </label>
              <select
                id="filter-mode"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value as TransportMode | '')}
                className="mt-1 min-h-[42px] w-full cursor-pointer rounded-lg border border-line bg-well px-3 py-1.5 text-sm text-fg"
              >
                <option value="">ระบบเลือกวิธีที่คุ้มที่สุด</option>
                <option value="bts">BTS รถไฟฟ้า</option>
                <option value="mrt">MRT รถไฟใต้ดิน</option>
                <option value="mixed">เชื่อมต่อ BTS ↔ MRT</option>
                <option value="walk">เดินเท้า</option>
              </select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-semibold text-fg-muted">วันทำงาน:</span>
              {WORK_DAY_LABELS.map((d) => {
                const active = selectedDays.includes(d.key);
                return (
                  <button
                    key={d.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleDay(d.key)}
                    className={`min-h-[36px] cursor-pointer rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-accent bg-accent text-ink'
                        : 'border-line bg-card text-fg-muted hover:bg-well'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-fg">
                <input
                  type="checkbox"
                  checked={onlyMatched}
                  onChange={(e) => setOnlyMatched(e.target.checked)}
                  className="h-4 w-4 rounded border-line text-accent"
                />
                <span>แสดงเฉพาะงานที่ผ่านทุกเกณฑ์ ({evaluations.filter((e) => e.matchPassed).length})</span>
              </label>

              <button
                type="submit"
                disabled={isSearching}
                className="min-h-[40px] cursor-pointer rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-ink transition-opacity hover:opacity-90"
              >
                กรองตามตัวเลือกด้านบน
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Split Master-Detail Layout (MASTER.md App Shell) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left List (7 cols) */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between px-1">
            <p className="text-sm font-semibold text-fg">
              ผลลัพธ์จัดอันดับความคุ้มค่า ({displayedList.length} รายการ)
            </p>
            <span className="text-xs text-fg-muted">เรียงตาม Weighted Job Score สูงสุด</span>
          </div>

          {displayedList.length === 0 && (
            <div className="rounded-xl border border-line bg-card p-8 text-center text-sm text-fg-muted">
              ไม่พบประกาศงานที่ตรงเงื่อนไข ลองปิดตัวกรอง “แสดงเฉพาะงานที่ผ่านทุกเกณฑ์” หรือกดดึงงานสดในหน้า แหล่งประกาศสด
            </div>
          )}

          {displayedList.map((item) => {
            const isSelected = selectedEval?.job.id === item.job.id;
            return (
              <div
                key={item.job.id}
                onClick={() => onSelectJob(item.job.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectJob(item.job.id);
                  }
                }}
                className={`cursor-pointer rounded-xl border p-4 transition-colors duration-150 ${
                  isSelected
                    ? 'border-2 border-accent bg-card shadow-md'
                    : 'border-line bg-card hover:border-accent/60'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <EmploymentBadge type={item.job.employmentType} />
                      <VerificationBadge
                        status={item.job.verificationStatus}
                        scamRiskScore={item.job.scamRiskScore}
                      />
                      {item.matchPassed ? (
                        <span className="rounded bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success">
                          ผ่านเกณฑ์ครบ
                        </span>
                      ) : (
                        <span className="rounded bg-well px-2 py-0.5 text-[11px] font-medium text-fg-muted">
                          ไม่ตรงบางข้อ
                        </span>
                      )}
                    </div>
                    <h3 className="font-heading text-base font-bold text-fg">
                      {item.job.title}
                    </h3>
                    <p className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                      <span>{item.job.companyName ?? 'ไม่ระบุชื่อร้าน/บริษัท'}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        {item.job.locationText ?? 'ไม่ระบุสถานที่'}
                        {item.distanceKm !== null && ` (${item.distanceKm} กม.)`}
                      </span>
                    </p>
                  </div>

                  <ScorePill score={item.totalWeightedScore} />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs tabular-nums">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      ค่าแรง:{' '}
                      <strong className="text-fg">
                        {item.job.normalizedDailyWage !== null
                          ? `฿${item.job.normalizedDailyWage.toLocaleString()}/วัน`
                          : 'ไม่ระบุ'}
                      </strong>
                    </span>
                    <span>
                      สุทธิ:{' '}
                      <strong className="text-sm text-success">
                        {item.netIncomeDailyThb !== null
                          ? `฿${item.netIncomeDailyThb.toLocaleString()}/วัน`
                          : 'รอตรวจสอบ'}
                      </strong>
                    </span>
                    {item.effectiveHourlyIncomeThb !== null && (
                      <span className="text-accent">
                        (฿{item.effectiveHourlyIncomeThb}/ชม.จริง)
                      </span>
                    )}
                  </div>

                  {item.bestRouteOption && (
                    <div className="flex items-center gap-2">
                      <TransitBadge mode={item.bestRouteOption.mode} />
                      <span className="inline-flex items-center gap-1 font-medium text-fg-muted">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.bestRouteOption.durationOneWayMin} น. (ไป-กลับ ฿
                        {item.bestRouteOption.fareRoundTripThb})
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Detail & Value Breakdown Panel (5 cols — README §7.3 & §4.4) */}
        <aside className="lg:col-span-5" aria-label="รายละเอียดประกาศงานและการวิเคราะห์ความคุ้มค่า">
          {selectedEval ? (
            <div className="sticky top-4 space-y-4 rounded-2xl border border-line bg-card p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <EmploymentBadge type={selectedEval.job.employmentType} />
                    <VerificationBadge
                      status={selectedEval.job.verificationStatus}
                      scamRiskScore={selectedEval.job.scamRiskScore}
                    />
                  </div>
                  <h3 className="mt-1.5 font-heading text-lg font-bold text-fg">
                    {selectedEval.job.title}
                  </h3>
                  <p className="text-sm font-medium text-fg-muted">
                    {selectedEval.job.companyName ?? 'ไม่ระบุชื่อบริษัท/ร้านค้า'}
                  </p>
                </div>
                <ScorePill score={selectedEval.totalWeightedScore} />
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenRouteCompare(selectedEval.job.id)}
                  className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-success px-3.5 py-2 text-xs font-semibold text-ink transition-opacity hover:opacity-90"
                >
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                  <span>เปิดแผนที่ &amp; เทียบเส้นทาง</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSave(selectedEval.job.id)}
                  aria-pressed={Boolean(selectedEval.isSaved)}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    selectedEval.isSaved
                      ? 'border-accent bg-accent text-ink'
                      : 'border-accent bg-card text-accent hover:bg-well'
                  }`}
                >
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  <span>{selectedEval.isSaved ? 'บันทึกแล้ว' : 'บันทึกงาน'}</span>
                </button>
              </div>

              {/* Scam Risk Warning Box if risky */}
              {selectedEval.job.scamFlags.length > 0 && (
                <div className="rounded-xl border border-danger/30 bg-danger/10 p-3.5 text-xs text-danger">
                  <div className="flex items-center gap-1.5 font-bold">
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>การตรวจสอบความเสี่ยงประกาศ (Scam Risk {selectedEval.job.scamRiskScore}/100)</span>
                  </div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5">
                    {selectedEval.job.scamFlags.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Zero-Hallucination Missing / Ambiguous Warnings */}
              {(selectedEval.job.missingFields.length > 0 ||
                selectedEval.job.ambiguousFields.length > 0) && (
                <div className="rounded-xl border border-warn/30 bg-warn/10 p-3.5 text-xs text-warn">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>ข้อมูลที่ประกาศไม่ระบุชัด (AI ไม่สร้างข้อมูลเอง)</span>
                  </div>
                  {selectedEval.job.missingFields.length > 0 && (
                    <p className="mt-1">
                      ฟิลด์ที่รอตรวจสอบ: <strong>{selectedEval.job.missingFields.join(', ')}</strong>
                    </p>
                  )}
                  {selectedEval.job.ambiguousFields.map((amb, i) => (
                    <p key={i} className="mt-1">
                      • {amb.reason}
                    </p>
                  ))}
                </div>
              )}

              {/* Net Income Math Card */}
              <div className="rounded-xl border border-line bg-well p-3.5 text-xs tabular-nums">
                <h4 className="font-heading text-xs font-bold uppercase text-accent">
                  การคำนวณความคุ้มค่า (Job Value Analysis)
                </h4>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-fg-muted">ค่าแรงต่อวัน:</span>
                    <p className="text-sm font-bold text-fg">
                      {selectedEval.job.normalizedDailyWage !== null ? (
                        `฿${selectedEval.job.normalizedDailyWage.toLocaleString()}`
                      ) : (
                        <EmptyFieldTag />
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-fg-muted">ค่าเดินทางไป-กลับ:</span>
                    <p className="text-sm font-bold text-warn">
                      -฿{selectedEval.bestRouteOption?.fareRoundTripThb ?? 0}
                    </p>
                  </div>
                  <div>
                    <span className="text-fg-muted">รายได้สุทธิ (Net Income):</span>
                    <p className="text-base font-bold text-success">
                      {selectedEval.netIncomeDailyThb !== null ? (
                        `฿${selectedEval.netIncomeDailyThb.toLocaleString()} / วัน`
                      ) : (
                        <EmptyFieldTag />
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-fg-muted">รายได้ต่อชั่วโมงจริง:</span>
                    <p className="text-base font-bold text-accent">
                      {selectedEval.effectiveHourlyIncomeThb !== null ? (
                        `฿${selectedEval.effectiveHourlyIncomeThb} / ชม.`
                      ) : (
                        <EmptyFieldTag />
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* 5-Axis Weighted Scoring Breakdown (README §4.4) */}
              <div className="space-y-2 text-xs">
                <h4 className="font-heading font-bold text-fg">
                  สัดส่วนคะแนนจัดอันดับ (Weighted Scoring Model)
                </h4>
                {[
                  { label: 'รายได้สุทธิ (35%)', val: selectedEval.incomeNormScore },
                  { label: 'เวลาเดินทาง (20%)', val: selectedEval.travelTimeNormScore },
                  { label: 'ความเหมาะสมของงาน (20%)', val: selectedEval.jobMatchNormScore },
                  { label: 'ความน่าเชื่อถือประกาศ (15%)', val: selectedEval.reliabilityNormScore },
                  { label: 'ระยะทาง (10%)', val: selectedEval.distanceNormScore },
                ].map((axis) => (
                  <div key={axis.label}>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-fg-muted">{axis.label}</span>
                      <span className="font-semibold text-fg">{Math.round(axis.val)}/100</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-well">
                      <div
                        style={{ width: `${Math.min(100, Math.max(0, axis.val))}%` }}
                        className="h-full bg-accent"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Match Reasons & Unmet Criteria */}
              <div className="space-y-1.5 border-t border-line pt-3 text-xs">
                {selectedEval.matchReasons.map((r, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-success">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                    <span>{r}</span>
                  </div>
                ))}
                {selectedEval.unmetCriteria.map((u, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-danger">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger" aria-hidden="true" />
                    <span>{u}</span>
                  </div>
                ))}
              </div>

              {/* Full Job Details & Original URL */}
              <div className="space-y-2 border-t border-line pt-3 text-xs text-fg-muted">
                <p className="leading-relaxed text-fg">{selectedEval.job.description}</p>
                <p>
                  <strong>ตารางงาน:</strong>{' '}
                  {selectedEval.job.workScheduleText ??
                    (selectedEval.job.workDays.length > 0
                      ? selectedEval.job.workDays.join(', ')
                      : 'ไม่ระบุ / รอตรวจสอบ')}
                </p>
                <div className="space-y-1.5">
                  <strong className="block text-fg">ช่องทางติดต่อ (Contact):</strong>
                  <ContactChips contacts={selectedEval.job.contactChannels} showEmpty />
                </div>
                <p>
                  <strong>แหล่งที่มา:</strong> {selectedEval.job.sourceName ?? 'แหล่งประกาศงาน'}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {safeExternalHref(selectedEval.job.sourceUrl) ? (
                    <a
                      href={safeExternalHref(selectedEval.job.sourceUrl)!}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 font-semibold text-accent hover:bg-accent/20"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>เปิดโพสต์ต้นทาง</span>
                    </a>
                  ) : (
                    <span className="text-fg-muted">ไม่มีลิงก์ต้นทางภายนอก</span>
                  )}

                  <div className="flex items-center gap-1.5">
                    <label htmlFor="apply-status-select" className="text-[11px] font-semibold">
                      สถานะสมัคร:
                    </label>
                    <select
                      id="apply-status-select"
                      value={selectedEval.applicationStatus ?? ''}
                      onChange={(e) => {
                        if (e.target.value) {
                          void onUpdateApplication(
                            selectedEval.job.id,
                            e.target.value as ApplicationStatus
                          );
                        }
                      }}
                      className="min-h-[34px] cursor-pointer rounded border border-line bg-well px-2 py-1 text-xs font-semibold text-fg"
                    >
                      <option value="">ยังไม่สมัคร</option>
                      <option value="interested">สนใจ</option>
                      <option value="applied">ส่งใบสมัครแล้ว</option>
                      <option value="interview">นัดสัมภาษณ์</option>
                      <option value="accepted">ได้รับการตอบรับ</option>
                      <option value="rejected">ไม่ผ่าน</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-line bg-card p-6 text-center text-sm text-fg-muted">
              เลือกประกาศงานทางด้านซ้ายเพื่อดูการวิเคราะห์รายได้สุทธิและคะแนนความคุ้มค่า
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  FilePlus2,
  Link2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { ParsedJobDraft, SourceType } from '@routemind/shared';
import { api } from '../lib/api';
import {
  EmploymentBadge,
  EmptyFieldTag,
  VerificationBadge,
} from '../components/TransitBadge';

const PRESET_EXAMPLES = [
  {
    label: 'ตัวอย่าง README §3.2 (ร้านอาหารบางซื่อ)',
    sourceType: 'facebook_page' as SourceType,
    sourceUrl: 'https://facebook.com/bkkparttime.example/posts/bangsue-ramen-2026',
    rawText:
      'รับพนักงานพาร์ตไทม์ ร้านอาหาร ค่าแรงวันละ 450 บาท ทำงานเสาร์อาทิตย์ สาขาบางซื่อ ไม่จำกัดประสบการณ์ โทร 02-666-7788',
  },
  {
    label: 'ตัวอย่างข้อมูลไม่ครบ (ทดสอบ AI ไม่มั่วค่าแรง)',
    sourceType: 'facebook_public_url' as SourceType,
    sourceUrl: 'https://facebook.com/groups/bkkjobs.example/posts/siam-mystery-cafe',
    rawText:
      'ด่วน! ร้านคาเฟ่แถวสยามรับผู้ช่วยชงเครื่องดื่ม เสาร์-อาทิตย์ ค่าแรงตกลงตามความสามารถ ทักไลน์ @siamcafe99',
  },
  {
    label: 'ตัวอย่างงานเสี่ยงมิจฉาชีพ (ทดสอบ Scam Audit)',
    sourceType: 'user_url' as SourceType,
    sourceUrl: 'https://suspicious-workhome.example/offer-999',
    rawText:
      'รับคนแพ็คสินค้าที่บ้าน รายได้วันละ 3,200 บาท ไม่ต้องมีประสบการณ์ มีค่ามัดจำอุปกรณ์ 500 บาท โอนก่อนเริ่มงานทันที',
  },
];

export function IngestJobView({
  onIngestSuccess,
}: {
  onIngestSuccess: (newJobId: string) => Promise<void>;
}) {
  const [sourceUrl, setSourceUrl] = useState(PRESET_EXAMPLES[0].sourceUrl);
  const [sourceType, setSourceType] = useState<SourceType>(PRESET_EXAMPLES[0].sourceType);
  const [rawText, setRawText] = useState(PRESET_EXAMPLES[0].rawText);

  const [preview, setPreview] = useState<{
    parsed: ParsedJobDraft;
    duplicateCheck: {
      isDuplicate: boolean;
      duplicateOfJobId: string | null;
      similarity: number;
      reason: string | null;
    };
    platformWarning: string | null;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handlePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);
    try {
      const res = await api.previewParseJob({
        rawText,
        sourceUrl: sourceUrl.trim() || undefined,
        sourceType,
      });
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ประกาศได้');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveJob = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);
    try {
      const res = await api.ingestJob({
        rawText,
        sourceUrl: sourceUrl.trim() || undefined,
        sourceType,
      });
      setSuccessMsg(
        `บันทึก "${res.evaluation.job.title}" สำเร็จ! คำนวณเส้นทางและคะแนนความคุ้มค่า (${Math.round(
          res.evaluation.totalWeightedScore
        )} คะแนน) เรียบร้อยแล้ว`
      );
      await onIngestSuccess(res.evaluation.job.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ (อาจเป็นประกาศซ้ำ)');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Form */}
      <section className="rounded-2xl border border-line bg-card p-6 shadow-sm lg:col-span-7">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-accent" aria-hidden="true" />
          <h2 className="font-heading text-lg font-bold text-fg">
            เพิ่มประกาศงานใหม่ & วิเคราะห์ด้วย AI Job Parser
          </h2>
        </div>
        <p className="mt-1 text-xs text-fg-muted">
          วาง URL ต้นฉบับ (Facebook Page, เว็บหางาน, เว็บบริษัท) พร้อมข้อความประกาศ ระบบจะสกัดโครงสร้างข้อมูล ตรวจประกาศซ้ำ และประเมินความเสี่ยงโดยไม่สร้างข้อมูลที่ขาดหายขึ้นเอง
        </p>

        {/* Quick Preset Chips */}
        <div className="mt-4 flex flex-wrap gap-2">
          {PRESET_EXAMPLES.map((ex, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setSourceUrl(ex.sourceUrl);
                setSourceType(ex.sourceType);
                setRawText(ex.rawText);
                setPreview(null);
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className="cursor-pointer rounded-lg border border-line bg-well px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/15"
            >
              {ex.label}
            </button>
          ))}
        </div>

        <form onSubmit={handlePreview} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="ingest-url" className="block text-xs font-semibold text-fg">
                URL ต้นฉบับของประกาศงาน (เก็บไว้ตรวจสอบย้อนหลัง 100%)
              </label>
              <div className="relative mt-1">
                <input
                  id="ingest-url"
                  type="url"
                  required
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://..."
                  className="min-h-[44px] w-full rounded-lg border border-line bg-well px-3.5 py-2 text-sm text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ingest-source-type" className="block text-xs font-semibold text-fg">
                ประเภทแหล่งข้อมูล
              </label>
              <select
                id="ingest-source-type"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as SourceType)}
                className="mt-1 min-h-[44px] w-full cursor-pointer rounded-lg border border-line bg-well px-3 py-2 text-sm text-fg"
              >
                <option value="facebook_page">Facebook Page สาธารณะ</option>
                <option value="facebook_public_url">Facebook Public Group URL</option>
                <option value="job_website">เว็บไซต์หางาน</option>
                <option value="company_website">เว็บไซต์บริษัทโดยตรง</option>
                <option value="user_url">ลิงก์อื่นๆ ที่ผู้ใช้ส่ง</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ingest-raw-text" className="block text-xs font-semibold text-fg">
              ข้อความประกาศงาน (หรือปล่อยว่างเพื่อให้ระบบลองอ่าน Metadata จากเว็บสาธารณะ)
            </label>
            <textarea
              id="ingest-raw-text"
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="วางข้อความประกาศงานที่นี่..."
              className="mt-1 w-full rounded-lg border border-line bg-well p-3.5 text-sm leading-relaxed text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs font-semibold text-danger">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-success/30 bg-success/10 p-3 text-xs font-semibold text-success">
              {successMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-2 border-accent bg-card px-4 py-2 text-sm font-semibold text-accent transition-colors hover:bg-well disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>1. วิเคราะห์ตัวอย่างด้วย AI (Preview)</span>
            </button>

            <button
              type="button"
              disabled={isLoading || Boolean(preview?.duplicateCheck.isDuplicate)}
              onClick={handleSaveJob}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-success px-5 py-2 text-sm font-semibold text-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>2. บันทึกเข้าฐานข้อมูล & คำนวณเส้นทาง</span>
            </button>
          </div>
        </form>
      </section>

      {/* Right Live AI Structured Output Preview */}
      <aside className="rounded-2xl border border-line bg-card p-6 shadow-sm lg:col-span-5">
        <h3 className="font-heading text-base font-bold text-fg">
          ผลลัพธ์ Structured Output จาก AI Job Parser
        </h3>

        {preview ? (
          <div className="mt-4 space-y-4 text-xs">
            {preview.platformWarning && (
              <div className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-fg">
                <strong>ข้อจำกัดแพลตฟอร์ม:</strong> {preview.platformWarning}
              </div>
            )}

            {/* Duplicate Check Result */}
            {preview.duplicateCheck.isDuplicate ? (
              <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-danger">
                <CopyCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <strong>ตรวจพบประกาศงานซ้ำ! (ความคล้าย {Math.round(preview.duplicateCheck.similarity * 100)}%)</strong>
                  <p>{preview.duplicateCheck.reason}</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success/10 p-3 font-semibold text-success">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>ไม่ซ้ำกับประกาศที่มีอยู่ในระบบ</span>
              </div>
            )}

            {/* Verification & Scam Status */}
            <div className="flex flex-wrap items-center gap-2">
              <EmploymentBadge type={preview.parsed.employmentType} />
              <VerificationBadge
                status={preview.parsed.verificationStatus}
                scamRiskScore={preview.parsed.scamRiskScore}
              />
              <span className="rounded bg-well px-2 py-0.5 text-[11px] text-fg-muted">
                Engine: {preview.parsed.parserProvider}
              </span>
            </div>

            {preview.parsed.scamFlags.length > 0 && (
              <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-danger">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <span>สัญญาณเตือนความเสี่ยง ({preview.parsed.scamRiskScore}/100):</span>
                </div>
                <ul className="mt-1 list-disc pl-5">
                  {preview.parsed.scamFlags.map((flag, idx) => (
                    <li key={idx}>{flag}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Structured Fields Table */}
            <dl className="divide-y divide-line rounded-xl border border-line bg-well/60 p-3.5 tabular-nums">
              <div className="flex justify-between py-1.5">
                <dt className="font-semibold text-fg-muted">ตำแหน่งงาน (Position):</dt>
                <dd className="font-bold text-fg">{preview.parsed.title}</dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="font-semibold text-fg-muted">บริษัท / ร้านค้า:</dt>
                <dd className="font-medium text-fg">
                  {preview.parsed.companyName ?? <EmptyFieldTag />}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="font-semibold text-fg-muted">ค่าตอบแทน (Wage):</dt>
                <dd className="font-bold text-success">
                  {preview.parsed.wageAmount !== null ? (
                    `฿${preview.parsed.wageAmount.toLocaleString()} / ${preview.parsed.wageUnit}`
                  ) : (
                    <EmptyFieldTag />
                  )}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="font-semibold text-fg-muted">วันทำงาน (Work Days):</dt>
                <dd className="font-medium text-fg">
                  {preview.parsed.workDays.length > 0 ? (
                    preview.parsed.workDays.join(', ')
                  ) : (
                    <EmptyFieldTag />
                  )}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="font-semibold text-fg-muted">สถานที่ทำงาน (Location):</dt>
                <dd className="font-medium text-fg">
                  {preview.parsed.locationText ?? <EmptyFieldTag />}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="font-semibold text-fg-muted">ประสบการณ์:</dt>
                <dd className="font-medium text-fg">
                  {preview.parsed.experienceRequired ?? 'ไม่ระบุเฉพาะ'}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="font-semibold text-fg-muted">ช่องทางติดต่อ:</dt>
                <dd className="text-right font-medium text-fg">
                  {preview.parsed.contactChannels.length > 0 ? (
                    preview.parsed.contactChannels.join(', ')
                  ) : (
                    <EmptyFieldTag />
                  )}
                </dd>
              </div>
            </dl>

            {(preview.parsed.missingFields.length > 0 ||
              preview.parsed.ambiguousFields.length > 0) && (
              <div className="rounded-xl border border-warn/30 bg-warn/10 p-3 text-warn">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <span>รายงานความไม่ครบถ้วน (Zero-Hallucination Audit):</span>
                </div>
                {preview.parsed.missingFields.length > 0 && (
                  <p className="mt-1">ฟิลด์ที่ขาดหาย: {preview.parsed.missingFields.join(', ')}</p>
                )}
                {preview.parsed.ambiguousFields.map((a, idx) => (
                  <p key={idx} className="mt-1">
                    • {a.reason}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-well/50 p-8 text-center text-xs text-fg-muted">
            <Link2 className="h-8 w-8 text-accent" aria-hidden="true" />
            <p className="mt-2 font-semibold text-fg">
              กดปุ่ม &ldquo;1. วิเคราะห์ตัวอย่างด้วย AI&rdquo; เพื่อตรวจสอบผลลัพธ์ก่อนบันทึก
            </p>
            <p className="mt-1">
              ลองกดปุ่มตัวอย่างทั้ง 3 แบบด้านซ้ายเพื่อทดสอบประกาศปกติ ประกาศไม่ระบุค่าแรง และประกาศมิจฉาชีพ
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}

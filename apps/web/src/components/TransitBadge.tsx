import React from 'react';
import {
  AlertTriangle,
  Bus,
  Car,
  CheckCircle2,
  Footprints,
  HelpCircle,
  ShieldAlert,
  TrainFront,
  TramFront,
} from 'lucide-react';
import type { EmploymentType, TransportMode, VerificationStatus } from '@routemind/shared';

export function TransitBadge({
  mode,
  label,
}: {
  mode: TransportMode;
  label?: string;
}) {
  const config: Record<
    TransportMode,
    { text: string; bg: string; fg: string; border: string; Icon: React.ElementType }
  > = {
    bts: {
      text: 'BTS',
      bg: 'bg-teal-50',
      fg: 'text-teal-900',
      border: 'border-teal-300',
      Icon: TrainFront,
    },
    mrt: {
      text: 'MRT',
      bg: 'bg-blue-50',
      fg: 'text-blue-900',
      border: 'border-blue-300',
      Icon: TramFront,
    },
    bus: {
      text: 'รถเมล์',
      bg: 'bg-amber-50',
      fg: 'text-amber-900',
      border: 'border-amber-300',
      Icon: Bus,
    },
    grab: {
      text: 'Grab',
      bg: 'bg-emerald-50',
      fg: 'text-emerald-900',
      border: 'border-emerald-300',
      Icon: Car,
    },
    walk: {
      text: 'เดินเท้า',
      bg: 'bg-slate-100',
      fg: 'text-slate-800',
      border: 'border-slate-300',
      Icon: Footprints,
    },
    mixed: {
      text: 'หลายต่อ',
      bg: 'bg-sky-50',
      fg: 'text-sky-900',
      border: 'border-sky-300',
      Icon: TrainFront,
    },
  };

  const item = config[mode] ?? config.mixed;
  const Icon = item.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${item.bg} ${item.fg} ${item.border}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? item.text}</span>
    </span>
  );
}

export function EmploymentBadge({ type }: { type: EmploymentType }) {
  const map: Record<EmploymentType, { label: string; cls: string }> = {
    part_time: { label: 'พาร์ตไทม์', cls: 'bg-sky-100 text-[#0C4A6E] border-[#BAE6FD]' },
    full_time: { label: 'งานประจำ', cls: 'bg-indigo-50 text-indigo-900 border-indigo-200' },
    online: { label: 'ออนไลน์ / WFH', cls: 'bg-emerald-50 text-emerald-900 border-emerald-200' },
    freelance: { label: 'ฟรีแลนซ์', cls: 'bg-purple-50 text-purple-900 border-purple-200' },
    unknown: { label: 'ไม่ระบุประเภท', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  };
  const item = map[type] ?? map.unknown;
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function VerificationBadge({
  status,
  scamRiskScore,
}: {
  status: VerificationStatus;
  scamRiskScore: number;
}) {
  if (scamRiskScore >= 60 || status === 'unverified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>เสี่ยงมิจฉาชีพ ({scamRiskScore}%)</span>
      </span>
    );
  }
  if (status === 'needs_review') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>ข้อมูลไม่ครบ / รอตรวจสอบ</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>ข้อมูลครบถ้วน</span>
    </span>
  );
}

export function ScorePill({ score }: { score: number }) {
  const rounded = Math.round(score);
  const cls =
    rounded >= 75
      ? 'bg-[#16A34A] text-black border-emerald-700'
      : rounded >= 55
      ? 'bg-[#0369A1] text-white border-[#0C4A6E]'
      : 'bg-slate-200 text-slate-800 border-slate-400';

  return (
    <div
      className={`inline-flex flex-col items-center justify-center rounded-lg border px-2.5 py-1 tabular-nums ${cls}`}
      title="คะแนนความคุ้มค่ารวมจาก Weighted Scoring Model"
    >
      <span className="font-heading text-sm font-bold leading-none">{rounded}</span>
      <span className="text-[10px] font-semibold leading-tight opacity-90">คะแนน</span>
    </div>
  );
}

export function EmptyFieldTag({ text = 'ไม่ระบุ / รอตรวจสอบ' }: { text?: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
      <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

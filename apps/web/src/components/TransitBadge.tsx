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
      bg: 'bg-success/15',
      fg: 'text-success',
      border: 'border-success/35',
      Icon: TrainFront,
    },
    mrt: {
      text: 'MRT',
      bg: 'bg-accent/15',
      fg: 'text-accent',
      border: 'border-accent/35',
      Icon: TramFront,
    },
    bus: {
      text: 'รถเมล์',
      bg: 'bg-warn/15',
      fg: 'text-warn',
      border: 'border-warn/35',
      Icon: Bus,
    },
    grab: {
      text: 'Grab',
      bg: 'bg-success/15',
      fg: 'text-success',
      border: 'border-success/35',
      Icon: Car,
    },
    walk: {
      text: 'เดินเท้า',
      bg: 'bg-well',
      fg: 'text-fg-muted',
      border: 'border-line',
      Icon: Footprints,
    },
    mixed: {
      text: 'หลายต่อ',
      bg: 'bg-accent/15',
      fg: 'text-accent',
      border: 'border-accent/35',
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
    part_time: { label: 'พาร์ตไทม์', cls: 'bg-accent/15 text-accent border-accent/30' },
    full_time: { label: 'งานประจำ', cls: 'bg-[#9B8FE0]/15 text-[#C1B8F0] border-[#9B8FE0]/30' },
    online: { label: 'ออนไลน์ / WFH', cls: 'bg-success/15 text-success border-success/30' },
    freelance: { label: 'ฟรีแลนซ์', cls: 'bg-purple-400/15 text-purple-300 border-purple-400/30' },
    unknown: { label: 'ไม่ระบุประเภท', cls: 'bg-well text-fg-muted border-line' },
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
      <span className="inline-flex items-center gap-1 rounded-md border border-danger/35 bg-danger/15 px-2 py-0.5 text-xs font-semibold text-danger">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>เสี่ยงมิจฉาชีพ ({scamRiskScore}%)</span>
      </span>
    );
  }
  if (status === 'needs_review') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-warn/35 bg-warn/15 px-2 py-0.5 text-xs font-semibold text-warn">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>ข้อมูลไม่ครบ / รอตรวจสอบ</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-success/35 bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>ข้อมูลครบถ้วน</span>
    </span>
  );
}

export function ScorePill({ score }: { score: number }) {
  const rounded = Math.round(score);
  const cls =
    rounded >= 75
      ? 'bg-success/15 text-success border-success/40'
      : rounded >= 55
      ? 'bg-accent/15 text-accent border-accent/40'
      : 'bg-well text-fg-muted border-line';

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
    <span className="inline-flex items-center gap-1 text-xs font-medium text-warn">
      <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

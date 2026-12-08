import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  ExternalLink,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type { JobEvaluationResult } from '@routemind/shared';
import { api } from '../lib/api';
import { ContactChips, safeExternalHref } from '../components/ContactChips';

interface SavedFbGroup {
  id: string;
  name: string;
  url: string;
}

const FB_GROUPS_STORAGE_KEY = 'routemind_fb_groups_v1';
const DEFAULT_FB_GROUPS: SavedFbGroup[] = [
  {
    id: 'fb-default-959484295126630',
    name: 'กลุ่มหางาน Facebook ของคุณ (959484295126630)',
    url: 'https://www.facebook.com/groups/959484295126630',
  },
];

function loadSavedGroups(): SavedFbGroup[] {
  if (typeof window === 'undefined') return DEFAULT_FB_GROUPS;
  try {
    const raw = window.localStorage.getItem(FB_GROUPS_STORAGE_KEY);
    if (!raw) return DEFAULT_FB_GROUPS;
    const parsed = JSON.parse(raw) as SavedFbGroup[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_FB_GROUPS;
  } catch {
    return DEFAULT_FB_GROUPS;
  }
}

function syncLabel(value: string | null): string {
  if (!value) return 'ยังไม่มีประวัติการดึงฟีด';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'ยังไม่มีประวัติการดึงฟีด';
  return new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function buildGroupSearchUrl(groupUrl: string, keyword: string): string {
  const clean = groupUrl.replace(/\/+$/, '');
  if (!keyword.trim()) return clean;
  return `${clean}/search/?q=${encodeURIComponent(keyword.trim())}`;
}

export function JobFeedView({
  configured,
  lastSyncedAt,
  syncIntervalMinutes,
  totalJobs,
  isBusy,
  initialImportUrl,
  initialImportText,
  onSync,
  onImportedJob,
  onOpenRouteCompare,
  onOpenJobDetail,
}: {
  configured: boolean;
  lastSyncedAt: string | null;
  syncIntervalMinutes: number;
  totalJobs: number;
  isBusy: boolean;
  initialImportUrl?: string;
  initialImportText?: string;
  onSync: () => void;
  onImportedJob: () => Promise<void>;
  onOpenRouteCompare: (jobId: string) => void;
  onOpenJobDetail: (jobId: string) => void;
}) {
  const [groups, setGroups] = useState<SavedFbGroup[]>(loadSavedGroups);
  const [fbSearchKeyword, setFbSearchKeyword] = useState('พาร์ตไทม์ BTS');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupUrl, setNewGroupUrl] = useState('');
  const [groupFormError, setGroupFormError] = useState<string | null>(null);

  const [sourceUrl, setSourceUrl] = useState(initialImportUrl ?? '');
  const [rawText, setRawText] = useState(initialImportText ?? '');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importedResult, setImportedResult] = useState<{
    status: 'imported' | 'updated';
    evaluation: JobEvaluationResult | null;
    title: string;
    jobId: string;
    sourceUrl: string;
    contacts: string[];
    locationText: string | null;
    nearestStation: string | null;
  } | null>(null);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  useEffect(() => {
    if (initialImportUrl) setSourceUrl(initialImportUrl);
    if (initialImportText) setRawText(initialImportText);
  }, [initialImportUrl, initialImportText]);

  const persistGroups = (next: SavedFbGroup[]) => {
    setGroups(next);
    try {
      window.localStorage.setItem(FB_GROUPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleAddGroup = (e: React.FormEvent) => {
    e.preventDefault();
    setGroupFormError(null);
    const trimmedUrl = newGroupUrl.trim();
    try {
      const parsed = new URL(trimmedUrl);
      if (!/(?:^|\.)facebook\.com$/i.test(parsed.hostname)) {
        setGroupFormError('กรุณาใส่ลิงก์กลุ่ม Facebook (https://www.facebook.com/groups/...)');
        return;
      }
      const next: SavedFbGroup = {
        id: `fb-${Date.now()}`,
        name: newGroupName.trim() || parsed.pathname.replace(/^\/+|\/+$/g, ''),
        url: `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`,
      };
      persistGroups([next, ...groups.filter((g) => g.url !== next.url)]);
      setNewGroupName('');
      setNewGroupUrl('');
    } catch {
      setGroupFormError('รูปแบบลิงก์ไม่ถูกต้อง');
    }
  };

  const handleRemoveGroup = (id: string) => {
    const next = groups.filter((g) => g.id !== id);
    persistGroups(next.length > 0 ? next : DEFAULT_FB_GROUPS);
  };

  const bookmarkletHref = useMemo(() => {
    const appOrigin =
      typeof window !== 'undefined' ? window.location.origin : 'https://routemindai-chi.vercel.app';
    return `javascript:(function(){var t=(window.getSelection?window.getSelection().toString().trim():'');var u=location.href;window.open('${appOrigin}/?tab=ingest&importUrl='+encodeURIComponent(u)+'&importText='+encodeURIComponent(t.slice(0,2500)),'_blank');})();`;
  }, []);

  const handleCopyBookmarklet = async () => {
    try {
      await navigator.clipboard.writeText(bookmarkletHref);
      setCopiedBookmarklet(true);
      setTimeout(() => setCopiedBookmarklet(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImporting(true);
    try {
      const res = await api.importJobPost({
        sourceUrl: sourceUrl.trim() || undefined,
        rawText: rawText.trim() || undefined,
      });
      setImportedResult({
        status: res.status,
        evaluation: res.evaluation,
        title: res.job.title,
        jobId: res.job.id,
        sourceUrl: res.job.sourceUrl,
        contacts: res.job.contactChannels,
        locationText: res.job.locationText,
        nearestStation: res.job.location?.nearestStationCode ?? null,
      });
      setSourceUrl('');
      setRawText('');
      await onImportedJob();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'นำเข้าประกาศงานไม่สำเร็จ');
    } finally {
      setImporting(false);
    }
  };

  const automaticSyncLabel =
    syncIntervalMinutes > 0 ? `ทุก ${syncIntervalMinutes} นาที` : 'เมื่อกดปุ่มดึงข้อมูล';

  return (
    <div className="space-y-6">
      {/* 1. Real-Time Public Job Sources */}
      <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium text-accent">แหล่งประกาศงานสด (Real-Time)</p>
            <h2 className="mt-1 font-heading text-xl font-medium text-fg">
              JobBKK กรุงเทพฯ + งานออนไลน์สาธารณะ
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-fg-muted">
              ดึงประกาศงานจริงจากแหล่งสาธารณะพร้อมลิงก์โพสต์ต้นทางและช่องทางติดต่อ (อัปเดต{automaticSyncLabel}) — ตอนนี้มี{' '}
              <strong className="tabular-nums text-fg">{totalJobs}</strong> ประกาศที่ยังอัปเดตภายใน 24 ชม. • ซิงก์ล่าสุด:{' '}
              {syncLabel(lastSyncedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onSync}
            disabled={!configured || isBusy}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-ink transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isBusy ? 'กำลังดึงงานสด' : 'ดึงงานสดตอนนี้'}</span>
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* 2. Import Facebook Group Post / Job URL */}
        <section className="rounded-2xl border border-line bg-card p-5 sm:p-6 lg:col-span-7">
          <div className="border-b border-line pb-4">
            <p className="text-xs font-medium text-success">นำเข้าจากกลุ่ม Facebook หรือลิงก์งาน</p>
            <h3 className="mt-1 font-heading text-lg font-medium text-fg">
              วิเคราะห์โพสต์งาน แกะ Contact และปักหมุด BTS/MRT
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-fg-muted">
              วางลิงก์โพสต์ต้นทางจากกลุ่ม Facebook + ข้อความประกาศ (หรือวางลิงก์เว็บหางานสาธารณะ) ระบบจะแกะเบอร์โทร LINE อีเมล ค่าแรง เช็กมิจฉาชีพ และเก็บลิงก์กลับไปโพสต์ต้นทางให้อัตโนมัติ
            </p>
          </div>

          <form onSubmit={(e) => void handleImportSubmit(e)} className="mt-4 space-y-4">
            <label className="block space-y-1.5 text-sm">
              <span className="text-xs font-medium text-fg">
                ลิงก์โพสต์ต้นทาง (เช่น ลิงก์โพสต์ในกลุ่ม Facebook หรือ JobBKK)
              </span>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://www.facebook.com/groups/959484295126630/posts/..."
                className="min-h-11 w-full rounded-xl border border-line bg-well px-3.5 text-sm text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </label>

            <label className="block space-y-1.5 text-sm">
              <span className="text-xs font-medium text-fg">
                ข้อความโพสต์ประกาศงาน (สำหรับกลุ่ม Facebook ให้ก๊อปข้อความโพสต์มาวางด้วย)
              </span>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="วางข้อความโพสต์จากกลุ่ม Facebook ที่นี่ เช่น รับพนักงานพาร์ตไทม์ คาเฟ่อโศก วันละ 550 บาท เสาร์-อาทิตย์ 09:00-18:00 ติดต่อ LINE @cafeasok โทร 081-234-5678"
                className="w-full rounded-xl border border-line bg-well px-3.5 py-2.5 text-sm leading-6 text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </label>

            {importError && (
              <p
                role="alert"
                className="rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
              >
                {importError}
              </p>
            )}

            <button
              type="submit"
              disabled={importing}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-success px-4 text-sm font-medium text-ink transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{importing ? 'กำลังวิเคราะห์ประกาศ' : 'วิเคราะห์และเพิ่มเข้าตารางงาน'}</span>
            </button>
          </form>

          {importedResult && (
            <div className="mt-5 space-y-3 rounded-xl border border-success/40 bg-well p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-success">
                    {importedResult.status === 'updated'
                      ? 'อัปเดตประกาศงานเรียบร้อย'
                      : 'เพิ่มประกาศเข้าตารางงานเรียบร้อย'}
                  </p>
                  <h4 className="mt-0.5 font-heading text-base font-medium text-fg">
                    {importedResult.title}
                  </h4>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    {importedResult.locationText || 'ไม่ระบุสถานที่ชัดเจน'}
                    {importedResult.nearestStation && ` • สถานีใกล้สุด: ${importedResult.nearestStation}`}
                  </p>
                </div>
                {safeExternalHref(importedResult.sourceUrl) && (
                  <a
                    href={safeExternalHref(importedResult.sourceUrl)!}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <span>เปิดโพสต์ต้นทาง</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              <div className="space-y-1">
                <p className="text-xs text-fg-muted">ช่องทางติดต่อที่แกะได้:</p>
                <ContactChips contacts={importedResult.contacts} showEmpty />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenJobDetail(importedResult.jobId)}
                  className="min-h-9 cursor-pointer rounded-lg border border-line bg-card px-3 text-xs font-medium text-fg hover:border-accent"
                >
                  ดูรายละเอียด &amp; คะแนน
                </button>
                {importedResult.nearestStation && (
                  <button
                    type="button"
                    onClick={() => onOpenRouteCompare(importedResult.jobId)}
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-ink hover:bg-accent/90"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ดูเส้นทาง BTS/MRT</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 3. Saved Facebook Groups Hub & 1-Click Chrome Bookmarklet */}
        <section className="space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-line bg-card p-5">
            <p className="text-xs font-medium text-accent">ทางลัดค้นหากลุ่ม Facebook ของคุณ</p>
            <h3 className="mt-1 font-heading text-base font-medium text-fg">
              เปิดค้นหาในกลุ่มผ่าน Chrome ที่ล็อกอินอยู่
            </h3>

            <div className="mt-3">
              <label htmlFor="fb-group-keyword" className="block text-xs text-fg-muted">
                คำค้นหาในกลุ่ม Facebook
              </label>
              <div className="relative mt-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
                  aria-hidden="true"
                />
                <input
                  id="fb-group-keyword"
                  type="text"
                  value={fbSearchKeyword}
                  onChange={(e) => setFbSearchKeyword(e.target.value)}
                  placeholder="เช่น พาร์ตไทม์ BTS อโศก"
                  className="min-h-10 w-full rounded-xl border border-line bg-well pl-9 pr-3 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <ul className="mt-4 divide-y divide-line border-y border-line">
              {groups.map((group) => (
                <li key={group.id} className="space-y-2 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-fg">{group.name}</p>
                      <p className="truncate text-xs text-fg-muted">{group.url}</p>
                    </div>
                    {groups.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveGroup(group.id)}
                        aria-label={`ลบกลุ่ม ${group.name}`}
                        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-fg-muted hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={buildGroupSearchUrl(group.url, fbSearchKeyword)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-ink hover:bg-accent/90"
                    >
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>ค้นหาในกลุ่มนี้</span>
                    </a>
                    <a
                      href={group.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-well px-3 text-xs font-medium text-fg hover:border-accent"
                    >
                      <span>เปิดกลุ่ม</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              ))}
            </ul>

            <form onSubmit={handleAddGroup} className="mt-4 space-y-2">
              <p className="text-xs font-medium text-fg-muted">เพิ่มกลุ่ม Facebook อื่น</p>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="ชื่อกลุ่ม (ไม่บังคับ)"
                className="min-h-9 w-full rounded-lg border border-line bg-well px-3 text-xs text-fg focus:border-accent focus:outline-none"
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  required
                  value={newGroupUrl}
                  onChange={(e) => setNewGroupUrl(e.target.value)}
                  placeholder="https://www.facebook.com/groups/..."
                  className="min-h-9 flex-1 rounded-lg border border-line bg-well px-3 text-xs text-fg focus:border-accent focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-line bg-well px-3 text-xs font-medium text-fg hover:border-accent"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>เพิ่ม</span>
                </button>
              </div>
              {groupFormError && <p className="text-xs text-danger">{groupFormError}</p>}
            </form>
          </div>

          {/* 1-Click Chrome Bookmarklet */}
          <div className="rounded-2xl border border-line bg-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <BookmarkPlus className="h-4 w-4 text-success" aria-hidden="true" />
              <h3 className="font-heading text-sm font-medium text-fg">
                ปุ่มลัด Chrome (ส่งโพสต์ Facebook ใน 1 คลิก)
              </h3>
            </div>
            <p className="text-xs leading-5 text-fg-muted">
              ลากปุ่มด้านล่างไปวางบนแถบบุ๊กมาร์ก Chrome — เวลาอ่านโพสต์ในกลุ่ม Facebook แค่ลากคลุมข้อความโพสต์แล้วคลิกปุ่มนี้ ระบบจะเปิดหน้านี้พร้อมลิงก์ต้นทางและข้อความให้ทันที (ไม่ต้องให้รหัสผ่าน Facebook)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={bookmarkletHref}
                onClick={(e) => e.preventDefault()}
                draggable
                title="ลากปุ่มนี้ไปวางบนแถบบุ๊กมาร์ก Chrome"
                className="inline-flex min-h-9 cursor-grab items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/15 px-3 text-xs font-medium text-accent active:cursor-grabbing"
              >
                <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ส่งเข้า RouteMind AI</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyBookmarklet()}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-well px-3 text-xs font-medium text-fg hover:border-accent"
              >
                {copiedBookmarklet ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    <span>คัดลอกโค้ดแล้ว</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>คัดลอกโค้ด Bookmarklet</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

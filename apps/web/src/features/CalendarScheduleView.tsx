import { useMemo, useState } from 'react';
import { CalendarDays, Download, ExternalLink, Trash2 } from 'lucide-react';
import type { CalendarEventRecord, JobEvaluationResult } from '@routemind/shared';
import { api, calendarIcsUrl } from '../lib/api';

function todayLocal(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${date}T12:00:00+07:00`));
}

export function CalendarScheduleView({
  evaluations,
  events,
  calendarConnected,
  onReload,
}: {
  evaluations: JobEvaluationResult[];
  events: CalendarEventRecord[];
  calendarConnected: boolean;
  onReload: () => Promise<void>;
}) {
  const [jobId, setJobId] = useState('');
  const [eventType, setEventType] = useState<CalendarEventRecord['eventType']>('work_shift');
  const [workDate, setWorkDate] = useState(todayLocal);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [title, setTitle] = useState('');
  const [locationText, setLocationText] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const selectedJob = evaluations.find((evaluation) => evaluation.job.id === jobId)?.job;

  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => `${a.workDate} ${a.startTime}`.localeCompare(`${b.workDate} ${b.startTime}`)),
    [events]
  );

  const chooseJob = (nextJobId: string) => {
    setJobId(nextJobId);
    const selected = evaluations.find((evaluation) => evaluation.job.id === nextJobId)?.job;
    if (!selected) return;
    setTitle(`ทำงาน: ${selected.title}`);
    setLocationText(selected.locationText ?? '');
  };

  const createEvent = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api.createCalendarEvent({
        jobId: jobId || null,
        title,
        eventType,
        workDate,
        startTime,
        endTime,
        locationText,
        notes,
      });
      setMessage(
        result.calendarProvider === 'google_calendar'
          ? 'เพิ่มวันทำงานลง Google Calendar แล้ว'
          : 'บันทึกวันทำงานแล้ว เปิดลิงก์เพื่อเพิ่มลง Google Calendar'
      );
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกวันทำงานไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const removeEvent = async (eventId: string) => {
    setError(null);
    try {
      await api.deleteCalendarEvent(eventId);
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบวันทำงานไม่สำเร็จ');
    }
  };

  return (
    <div className="space-y-6">
      <section className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <form onSubmit={(event) => void createEvent(event)} className="space-y-4 rounded-2xl border border-line bg-card p-5">
          <div>
            <p className="text-sm font-medium text-fg-muted">ตารางงาน</p>
            <h2 className="mt-1 font-heading text-xl font-semibold text-fg">เพิ่มวันทำงานหรือวันสัมภาษณ์</h2>
            <p className="mt-2 text-sm text-fg-muted">
              {calendarConnected
                ? 'บันทึกลง Google Calendar ที่เชื่อมไว้และเก็บสำเนาใน RouteMind'
                : 'บันทึกใน RouteMind แล้วเพิ่มเข้า Google Calendar ผ่านลิงก์หรือไฟล์ .ics'}
            </p>
          </div>

          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-fg">ประกาศงาน</span>
            <select
              value={jobId}
              onChange={(event) => chooseJob(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-line bg-well px-3 text-fg"
            >
              <option value="">ไม่ผูกกับประกาศงาน</option>
              {evaluations.map((evaluation) => (
                <option key={evaluation.job.id} value={evaluation.job.id}>
                  {evaluation.job.title}
                </option>
              ))}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-fg">ประเภท</span>
              <select
                value={eventType}
                onChange={(event) => setEventType(event.target.value as CalendarEventRecord['eventType'])}
                className="min-h-11 w-full rounded-lg border border-line bg-well px-3 text-fg"
              >
                <option value="work_shift">วันทำงาน</option>
                <option value="interview">สัมภาษณ์</option>
                <option value="reminder">เตือนความจำ</option>
              </select>
            </label>
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-fg">วันที่</span>
              <input
                type="date"
                required
                value={workDate}
                onChange={(event) => setWorkDate(event.target.value)}
                className="min-h-11 w-full rounded-lg border border-line bg-well px-3 text-fg"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-fg">เวลาเริ่ม</span>
              <input type="time" required value={startTime} onChange={(event) => setStartTime(event.target.value)} className="min-h-11 w-full rounded-lg border border-line bg-well px-3 text-fg" />
            </label>
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-fg">เวลาจบ</span>
              <input type="time" required value={endTime} onChange={(event) => setEndTime(event.target.value)} className="min-h-11 w-full rounded-lg border border-line bg-well px-3 text-fg" />
            </label>
          </div>

          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-fg">ชื่อกิจกรรม</span>
            <input required value={title} onChange={(event) => setTitle(event.target.value)} placeholder={selectedJob ? `ทำงาน: ${selectedJob.title}` : 'วันทำงาน'} className="min-h-11 w-full rounded-lg border border-line bg-well px-3 text-fg placeholder:text-fg-muted" />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-fg">สถานที่</span>
            <input value={locationText} onChange={(event) => setLocationText(event.target.value)} className="min-h-11 w-full rounded-lg border border-line bg-well px-3 text-fg" />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-fg">หมายเหตุ</span>
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} className="w-full rounded-lg border border-line bg-well px-3 py-2 text-fg" />
          </label>

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          {message && <p role="status" className="text-sm text-success">{message}</p>}
          <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-medium text-ink transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            {busy ? 'กำลังบันทึก' : calendarConnected ? 'บันทึกลง Google Calendar' : 'บันทึกวันทำงาน'}
          </button>
        </form>

        <section className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-end justify-between gap-3 border-b border-line pb-4">
            <div>
              <p className="text-sm font-medium text-fg-muted">กำหนดการของคุณ</p>
              <h2 className="mt-1 font-heading text-xl font-semibold text-fg">วันทำงานที่บันทึกไว้</h2>
            </div>
            <span className="tabular-nums text-sm text-fg-muted">{sortedEvents.length}</span>
          </div>
          {sortedEvents.length === 0 ? (
            <div className="py-12 text-center">
              <CalendarDays className="mx-auto h-8 w-8 text-fg-muted" aria-hidden="true" />
              <p className="mt-3 font-medium text-fg">ยังไม่มีวันที่ในตาราง</p>
              <p className="mt-1 text-sm text-fg-muted">เลือกงานและวันเริ่มงานเพื่อเพิ่มรายการแรก</p>
            </div>
          ) : (
            <ol className="divide-y divide-line">
              {sortedEvents.map((event) => (
                <li key={event.id} className="grid gap-3 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <p className="font-medium text-fg">{event.title}</p>
                    <p className="mt-1 text-sm text-fg-muted">{formatDate(event.workDate)} · {event.startTime}–{event.endTime}</p>
                    {event.locationText && <p className="mt-1 text-sm text-fg-muted">{event.locationText}</p>}
                    {event.notes && <p className="mt-1 text-sm text-fg-muted">{event.notes}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={event.googleCalendarTemplateUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm text-fg transition-colors hover:bg-well">
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      Google Calendar
                    </a>
                    <a href={calendarIcsUrl(event.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm text-fg transition-colors hover:bg-well">
                      <Download className="h-4 w-4" aria-hidden="true" />
                      .ics
                    </a>
                    <button type="button" aria-label={`ลบ ${event.title}`} onClick={() => void removeEvent(event.id)} className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-danger/10 hover:text-danger">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </section>
    </div>
  );
}

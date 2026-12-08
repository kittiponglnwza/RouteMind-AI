import crypto from 'node:crypto';
import type { CalendarEventRecord } from '@routemind/shared';
import type { DatabaseSync } from '../../db/database.js';

interface CalendarRow {
  id: string;
  user_id: string;
  job_id: string | null;
  title: string;
  event_type: CalendarEventRecord['eventType'];
  work_date: string;
  start_time: string;
  end_time: string;
  location_text: string;
  notes: string;
  google_event_id: string | null;
  created_at: string;
}

export interface CreateCalendarEventInput {
  jobId?: string | null;
  title: string;
  eventType: CalendarEventRecord['eventType'];
  workDate: string;
  startTime: string;
  endTime: string;
  locationText?: string;
  notes?: string;
}

function templateUrl(event: {
  title: string;
  workDate: string;
  startTime: string;
  endTime: string;
  locationText: string;
  notes: string;
}): string {
  const start = `${event.workDate.replaceAll('-', '')}T${event.startTime.replace(':', '')}00`;
  const end = `${event.workDate.replaceAll('-', '')}T${event.endTime.replace(':', '')}00`;
  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', event.title);
  url.searchParams.set('dates', `${start}/${end}`);
  url.searchParams.set('ctz', 'Asia/Bangkok');
  if (event.locationText) url.searchParams.set('location', event.locationText);
  if (event.notes) url.searchParams.set('details', event.notes);
  return url.toString();
}

function mapRow(row: CalendarRow): CalendarEventRecord {
  return {
    id: row.id,
    userId: row.user_id,
    jobId: row.job_id,
    title: row.title,
    eventType: row.event_type,
    workDate: row.work_date,
    startTime: row.start_time,
    endTime: row.end_time,
    locationText: row.location_text,
    notes: row.notes,
    googleEventId: row.google_event_id,
    googleCalendarTemplateUrl: templateUrl({
      title: row.title,
      workDate: row.work_date,
      startTime: row.start_time,
      endTime: row.end_time,
      locationText: row.location_text,
      notes: row.notes,
    }),
    createdAt: row.created_at,
  };
}

export function createCalendarEvent(
  db: DatabaseSync,
  input: CreateCalendarEventInput,
  userId = 'user-default',
  googleEventId: string | null = null
): CalendarEventRecord {
  const id = `event-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO calendar_events
      (id, user_id, job_id, title, event_type, work_date, start_time, end_time,
       location_text, notes, google_event_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    input.jobId ?? null,
    input.title.trim(),
    input.eventType,
    input.workDate,
    input.startTime,
    input.endTime,
    input.locationText?.trim() ?? '',
    input.notes?.trim() ?? '',
    googleEventId,
    now
  );
  const row = db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id) as unknown as CalendarRow;
  return mapRow(row);
}

export function listCalendarEvents(db: DatabaseSync, userId = 'user-default'): CalendarEventRecord[] {
  const rows = db.prepare(`
    SELECT * FROM calendar_events
    WHERE user_id = ?
    ORDER BY work_date ASC, start_time ASC, created_at DESC
  `).all(userId) as unknown as CalendarRow[];
  return rows.map(mapRow);
}

export function getCalendarEvent(db: DatabaseSync, eventId: string, userId = 'user-default'):
  | CalendarEventRecord
  | null {
  const row = db.prepare('SELECT * FROM calendar_events WHERE id = ? AND user_id = ?').get(eventId, userId) as unknown as CalendarRow | undefined;
  return row ? mapRow(row) : null;
}

export function removeCalendarEvent(db: DatabaseSync, eventId: string, userId = 'user-default'): boolean {
  return db.prepare('DELETE FROM calendar_events WHERE id = ? AND user_id = ?').run(eventId, userId).changes > 0;
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function icsDate(date: string, time: string): string {
  return `${date.replaceAll('-', '')}T${time.replace(':', '')}00`;
}

export function calendarEventToIcs(event: CalendarEventRecord): string {
  const uid = `${event.id}@routemind.local`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RouteMind AI//Work Calendar//TH',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${new Date(event.createdAt).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART;TZID=Asia/Bangkok:${icsDate(event.workDate, event.startTime)}`,
    `DTEND;TZID=Asia/Bangkok:${icsDate(event.workDate, event.endTime)}`,
    `SUMMARY:${icsEscape(event.title)}`,
    ...(event.locationText ? [`LOCATION:${icsEscape(event.locationText)}`] : []),
    ...(event.notes ? [`DESCRIPTION:${icsEscape(event.notes)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

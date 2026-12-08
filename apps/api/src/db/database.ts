import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: typeof DatabaseSyncType;
};

export type { DatabaseSyncType as DatabaseSync };

export function createDatabase(dbFilePath = ':memory:'): DatabaseSyncType {
  if (dbFilePath !== ':memory:') {
    const dir = path.dirname(dbFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbFilePath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbFilePath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      address_text TEXT,
      district TEXT,
      province TEXT NOT NULL DEFAULT 'กรุงเทพมหานคร',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      geocode_confidence TEXT NOT NULL DEFAULT 'exact',
      nearest_station_code TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      google_sub TEXT UNIQUE,
      password_hash TEXT,
      home_location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
      gps_consent_granted INTEGER NOT NULL DEFAULT 0,
      gps_consent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      profile_name TEXT NOT NULL DEFAULT 'ค่าเริ่มต้น',
      employment_types_json TEXT NOT NULL DEFAULT '["part_time","full_time","online"]',
      min_wage_daily REAL NOT NULL DEFAULT 400,
      work_days_json TEXT NOT NULL DEFAULT '[]',
      max_distance_km REAL NOT NULL DEFAULT 12,
      max_travel_time_min INTEGER NOT NULL DEFAULT 45,
      preferred_modes_json TEXT NOT NULL DEFAULT '["bts","mrt","bus","walk","grab"]',
      experience_level TEXT NOT NULL DEFAULT 'any',
      keywords_json TEXT NOT NULL DEFAULT '[]',
      auto_alert_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS job_sources (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      reliability_base_score REAL NOT NULL DEFAULT 80,
      is_authorized_feed INTEGER NOT NULL DEFAULT 1,
      last_synced_at TEXT
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL REFERENCES job_sources(id) ON DELETE RESTRICT,
      source_url TEXT NOT NULL,
      normalized_url_hash TEXT UNIQUE NOT NULL,
      content_fingerprint TEXT NOT NULL,
      title TEXT NOT NULL,
      company_name TEXT,
      description TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      employment_type TEXT NOT NULL DEFAULT 'part_time',
      wage_amount REAL,
      wage_unit TEXT,
      normalized_daily_wage REAL,
      working_hours_per_day REAL,
      work_days_json TEXT NOT NULL DEFAULT '[]',
      work_schedule_text TEXT,
      location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
      location_text TEXT,
      qualifications_json TEXT NOT NULL DEFAULT '[]',
      experience_required TEXT,
      contact_channels_json TEXT NOT NULL DEFAULT '[]',
      missing_fields_json TEXT NOT NULL DEFAULT '[]',
      ambiguous_fields_json TEXT NOT NULL DEFAULT '[]',
      scam_risk_score REAL NOT NULL DEFAULT 0,
      scam_flags_json TEXT NOT NULL DEFAULT '[]',
      verification_status TEXT NOT NULL DEFAULT 'verified',
      posted_at TEXT,
      feed_last_seen_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_fingerprint ON jobs(content_fingerprint);
    CREATE INDEX IF NOT EXISTS idx_jobs_employment_type ON jobs(employment_type);

    CREATE TABLE IF NOT EXISTS routes (
      id TEXT PRIMARY KEY,
      origin_location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
      destination_location_id TEXT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
      straight_distance_km REAL NOT NULL,
      recommended_option_id TEXT,
      provider_source TEXT NOT NULL,
      calculated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS route_options (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
      mode TEXT NOT NULL,
      summary_label TEXT NOT NULL,
      origin_stop TEXT,
      destination_stop TEXT,
      station_or_stop_count INTEGER NOT NULL DEFAULT 0,
      transfers_count INTEGER NOT NULL DEFAULT 0,
      distance_km REAL NOT NULL,
      duration_one_way_min INTEGER NOT NULL,
      fare_one_way_thb REAL NOT NULL,
      fare_round_trip_thb REAL NOT NULL,
      steps_json TEXT NOT NULL DEFAULT '[]',
      deep_link_url TEXT,
      is_estimated INTEGER NOT NULL DEFAULT 1,
      disclaimer_text TEXT NOT NULL,
      calculated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS job_scores (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      preference_id TEXT REFERENCES user_preferences(id) ON DELETE SET NULL,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      route_option_id TEXT REFERENCES route_options(id) ON DELETE SET NULL,
      net_income_daily_thb REAL,
      effective_hourly_income_thb REAL,
      income_norm_score REAL NOT NULL,
      travel_time_norm_score REAL NOT NULL,
      job_match_norm_score REAL NOT NULL,
      distance_norm_score REAL NOT NULL,
      reliability_norm_score REAL NOT NULL,
      total_weighted_score REAL NOT NULL,
      match_passed INTEGER NOT NULL DEFAULT 0,
      match_reasons_json TEXT NOT NULL DEFAULT '[]',
      unmet_criteria_json TEXT NOT NULL DEFAULT '[]',
      ai_recommendation_reason TEXT NOT NULL,
      calculated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saved_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, job_id)
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'interested',
      applied_via TEXT,
      applied_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, job_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      preference_id TEXT REFERENCES user_preferences(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      match_score REAL NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id TEXT REFERENCES jobs(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL DEFAULT 'work_shift',
      work_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      location_text TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      google_event_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_calendar_events_user_date
      ON calendar_events(user_id, work_date, start_time);

    CREATE TABLE IF NOT EXISTS app_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const userColumns = new Set(
    (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((column) => column.name)
  );
  if (!userColumns.has('google_sub')) {
    db.exec('ALTER TABLE users ADD COLUMN google_sub TEXT');
  }
  if (!userColumns.has('password_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL');

  const jobColumns = new Set(
    (db.prepare('PRAGMA table_info(jobs)').all() as Array<{ name: string }>).map((column) => column.name)
  );
  if (!jobColumns.has('feed_last_seen_at')) {
    db.exec('ALTER TABLE jobs ADD COLUMN feed_last_seen_at TEXT');
  }

  return db;
}

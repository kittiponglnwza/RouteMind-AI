-- RouteMind AI: Complete 11-Table PostgreSQL / Supabase + PostGIS Schema
-- Implements Section 6 of readme.md

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. locations (ตำแหน่งทางภูมิศาสตร์ + PostGIS geography)
CREATE TABLE IF NOT EXISTS locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  address_text TEXT,
  district TEXT,
  province TEXT DEFAULT 'กรุงเทพมหานคร',
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  geom GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
  ) STORED,
  geocode_confidence TEXT NOT NULL DEFAULT 'exact' CHECK (geocode_confidence IN ('exact', 'approximate', 'unknown')),
  nearest_station_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_locations_geom ON locations USING GIST (geom);

-- 2. users (ข้อมูลบัญชีผู้ใช้ + PDPA consent)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  google_sub TEXT UNIQUE,
  password_hash TEXT,
  home_location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
  gps_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  gps_consent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. user_preferences (เงื่อนไขการค้นหางาน - 1 User มีได้หลายรายการ)
CREATE TABLE IF NOT EXISTS user_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_name TEXT NOT NULL DEFAULT 'ค่าเริ่มต้น',
  employment_types JSONB NOT NULL DEFAULT '["part_time","full_time","online"]'::jsonb,
  min_wage_daily NUMERIC(10,2) DEFAULT 0,
  work_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_distance_km NUMERIC(6,2) DEFAULT 15,
  max_travel_time_min INTEGER DEFAULT 60,
  preferred_modes JSONB NOT NULL DEFAULT '["bts","mrt","bus","walk","grab"]'::jsonb,
  experience_level TEXT DEFAULT 'any',
  keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
  auto_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. job_sources (แหล่งที่มาของประกาศ)
CREATE TABLE IF NOT EXISTS job_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL CHECK (source_type IN ('facebook_page', 'facebook_public_url', 'job_website', 'company_website', 'user_url', 'user_text')),
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  reliability_base_score NUMERIC(5,2) NOT NULL DEFAULT 75,
  is_authorized_feed BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMPTZ
);

-- 5. jobs (รายละเอียดประกาศงาน + Unique Constraint & Dedup Fingerprint)
CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES job_sources(id) ON DELETE RESTRICT,
  source_url TEXT NOT NULL,
  normalized_url_hash TEXT UNIQUE NOT NULL,
  content_fingerprint TEXT NOT NULL,
  title TEXT NOT NULL,
  company_name TEXT,
  description TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  employment_type TEXT NOT NULL CHECK (employment_type IN ('part_time', 'full_time', 'online', 'freelance', 'unknown')),
  wage_amount NUMERIC(12,2),
  wage_unit TEXT CHECK (wage_unit IN ('day', 'hour', 'month')),
  normalized_daily_wage NUMERIC(12,2),
  working_hours_per_day NUMERIC(4,2),
  work_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  work_schedule_text TEXT,
  location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
  location_text TEXT,
  qualifications JSONB NOT NULL DEFAULT '[]'::jsonb,
  experience_required TEXT,
  contact_channels JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  ambiguous_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  scam_risk_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  scam_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'needs_review', 'unverified')),
  posted_at TIMESTAMPTZ,
  feed_last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_jobs_fingerprint ON jobs(content_fingerprint);

-- 6. routes (ข้อมูลเส้นทางต้นทาง-ปลายทาง)
CREATE TABLE IF NOT EXISTS routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  origin_location_id UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  destination_location_id UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  straight_distance_km NUMERIC(8,2) NOT NULL,
  recommended_option_id UUID,
  provider_source TEXT NOT NULL,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. route_options (ทางเลือกการเดินทาง BTS / MRT / รถเมล์ / Grab / เดินเท้า)
CREATE TABLE IF NOT EXISTS route_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('bts', 'mrt', 'bus', 'grab', 'walk', 'mixed')),
  summary_label TEXT NOT NULL,
  origin_stop TEXT,
  destination_stop TEXT,
  station_or_stop_count INTEGER DEFAULT 0,
  transfers_count INTEGER DEFAULT 0,
  distance_km NUMERIC(8,2) NOT NULL,
  duration_one_way_min INTEGER NOT NULL,
  fare_one_way_thb NUMERIC(8,2) NOT NULL,
  fare_round_trip_thb NUMERIC(8,2) NOT NULL,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  deep_link_url TEXT,
  is_estimated BOOLEAN NOT NULL DEFAULT TRUE,
  disclaimer_text TEXT NOT NULL,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. job_scores (คะแนนความเหมาะสมและความคุ้มค่า)
CREATE TABLE IF NOT EXISTS job_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preference_id UUID REFERENCES user_preferences(id) ON DELETE SET NULL,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  route_option_id UUID REFERENCES route_options(id) ON DELETE SET NULL,
  net_income_daily_thb NUMERIC(10,2),
  effective_hourly_income_thb NUMERIC(10,2),
  income_norm_score NUMERIC(5,2) NOT NULL,
  travel_time_norm_score NUMERIC(5,2) NOT NULL,
  job_match_norm_score NUMERIC(5,2) NOT NULL,
  distance_norm_score NUMERIC(5,2) NOT NULL,
  reliability_norm_score NUMERIC(5,2) NOT NULL,
  total_weighted_score NUMERIC(5,2) NOT NULL,
  match_passed BOOLEAN NOT NULL DEFAULT FALSE,
  match_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  unmet_criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_recommendation_reason TEXT NOT NULL,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. saved_jobs (งานที่บันทึก)
CREATE TABLE IF NOT EXISTS saved_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, job_id)
);

-- 10. applications (ประวัติการสมัครงาน)
CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'interested' CHECK (status IN ('interested', 'applied', 'interview', 'accepted', 'rejected')),
  applied_via TEXT,
  applied_at TIMESTAMPTZ,
  notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, job_id)
);

-- 11. notifications (ข้อมูลแจ้งเตือนประกาศงานใหม่)
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  preference_id UUID REFERENCES user_preferences(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  match_score NUMERIC(5,2) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Calendar events for work shifts, interviews, and reminders
CREATE TABLE IF NOT EXISTS calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'work_shift' CHECK (event_type IN ('work_shift', 'interview', 'reminder')),
  work_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  location_text TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  google_event_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_calendar_events_user_date
  ON calendar_events(user_id, work_date, start_time);

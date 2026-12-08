# RouteMind AI — AI Job Hunter & Smart Route Planner Design Specification

**Date:** 2026-12-08  
**Project:** RouteMind AI (`AI Job Hunter & Smart Route Planner`)  
**Scope:** Full 4-Phase System (Job Search Engine, Location & Route Planner, AI Intelligence, Automation & Agent) + UI/UX Design System generated via `nextlevelbuilder/ui-ux-pro-max-skill`

---

## 1. Intent & Why

Job seekers—especially part-time students, hourly workers, and commuters in Bangkok—face fragmented job listings across social pages, job boards, and company sites, while headline wages hide the real cost and time of commuting. A 500 THB/day job requiring 120 THB and 100 minutes of round-trip transit yields worse net pay and effective hourly income than a 450 THB/day job 15 minutes away for 30 THB.

**RouteMind AI** acts as a **Personal AI Job Agent** that discovers and parses job postings into structured data (without fabricating missing details), plans multi-modal Bangkok transit routes (BTS, MRT, Bus, Grab, Walking), computes true **Net Income** and **Effective Hourly Income**, detects duplicates and scam risks, ranks opportunities via a transparent **Weighted Scoring Model**, and alerts/tracks applications continuously.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **End-to-End 4-Phase Functionality:** Deliver all modules specified in `readme.md` (Job Discovery, AI Job Parser, Job Matching, Geolocation, Multi-modal Route Planner, Cost & Value Calculator, Weighted Job Ranking, Duplicate & Scam Analysis, Natural Language Search, Saved Jobs/Application Tracker, and Automated Discovery/Notifications).
2. **UI/UX Pro Max Design System:** Install and execute `nextlevelbuilder/ui-ux-pro-max-skill` (`search.py --design-system --persist`) to establish a cohesive, accessible, modern Thai/English dashboard & mobile-friendly UI before building frontend components.
3. **Zero-Config Runnable + Production API Ready (Hybrid Adapter Architecture):** Run immediately out of the box on localhost without requiring paid API keys, while supporting drop-in real credentials via `.env` (`GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`, `DATABASE_URL` / Supabase, authorized `FACEBOOK_PAGE_ACCESS_TOKEN`).
4. **Strict Data Integrity & Evaluation Targets:**
   - 100% accurate Net Income & Effective Hourly Income arithmetic across test cases.
   - 100% display of original `source_url` and route calculation metadata (`provider`, `calculated_at`).
   - ≥ 90% field extraction accuracy on Thai/English job post test suite, explicitly flagging missing/ambiguous fields as `null` / `"รอตรวจสอบ"`.
   - ≥ 95% duplicate detection and filter accuracy on test cases.

### Non-Goals
- Native iOS/Android mobile binaries (responsive web app covers desktop and mobile viewports).
- Unauthorized scraping of private Facebook groups, closed profiles, or bypassing login/anti-bot walls.
- Live payment or in-app Grab ride booking (integration uses fare estimation + official Grab Deep Link).

### Anti-Goals (Failure Conditions Even If Technically Functional)
- **Hallucinating missing job details:** Never invent wages, hours, or locations when an ad omits them.
- **Silent GPS tracking:** Never read browser geolocation without explicit user consent and manual origin fallback.
- **Broken UI without paid keys:** Never render blank map boxes or crash 500s when Google Maps or LLM keys are absent.
- **Generic/unusable UI:** Must follow the persisted `design-system/routemind-ai/MASTER.md` rules and anti-pattern checklist from `ui-ux-pro-max-skill`.

---

## 3. Constraints

1. **Platform & Compliance (`readme.md` §9):**
   - PDPA-compliant location handling: ask permission before GPS access, allow preset/manual pin selection, never share coordinates externally unless calling configured map routing APIs.
   - Store and display original `source_url` on every job record.
   - Respect Facebook Graph API permissions (only authorized Page feeds or user-submitted URLs/text) and Grab API absence (clearly label estimated Grab fares vs. app pricing via Deep Link).
   - Every route calculation must record and display `provider_source` and `calculated_at` timestamp with traffic/fare variation disclaimer.
2. **Environment:** Windows workspace (`c:\Projects\RouteMind AI`), Node.js v22.19+, npm 10.9+, Python 3.11.9 (used by `ui-ux-pro-max-skill` `search.py`).
3. **Architecture Guideline (`readme.md` §5.3):** Modular Monolith for MVP/V1 (clean service boundaries inside one backend process rather than distributed microservices).
4. **Continuous Git Commit & Push (`readme.md` line 557):** Initialize Git repository (`git init -b main`) at project start and execute `git commit` + `git push origin main` after completing and verifying every task/milestone once the remote URL is supplied by the user (if no remote URL is supplied yet, commit locally at every milestone and push as soon as `origin` is configured).

---

## 4. Architectural Approaches Considered

### Approach A: Strict Cloud-Only Integration (Requires Live Supabase + Google Maps + Gemini Keys Upfront)
- **Description:** Wire backend directly to remote Supabase PostGIS, Google Maps Routes API, and Gemini API with no local adapters.
- **Trade-offs:** Closest to cloud deployment, **but fails immediately** if any API key, billing account, or network quota is missing; expensive to test repeatedly; fragile for local demos/evaluation.

### Approach B (Recommended & Selected): Hybrid Modular Monolith with Dual Provider Adapters
- **Description:** Build the exact full-stack Modular Monolith (`React + Vite + TypeScript + Tailwind` frontend, `Node.js + Fastify + TypeScript` backend, shared Zod contracts) with clean **Provider Interfaces**:
  - **Database Layer:** Local SQLite (`node:sqlite` / `better-sqlite3`) implementing all 11 relational tables out-of-the-box + seeded realistic Bangkok job postings, paired with a production-ready **PostgreSQL / Supabase + PostGIS** schema (`supabase/migrations/001_routemind_schema.sql`) and `DATABASE_URL` repository adapter.
  - **AI Layer:** Real **Google Gemini Structured Output** (`@google/genai`) when `GEMINI_API_KEY` is present, backed by a deterministic **Thai/English NLP Rule & Heuristic Parser** so job parsing, natural-language query parsing, scam analysis, and recommendations work 100% offline and deterministically in tests.
  - **Map & Routing Layer:** Real **Google Maps JavaScript & Routes API** adapter when `GOOGLE_MAPS_API_KEY` is configured, backed by an interactive **Leaflet + OpenStreetMap** map view and a **Bangkok Multi-Modal Transit Engine** (real BTS/MRT station coordinates & fare tables, BMTA bus corridors, Grab Bangkok tariff estimator + Deep Link, and Walking routing).
- **Trade-offs:** Slightly more code for adapter interfaces, **but** guarantees a 100% working, testable, rich Bangkok experience immediately upon `npm run dev` while remaining production-ready when `.env` keys are supplied.

### Approach C: Frontend-Only Browser SPA (Mocked In-Memory State)
- **Description:** Build everything inside Vite/React using `localStorage` without a backend API or database schema.
- **Trade-offs:** Fastest initial scaffold, **but violates** `readme.md` Sections 5, 6, and 8 (no Backend REST API, no 11-table relational database, no background discovery scheduler, insecure if real API keys are added).

**Decision:** **Approach B** (builder's recommendation; preserves every requirement of `readme.md` while solving the external API/DB constraint cleanly).

---

## 5. Detailed System Design

### 5.1 Repository & Modular Monolith Structure

```text
c:\Projects\RouteMind AI\
├── .agent/skills/ui-ux-pro-max/       # Installed ui-ux-pro-max-skill (CLI / repo)
├── design-system/routemind-ai/
│   ├── MASTER.md                      # Global design system generated by search.py --persist
│   └── pages/                         # Page overrides (dashboard, search, routes, agent)
├── packages/shared/                   # Shared TypeScript types, Zod schemas, scoring math
├── apps/api/                          # Node.js + Fastify + TypeScript Modular Monolith
│   ├── src/
│   │   ├── db/                        # 11-table SQLite engine + seed data + Postgres adapter
│   │   ├── modules/
│   │   │   ├── discovery/             # URL fetcher (JSON-LD/OG/HTML), feed runner, scheduler
│   │   │   ├── ai-parser/             # Gemini structured parser + Thai NLP fallback + scam detector
│   │   │   ├── geolocation/           # Geocoder + Bangkok transit hub registry + Haversine
│   │   │   ├── routes/                # Google Routes adapter + Bangkok BTS/MRT/Bus/Grab/Walk planner
│   │   │   ├── matching-ranking/      # Preference matcher, Net/Hourly income, Weighted Scorer
│   │   │   ├── jobs/                  # CRUD, duplicate detector, saved jobs, applications
│   │   │   └── notifications/         # Matching job alert generator & read/unread API
│   │   └── server.ts
│   └── tests/                         # Vitest unit & API integration tests (evaluation metrics)
├── apps/web/                          # React + Vite + TypeScript + Tailwind CSS
│   └── src/
│       ├── components/                # UI Pro Max design-system components
│       ├── features/
│       │   ├── dashboard/             # KPI overview, value comparison chart, AI recommendations
│       │   ├── search/                # Natural-language bar, structured filters, job cards
│       │   ├── ingest/                # Add URL / raw text modal, AI parse preview & warnings
│       │   ├── job-detail/            # Net income breakdown, scam/reliability audit, score radar
│       │   ├── route-planner/         # Dual Map (Google/Leaflet) + 5-mode transit comparison + Grab link
│       │   ├── tracker/               # Saved jobs & Application status pipeline
│       │   └── notifications/         # Alert bell, preference profiles & auto-agent toggle
├── supabase/migrations/
│   └── 001_routemind_postgis.sql      # Complete 11-table PostgreSQL / Supabase + PostGIS DDL
└── .env.example                       # Documented optional keys (GEMINI, GOOGLE_MAPS, SUPABASE, FB)
```

### 5.2 UI/UX Design System Workflow (`ui-ux-pro-max-skill`)

Before writing frontend UI code:
1. Initialize the skill via `npx ui-ux-pro-max-cli init --ai antigravity` (or direct shallow clone of `https://github.com/nextlevelbuilder/ui-ux-pro-max-skill` into `.agent/skills/ui-ux-pro-max` if the npm registry package differs).
2. Run `search.py` to generate and persist the tailored design system:
   ```bash
   python <skill_path>/scripts/search.py "ai job search smart transit route planner dashboard fintech analytics thailand" --design-system --persist -p "RouteMind AI"
   ```
   Plus page-specific queries (`dashboard`, `job-search-map`, `ai-agent`) and stack guidelines (`react`, `tailwind`).
3. Apply `design-system/routemind-ai/MASTER.md` tokens directly into Tailwind theme variables:
   - Thai + Latin font pairing (e.g., Google Fonts Latin display/sans paired cleanly with `IBM Plex Sans Thai` or `Noto Sans Thai` for crisp Thai legibility).
   - Clear semantic color tokens for **Net Income (positive value)**, **Travel Cost (expense)**, **Transit Lines** (BTS Light/Dark Green, MRT Blue/Purple, Bus Amber, Grab Emerald, Walk Slate), and **Scam/Ambiguity Warnings**.
   - Enforce `ui-ux-pro-max` anti-pattern checklist: proper contrast ratios (WCAG AA), SVG icons only (`lucide-react`, no raw emoji icons), `tabular-nums` for currency/time/score tables, responsive mobile drawer + desktop split-pane map layout, and explicit loading/empty states.

### 5.3 Database Schema (All 11 Tables from `readme.md` §6)

Implemented identically in active local SQLite (with lat/lng numeric columns + spatial bounding/Haversine functions) and in `supabase/migrations/001_routemind_postgis.sql` (with `GEOGRAPHY(POINT, 4326)`):

1. `users`: `id`, `email`, `display_name`, `home_location_id`, `gps_consent_granted`, `gps_consent_at`, `created_at`
2. `user_preferences`: `id`, `user_id`, `profile_name`, `employment_types_json`, `min_wage_daily`, `work_days_json`, `max_distance_km`, `max_travel_time_min`, `preferred_modes_json`, `experience_level`, `keywords_json`, `auto_alert_enabled`, `updated_at`
3. `job_sources`: `id`, `source_type` (`facebook_page` | `facebook_public_url` | `job_website` | `company_website` | `user_url` | `user_text`), `name`, `base_url`, `reliability_base_score` (0–100), `is_authorized_feed`, `last_synced_at`
4. `locations`: `id`, `label`, `address_text`, `district`, `province`, `latitude`, `longitude`, `geocode_confidence` (`exact` | `approximate` | `unknown`), `nearest_station_code`
5. `jobs`: `id`, `source_id`, `source_url` (NOT NULL, indexed), `normalized_url_hash` (UNIQUE when URL present), `content_fingerprint` (for fuzzy dedup), `title`, `company_name`, `description`, `raw_text`, `employment_type`, `wage_amount` (nullable), `wage_unit` (`day` | `hour` | `month` | null), `normalized_daily_wage` (nullable), `working_hours_per_day` (default 8 when standard full-day, flagged if assumed), `work_days_json`, `work_schedule_text`, `location_id` (nullable), `qualifications_json`, `experience_required`, `contact_channels_json`, `missing_fields_json`, `ambiguous_fields_json`, `scam_risk_score` (0–100), `scam_flags_json`, `verification_status` (`verified` | `needs_review` | `unverified`), `posted_at`, `created_at`
6. `routes`: `id`, `origin_location_id`, `destination_location_id`, `straight_distance_km`, `recommended_option_id`, `provider_source`, `calculated_at`
7. `route_options`: `id`, `route_id`, `mode` (`bts` | `mrt` | `bus` | `grab` | `walk` | `mixed`), `summary_label`, `origin_stop`, `destination_stop`, `station_or_stop_count`, `transfers_count`, `distance_km`, `duration_one_way_min`, `fare_one_way_thb`, `fare_round_trip_thb`, `steps_json`, `deep_link_url`, `is_estimated`, `disclaimer_text`, `calculated_at`
8. `job_scores`: `id`, `user_id`, `preference_id`, `job_id`, `route_option_id`, `net_income_daily_thb` (nullable if wage unknown), `effective_hourly_income_thb` (nullable), `income_norm_score`, `travel_time_norm_score`, `job_match_norm_score`, `distance_norm_score`, `reliability_norm_score`, `total_weighted_score` (0–100), `match_passed`, `match_reasons_json`, `unmet_criteria_json`, `ai_recommendation_reason`, `calculated_at`
9. `saved_jobs`: `id`, `user_id`, `job_id`, `notes`, `created_at` (`UNIQUE(user_id, job_id)`)
10. `applications`: `id`, `user_id`, `job_id`, `status` (`interested` | `applied` | `interview` | `accepted` | `rejected`), `applied_via`, `applied_at`, `notes`, `updated_at`
11. `notifications`: `id`, `user_id`, `job_id`, `preference_id`, `title`, `message`, `match_score`, `is_read`, `created_at`

### 5.4 Core Algorithms & Domain Rules

#### A. AI Job Parser & Scam Risk Detector (`ai-parser`)
- **Input:** Raw job text and/or fetched URL metadata (OpenGraph, `<title>`, JSON-LD `JobPosting`, visible body text).
- **Zero-Hallucination Rule:** Any absent field (`wage_amount`, `work_days`, `location`, `contact`) stays `null` and is appended to `missing_fields`. Ranges (e.g., `"400-600 บาท"`) record the conservative minimum (`400`) and log an entry in `ambiguous_fields`.
- **Duplicate Detection:**
  1. Exact normalized URL hash match (strips `utm_*`, `fbclid`, trailing slashes).
  2. Content similarity ≥ 0.88 combining normalized `(title + company_name + location + wage)` bigrams/token Jaccard so reposts across sources are flagged (`is_duplicate: true`, `duplicate_of_job_id`).
- **Scam Risk Analysis (`0–100` risk, feeds `Reliability`):**
  - Flags upfront transfer/deposit keywords (`"ค่าสมัคร"`, `"ค่ามัดจำ"`, `"โอนก่อน"`, `"ค่าประกันชุด"`), unrealistic wage claims (`> 2,500 THB/day` for no-skill part-time), missing company/contact trace, or personal-chat-only suspicious patterns.
  - `Reliability Score (0–100)` = `clamp(0.45 * source.reliability_base_score + 0.35 * completeness_score + 0.20 * (100 - scam_risk_score), 0, 100)`.

#### B. Multi-Modal Bangkok Route Planner (`routes`)
For a given `(userOrigin, jobDestination)`:
- If `GOOGLE_MAPS_API_KEY` is set, queries Google Maps Routes API (`TRANSIT`, `DRIVE` for Grab time/distance, `WALK`) and enriches transit steps with Bangkok fare rules.
- Built-in **Bangkok Transit Graph & Cost Engine** (always available, zero-latency fallback):
  - Includes real coordinates for major Bangkok districts & 60+ BTS (Sukhumvit & Silom lines) and MRT (Blue & Purple lines) stations + major BMTA bus corridors.
  - **Walking:** `distance_km = haversine * 1.25` (urban street factor), `duration = distance_km / 4.8 * 60` min, `fare = 0 THB`.
  - **BTS:** Finds nearest origin/destination BTS stations; if access+egress walk ≤ 2.5 km (or motorcycle/bus feeder), computes station hops, `17–62 THB` official progressive fare + transfer/feeder cost, `~2.2 min/station + walk/wait time`.
  - **MRT:** Nearest MRT Blue/Purple stations, official `17–45 THB` progressive fare, inter-line transfer detection (`เตาปูน`, `ท่าพระ`, etc.).
  - **Bus (รถเมล์):** Matches corridor bus routes (e.g., สาย 8, 29, 34, 38, 50, 73, 136, 140, 503, 510, 511, etc.), estimates `12–25 THB` AC/regular fare (+ transfer if cross-corridor), traffic-adjusted urban bus speed (`14–18 km/h`).
  - **Grab:** Computes road distance & traffic duration; offers GrabBike (Win) (`base 25 THB + ~7.5 THB/km`) and GrabCar (`base 45 THB + ~9.5 THB/km + 2 THB/min`) estimate + deep link `https://grab.onelink.me/2695613898?pid=routemind&c=job_commute` & `grab://open?screenType=BOOKING&pickUpLatitude=...&pickUpLongitude=...&dropOffLatitude=...&dropOffLongitude=...`.
- Every `route_option` stores both `fare_one_way_thb` and `fare_round_trip_thb = fare_one_way_thb * 2`, plus `calculated_at` and `provider_source`.

#### C. Job Value Analysis & Weighted Scoring (`matching-ranking`)
- **Daily Wage Normalization:**
  - `wage_unit === 'day'` → `daily_wage = wage_amount`
  - `wage_unit === 'hour'` → `daily_wage = wage_amount * working_hours_per_day`
  - `wage_unit === 'month'` → `daily_wage = wage_amount / 22` (or `/ (work_days.length * 4.33)` when specific days/week are known; formula assumption shown in UI tooltip)
  - `wage_amount === null` → `net_income = null`, `effective_hourly = null`, `income_norm_score = 0` (marked `"ไม่ระบุค่าแรง — รอตรวจสอบ"`).
- **Formulas (`readme.md` §4.1–4.2):**
  - `Net Income` = `Daily Wage - RoundTripTravelCost`
  - `Effective Hourly Income` = `Net Income / (WorkingHoursPerDay + (RoundTripTravelMinutes / 60))`
- **Normalization (`0–100` scale across candidate pool with safe single-item bounds):**
  - `Income_norm`: `clamp((NetIncome / max(PoolMaxNetIncome, MinTargetWage * 1.5, 500)) * 100, 0, 100)` (negative net income → `0`).
  - `TravelTime_norm`: `clamp((1 - OneWayMinutes / max(UserMaxTravelMin * 1.5, 90)) * 100, 0, 100)`
  - `JobMatch_norm`: `0–100` percentage of user preference criteria satisfied (employment type 25%, min wage 25%, work days 20%, max travel/distance 20%, experience/keywords 10%).
  - `Distance_norm`: `clamp((1 - DistanceKm / max(UserMaxDistanceKm * 1.5, 25)) * 100, 0, 100)`
  - `Reliability_norm`: `0–100` reliability score (above).
- **Exact Weighted Score (`readme.md` §4.4):**
  - `Job Score = (Income_norm * 0.35) + (TravelTime_norm * 0.20) + (JobMatch_norm * 0.20) + (Distance_norm * 0.10) + (Reliability_norm * 0.15)`

#### D. Natural Language Search & Personal AI Agent (Phase 4)
- **Natural Language Search (`POST /api/search/natural`):** Parses Thai/English prompts like *"หางานพาร์ตไทม์วันเสาร์และอาทิตย์ ค่าแรงขั้นต่ำ 400 บาทต่อวัน อยู่ห่างไม่เกิน 10 กม. ใช้เวลาเดินทางไม่เกิน 45 นาที"* into structured `SearchFilter` (`employment_type: 'part_time'`, `work_days: ['saturday','sunday']`, `min_wage_daily: 400`, `max_distance_km: 10`, `max_travel_time_min: 45`), displays editable filter chips to the user, and runs the full matching + routing + ranking pipeline.
- **Automated Discovery & Notifications:** Authorized feed connector (RSS / JSON / sample public job feed endpoints + manual "Run Agent Scan Now" trigger + configurable background interval) ingests new jobs, skips duplicates, scores against active `user_preferences`, and creates `notifications` when `match_passed === true`.

---

## 6. Seed Data & Evaluation Suite (`readme.md` §10)

1. **Realistic Bangkok Seed Dataset:** Pre-loaded with 15+ realistic Bangkok part-time, full-time, and online job postings across Siam, Bang Sue, Ladprao, Ari, Asok, Rama 9, Bang Na, Victory Monument, Silom, and Rangsit (including intentional incomplete postings, a duplicate repost, and a suspicious upfront-fee scam example so every feature is demonstrable immediately).
2. **Automated Evaluation Test Suite (`apps/api/tests/evaluation.test.ts`):**
   - Verifies parser accuracy ≥ 90% across 12 Thai job ads (including `readme.md` §3.2 Bang Sue restaurant example).
   - Verifies duplicate detection ≥ 95% across URL and text-variant pairs.
   - Verifies 100% exact arithmetic on `readme.md` §4.1 (`400 - 60 = 340`), §4.2 (`340 / (8 + 1) = 37.78`), §4.3 (`Job A/B/C` comparison), and §4.4 weighted score.
   - Verifies ≥ 95% preference filter test cases and 100% presence of `source_url` and route metadata.

---

## 7. Builder Decisions Left Flexible During Implementation
- Exact NPM packages for lightweight internals (e.g., `better-sqlite3` vs Node 22 `node:sqlite`, `cheerio` vs regex/DOM parser for HTML meta/JSON-LD extraction, `recharts` vs lightweight SVG charts for income comparison).
- Exact port assignments (`3001` for Fastify API, `5173` for Vite Web with `/api` proxy).
- Visual palette/typography details produced dynamically by `ui-ux-pro-max-skill`'s `search.py --design-system`.

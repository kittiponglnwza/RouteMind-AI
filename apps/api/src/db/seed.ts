import type { DatabaseSync } from 'node:sqlite';

/** Create an empty local profile and migrate old stored job listings away. */
export function seedDatabase(db: DatabaseSync): void {
  const listingMigration = db
    .prepare('SELECT id FROM app_migrations WHERE id = ?')
    .get('2026-12-live-job-feed-only') as { id: string } | undefined;
  if (!listingMigration) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`
        DELETE FROM notifications;
        DELETE FROM saved_jobs;
        DELETE FROM applications;
        DELETE FROM job_scores;
        DELETE FROM route_options;
        DELETE FROM routes;
        DELETE FROM jobs;
        DELETE FROM job_sources;
      `);
      db.prepare(`
        UPDATE users SET home_location_id = NULL, gps_consent_granted = 0, gps_consent_at = NULL
        WHERE id = 'user-default' AND email = 'seeker@routemind.ai'
      `).run();
      db.exec(`
        DELETE FROM locations
        WHERE id NOT IN (SELECT home_location_id FROM users WHERE home_location_id IS NOT NULL)
          AND id NOT IN (SELECT location_id FROM jobs WHERE location_id IS NOT NULL)
          AND id NOT IN (SELECT origin_location_id FROM routes)
          AND id NOT IN (SELECT destination_location_id FROM routes);
      `);
      db.prepare('INSERT INTO app_migrations (id, applied_at) VALUES (?, ?)').run(
        '2026-12-live-job-feed-only',
        new Date().toISOString()
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  db.prepare(`
    UPDATE users
    SET email = 'local@routemind.local',
        display_name = 'ผู้ใช้ RouteMind',
        home_location_id = NULL,
        gps_consent_granted = 0,
        gps_consent_at = NULL
    WHERE id = 'user-default' AND email = 'seeker@routemind.ai'
  `).run();

  db.prepare(`
    UPDATE user_preferences
    SET profile_name = 'งานที่สนใจ',
        employment_types_json = '["part_time","full_time","online","freelance"]',
        min_wage_daily = 0,
        work_days_json = '[]',
        max_distance_km = 15,
        max_travel_time_min = 60,
        preferred_modes_json = '["bts","mrt","bus","walk","grab"]',
        keywords_json = '[]',
        updated_at = datetime('now')
    WHERE id = 'pref-default'
      AND profile_name LIKE 'งานพาร์ตไทม์คุ้มค่าเดินทาง%'
  `).run();

  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO users
      (id, email, display_name, home_location_id, gps_consent_granted, created_at)
    VALUES ('user-default', 'local@routemind.local', 'ผู้ใช้ RouteMind', NULL, 0, ?)
  `).run(now);

  db.prepare(`
    INSERT OR IGNORE INTO user_preferences
      (id, user_id, profile_name, employment_types_json, min_wage_daily,
       work_days_json, max_distance_km, max_travel_time_min,
       preferred_modes_json, experience_level, keywords_json,
       auto_alert_enabled, updated_at)
    VALUES ('pref-default', 'user-default', 'งานที่สนใจ',
      '["part_time","full_time","online","freelance"]', 0,
      '[]', 15, 60, '["bts","mrt","bus","walk","grab"]',
      'any', '[]', 0, ?)
  `).run(now);
}

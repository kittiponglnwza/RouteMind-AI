import { describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';

describe('Database Schema & Live-Feed-Only Seed Integrity', () => {
  it('creates all required core tables including calendar_events and app_migrations', () => {
    const db = createDatabase(':memory:');
    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[];
    const tableNames = rows.map((r) => r.name).sort();

    expect(tableNames).toEqual(
      [
        'app_migrations',
        'applications',
        'calendar_events',
        'job_scores',
        'job_sources',
        'jobs',
        'locations',
        'notifications',
        'route_options',
        'routes',
        'saved_jobs',
        'user_preferences',
        'users',
      ].sort()
    );
    db.close();
  });

  it('starts with 0 fake hardcoded jobs and creates default user/preferences idempotently', () => {
    const db = createDatabase(':memory:');
    seedDatabase(db);

    const jobCount = (db.prepare('SELECT COUNT(*) as c FROM jobs').get() as { c: number }).c;
    expect(jobCount).toBe(0);

    seedDatabase(db);
    const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    expect(userCount).toBe(1);

    db.close();
  });

  it('enforces UNIQUE constraint on normalized_url_hash to prevent duplicate job storage', () => {
    const db = createDatabase(':memory:');
    seedDatabase(db);

    db.prepare(
      `INSERT INTO job_sources (id, source_type, name, base_url, reliability_base_score, is_authorized_feed)
       VALUES ('src-test', 'job_website', 'test.org', 'https://test.org', 90, 1)`
    ).run();

    db.prepare(
      `INSERT INTO jobs (
        id, source_id, source_url, normalized_url_hash, content_fingerprint,
        title, description, raw_text, employment_type
      ) VALUES ('job-1', 'src-test', 'https://test.org/1', 'hash-1', 'fp-1', 'Title 1', 'Desc', 'Raw', 'part_time')`
    ).run();

    expect(() => {
      db.prepare(
        `INSERT INTO jobs (
          id, source_id, source_url, normalized_url_hash, content_fingerprint,
          title, description, raw_text, employment_type
        ) VALUES ('job-2', 'src-test', 'https://test.org/1', 'hash-1', 'fp-2', 'Dup', 'Desc', 'Raw', 'part_time')`
      ).run();
    }).toThrow();

    db.close();
  });
});

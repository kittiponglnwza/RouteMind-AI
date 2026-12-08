import { describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';

describe('11-Table Database Schema & Seed Integrity (README §6 & §9)', () => {
  it('creates all 11 required tables from README §6', () => {
    const db = createDatabase(':memory:');
    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[];
    const tableNames = rows.map((r) => r.name).sort();

    expect(tableNames).toEqual(
      [
        'applications',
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

  it('seeds >= 15 realistic Bangkok jobs with 100% source_url attribution and edge cases', () => {
    const db = createDatabase(':memory:');
    seedDatabase(db);

    const jobs = db.prepare('SELECT * FROM jobs').all() as Array<{
      id: string;
      source_url: string;
      missing_fields_json: string;
      scam_risk_score: number;
      verification_status: string;
    }>;

    expect(jobs.length).toBeGreaterThanOrEqual(15);
    for (const job of jobs) {
      expect(job.source_url).toMatch(/^https?:\/\//);
    }

    const incompleteJobs = jobs.filter((j) => JSON.parse(j.missing_fields_json).length > 0);
    expect(incompleteJobs.length).toBeGreaterThanOrEqual(2);

    const scamFlaggedJobs = jobs.filter((j) => j.scam_risk_score >= 60);
    expect(scamFlaggedJobs.length).toBeGreaterThanOrEqual(1);

    // Seed should remain idempotent if invoked twice
    seedDatabase(db);
    const jobsAfterReseed = db.prepare('SELECT COUNT(*) as c FROM jobs').get() as { c: number };
    expect(jobsAfterReseed.c).toBe(jobs.length);

    db.close();
  });

  it('enforces UNIQUE constraint on normalized_url_hash to prevent duplicate job storage', () => {
    const db = createDatabase(':memory:');
    seedDatabase(db);

    const first = db.prepare('SELECT source_id, normalized_url_hash FROM jobs LIMIT 1').get() as {
      source_id: string;
      normalized_url_hash: string;
    };

    expect(() => {
      db.prepare(
        `INSERT INTO jobs (
          id, source_id, source_url, normalized_url_hash, content_fingerprint,
          title, description, raw_text, employment_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        'dup-id-1',
        first.source_id,
        'https://example.com/dup',
        first.normalized_url_hash,
        'fp-dup',
        'Dup Title',
        'Dup Desc',
        'Dup Raw',
        'part_time'
      );
    }).toThrow();

    db.close();
  });
});

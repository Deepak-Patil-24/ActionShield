import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getPool, isDatabaseConfigured } from './pool.ts';
import { logger } from '../config/logger.ts';

export interface MigrationRecord {
  filename: string;
  checksum: string;
  sql: string;
}

export function loadMigrationFiles(migrationsDir = path.resolve(process.cwd(), 'database/migrations')): MigrationRecord[] {
  if (!fs.existsSync(migrationsDir)) {
    return [];
  }
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  return files.map((filename) => {
    const fullPath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');
    return { filename, checksum, sql };
  });
}

export async function runMigrations(migrationsDir?: string): Promise<{
  applied: string[];
  skipped: string[];
}> {
  if (!isDatabaseConfigured()) {
    throw new Error('Cannot run migrations: DATABASE_URL is not configured');
  }
  const pool = getPool();
  const migrations = loadMigrationFiles(migrationsDir);
  const applied: string[] = [];
  const skipped: string[] = [];

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const existingResult = await pool.query<{ filename: string; checksum: string }>(
    'SELECT filename, checksum FROM schema_migrations'
  );
  const existing = new Map(existingResult.rows.map((r) => [r.filename, r.checksum]));

  for (const migration of migrations) {
    const prevChecksum = existing.get(migration.filename);
    if (prevChecksum) {
      if (prevChecksum !== migration.checksum) {
        throw new Error(
          `Migration checksum mismatch for ${migration.filename}: expected ${prevChecksum}, got ${migration.checksum}`
        );
      }
      skipped.push(migration.filename);
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(migration.sql);
      await client.query(
        'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
        [migration.filename, migration.checksum]
      );
      await client.query('COMMIT');
      applied.push(migration.filename);
      logger.info('Applied database migration', { filename: migration.filename });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return { applied, skipped };
}

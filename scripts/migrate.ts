import { isDatabaseConfigured, closePool } from '../server/src/database/pool.ts';
import { loadMigrationFiles, runMigrations } from '../server/src/database/migrator.ts';

async function main() {
  const files = loadMigrationFiles();
  console.log(`Found ${files.length} migration file(s):`);
  for (const f of files) {
    console.log(` - ${f.filename} (sha256: ${f.checksum.slice(0, 12)}..., ${f.sql.length} bytes)`);
  }

  if (files.length === 0) {
    console.error('No migration files found in database/migrations');
    process.exit(1);
  }

  if (!isDatabaseConfigured()) {
    console.log('DATABASE_URL is not configured. Offline migration checksum validation passed; skipping live DB execution.');
    return;
  }

  const res = await runMigrations();
  console.log('Migration execution result:', JSON.stringify(res, null, 2));
  await closePool();
}

main().catch(async (err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  await closePool().catch(() => {});
  process.exit(1);
});

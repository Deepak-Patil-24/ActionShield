import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { serviceUnavailable } from '../utils/errors.ts';

let pool: Pool | null = null;

function shouldUseSsl(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  if (!env.databaseSsl) return false;
  if (
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1') ||
    connectionString.includes('sslmode=disable')
  ) {
    return false;
  }
  return { rejectUnauthorized: false };
}

export function isDatabaseConfigured(): boolean {
  return Boolean(env.databaseUrl);
}

export function getPool(): Pool {
  if (!env.databaseUrl) {
    throw serviceUnavailable(
      'PostgreSQL database is not configured. Set DATABASE_URL in server environment variables.',
      'DATABASE_NOT_CONFIGURED'
    );
  }
  if (!pool) {
    pool = new Pool({
      connectionString: env.databaseUrl,
      ssl: shouldUseSsl(env.databaseUrl),
      max: 15,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', (err) => {
      logger.error('PostgreSQL pool error', { error: err.message });
    });
  }
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  const p = getPool();
  return p.query<T>(text, params);
}

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  configured: boolean;
  latencyMs?: number;
  error?: string;
}> {
  if (!env.databaseUrl) {
    return {
      connected: false,
      configured: false,
      error: 'DATABASE_URL is not configured',
    };
  }
  const started = Date.now();
  try {
    await getPool().query('SELECT 1');
    return {
      connected: true,
      configured: true,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      connected: false,
      configured: true,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Database connection failed',
    };
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export type DbClient = Pool | PoolClient;

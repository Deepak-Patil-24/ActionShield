import Redis from 'ioredis';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';

let redisClient: Redis | null = null;

export function isRedisConfigured(): boolean {
  return Boolean(env.redisUrl);
}

export function getRedisClient(): Redis | null {
  if (!env.redisUrl) return null;
  if (!redisClient) {
    redisClient = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 3500,
      commandTimeout: 3500,
      enableReadyCheck: true,
      lazyConnect: true,
      retryStrategy: (times) => (times > 2 ? null : Math.min(times * 200, 1000)),
    });
    redisClient.on('error', (err) => {
      logger.warn('Redis connection error', { error: err.message });
    });
  }
  return redisClient;
}

export async function checkRedisHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  mode: 'redis' | 'postgres_fallback';
  latencyMs?: number;
  error?: string;
}> {
  if (!env.redisUrl) {
    return {
      configured: false,
      connected: false,
      mode: 'postgres_fallback',
      error: 'REDIS_URL is not configured; using PostgreSQL-backed background_jobs queue and schedule locks',
    };
  }

  const started = Date.now();
  try {
    const client = getRedisClient();
    if (!client) {
      return { configured: false, connected: false, mode: 'postgres_fallback' };
    }
    await Promise.race([
      (async () => {
        if (client.status === 'wait' || client.status === 'end' || client.status === 'close') {
          await client.connect();
        }
        await client.ping();
      })(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Redis health check timed out')), 4000)
      ),
    ]);
    return {
      configured: true,
      connected: true,
      mode: 'redis',
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      mode: 'postgres_fallback',
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Redis ping failed',
    };
  }
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit().catch(() => redisClient?.disconnect());
    redisClient = null;
  }
}

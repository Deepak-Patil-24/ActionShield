import 'dotenv/config';
import crypto from 'crypto';

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value.toLowerCase() === 'true' || value === '1';
}

function parseIntSafe(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Ephemeral fallback ONLY for signing dev sessions when SESSION_SECRET isn't configured yet.
// Encryption of persisted secrets requires explicit ENCRYPTION_KEY (or warns/blocks encrypted credential writes).
const ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: parseIntSafe(process.env.PORT, 3000),
  appUrl: process.env.APP_URL || `http://localhost:${parseIntSafe(process.env.PORT, 3000)}`,

  // Database (PostgreSQL / Neon)
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  databaseSsl: parseBool(process.env.DATABASE_SSL, true),

  // Redis (Optional queue/lock/cache)
  redisUrl: process.env.REDIS_URL?.trim() || '',

  // Security & Crypto
  sessionSecret: process.env.SESSION_SECRET?.trim() || ephemeralSessionSecret,
  hasExplicitSessionSecret: Boolean(process.env.SESSION_SECRET?.trim()),
  encryptionKey: process.env.ENCRYPTION_KEY?.trim() || '',
  corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),

  // Gemini AI
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen',
  geminiFallbackModel:
    process.env.GEMINI_FALLBACK_MODEL !== undefined
      ? process.env.GEMINI_FALLBACK_MODEL.trim()
      : (process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen') === 'gemini-4-hydrogen'
        ? 'gemini-3.5-flash-lite'
        : '',
  geminiTimeoutMs: parseIntSafe(process.env.GEMINI_TIMEOUT_MS, 90000),
  geminiMaxRetries: parseIntSafe(process.env.GEMINI_MAX_RETRIES, 2),

  // Hindsight Memory Cloud
  hindsightApiKey: process.env.HINDSIGHT_API_KEY?.trim() || '',
  hindsightBaseUrl: process.env.HINDSIGHT_BASE_URL?.trim() || 'https://api.hindsight.ai',
  hindsightTimeoutMs: parseIntSafe(process.env.HINDSIGHT_TIMEOUT_MS, 20000),

  // Optional SMTP Email Delivery
  smtpHost: process.env.SMTP_HOST?.trim() || '',
  smtpPort: parseIntSafe(process.env.SMTP_PORT, 587),
  smtpSecure: parseBool(process.env.SMTP_SECURE, false),
  smtpUser: process.env.SMTP_USER?.trim() || '',
  smtpPass: process.env.SMTP_PASS?.trim() || '',
  smtpFrom: process.env.SMTP_FROM?.trim() || '',

  // Optional GitHub OAuth App
  githubClientId: process.env.GITHUB_CLIENT_ID?.trim() || '',
  githubClientSecret: process.env.GITHUB_CLIENT_SECRET?.trim() || '',

  // Monitoring Worker
  enableBackgroundWorker: parseBool(process.env.ENABLE_BACKGROUND_WORKER, true),
  workerPollIntervalMs: parseIntSafe(process.env.WORKER_POLL_INTERVAL_MS, 5000),
  workerConcurrency: parseIntSafe(process.env.WORKER_CONCURRENCY, 4),
  allowPrivateMonitorTargets: parseBool(process.env.ALLOW_PRIVATE_MONITOR_TARGETS, false),
} as const;

export function getIntegrationReadiness() {
  return {
    database: {
      configured: Boolean(env.databaseUrl),
      provider: env.databaseUrl.includes('neon.tech') ? 'neon-postgres' : env.databaseUrl ? 'postgres' : 'not_configured',
    },
    redis: {
      configured: Boolean(env.redisUrl),
      fallback: 'postgres_background_jobs',
    },
    gemini: {
      configured: Boolean(env.geminiApiKey),
      model: env.geminiModel,
    },
    hindsight: {
      configured: Boolean(env.hindsightApiKey && env.hindsightBaseUrl),
      baseUrl: env.hindsightBaseUrl,
    },
    email: {
      configured: Boolean(env.smtpHost && env.smtpFrom),
    },
    githubOAuth: {
      configured: Boolean(env.githubClientId && env.githubClientSecret),
    },
    encryption: {
      configured: Boolean(env.encryptionKey),
    },
    sessionSecret: {
      explicitlyConfigured: env.hasExplicitSessionSecret,
    },
  };
}

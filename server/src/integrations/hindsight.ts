import { HindsightClient, HindsightError } from '@vectorize-io/hindsight-client';
import { env } from '../config/env.ts';
import { serviceUnavailable } from '../utils/errors.ts';

let clientInstance: HindsightClient | null = null;

export function isHindsightConfigured(): boolean {
  return Boolean(env.hindsightApiKey && env.hindsightBaseUrl);
}

export function getHindsightClient(): HindsightClient {
  if (!isHindsightConfigured()) {
    throw serviceUnavailable(
      'Hindsight Cloud is not configured. Set HINDSIGHT_API_KEY and HINDSIGHT_BASE_URL in server environment variables.',
      'HINDSIGHT_NOT_CONFIGURED'
    );
  }
  if (!clientInstance) {
    clientInstance = new HindsightClient({
      baseUrl: env.hindsightBaseUrl,
      apiKey: env.hindsightApiKey,
      userAgent: 'reliant-ai/1.0.0',
      maxAttempts: 3,
    });
  }
  return clientInstance;
}

export function formatHindsightError(err: unknown): { message: string; statusCode?: number; details?: unknown } {
  if (err instanceof HindsightError) {
    return {
      message: err.message,
      statusCode: err.statusCode,
      details: err.details,
    };
  }
  return {
    message: err instanceof Error ? err.message : String(err),
  };
}

export async function checkHindsightHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  baseUrl: string;
  apiVersion?: string;
  features?: unknown;
  latencyMs?: number;
  error?: string;
}> {
  if (!isHindsightConfigured()) {
    return {
      configured: false,
      connected: false,
      baseUrl: env.hindsightBaseUrl,
      error: 'HINDSIGHT_API_KEY or HINDSIGHT_BASE_URL is not configured',
    };
  }

  const started = Date.now();
  try {
    const client = getHindsightClient();
    const version = await client.getVersion({
      signal: AbortSignal.timeout(env.hindsightTimeoutMs),
    });
    return {
      configured: true,
      connected: true,
      baseUrl: env.hindsightBaseUrl,
      apiVersion: version.api_version,
      features: version.features,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    const formatted = formatHindsightError(err);
    return {
      configured: true,
      connected: false,
      baseUrl: env.hindsightBaseUrl,
      latencyMs: Date.now() - started,
      error: formatted.message,
    };
  }
}

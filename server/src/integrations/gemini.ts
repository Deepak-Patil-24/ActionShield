import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { rateLimited, serviceUnavailable } from '../utils/errors.ts';

let aiClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean(env.geminiApiKey);
}

export function getGeminiClient(): GoogleGenAI {
  if (!env.geminiApiKey) {
    throw serviceUnavailable(
      'GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in server environment variables.',
      'GEMINI_NOT_CONFIGURED'
    );
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: env.geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return aiClient;
}

export function isGeminiRateLimitError(errMsg: string): boolean {
  const lower = errMsg.toLowerCase();
  return (
    errMsg.includes('429') ||
    errMsg.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('rate limit exceeded') ||
    lower.includes('quota')
  );
}

function isNonRetryableAuthOrBadRequestError(errMsg: string): boolean {
  return (
    errMsg.includes('API_KEY_INVALID') ||
    errMsg.includes('PERMISSION_DENIED') ||
    errMsg.includes('400') ||
    errMsg.includes('403')
  );
}

function getGenerationConfigForModel(model: string): { thinking_level: 'low' } | undefined {
  if (
    model === 'gemini-4-hydrogen' ||
    model === 'gemini-4-neon' ||
    model === 'gemini-4-argon' ||
    model === 'gemini-4-carbon'
  ) {
    return { thinking_level: 'low' };
  }
  return undefined;
}

export function getCandidateGeminiModels(): string[] {
  const models = [env.geminiModel];
  if (env.geminiFallbackModel && env.geminiFallbackModel !== env.geminiModel) {
    models.push(env.geminiFallbackModel);
  }
  return models;
}

export async function generateStructuredJsonWithGemini<T>(params: {
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
  validate: (raw: unknown) => T;
}): Promise<{ data: T; model: string; latencyMs: number; interactionId?: string }> {
  const ai = getGeminiClient();
  const started = Date.now();
  const modelsToTry = getCandidateGeminiModels();
  let lastError: unknown;
  let sawRateLimit = false;

  for (let modelIndex = 0; modelIndex < modelsToTry.length; modelIndex++) {
    const model = modelsToTry[modelIndex];
    const generationConfig = getGenerationConfigForModel(model);
    let hitRateLimitOnModel = false;
    let hitAuthOrBadRequest = false;

    for (let attempt = 0; attempt <= env.geminiMaxRetries; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutHandle = setTimeout(() => controller.abort(), env.geminiTimeoutMs);

        const callPromise = ai.interactions.create(
          {
            model,
            input: params.input,
            system_instruction: params.systemInstruction,
            ...(generationConfig ? { generation_config: generationConfig } : {}),
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: params.schema,
            },
          },
          { signal: controller.signal }
        );

        const interaction = await Promise.race([
          callPromise,
          new Promise<never>((_, reject) => {
            controller.signal.addEventListener('abort', () => {
              reject(new Error(`Gemini request timed out after ${env.geminiTimeoutMs}ms`));
            });
          }),
        ]).finally(() => clearTimeout(timeoutHandle));

        const rawText = interaction.output_text?.trim();
        if (!rawText) {
          throw new Error('Gemini returned empty output_text');
        }

        const parsedJson = JSON.parse(rawText);
        const validated = params.validate(parsedJson);

        return {
          data: validated,
          model,
          latencyMs: Date.now() - started,
          interactionId: interaction.id,
        };
      } catch (err) {
        lastError = err;
        const errMsg = err instanceof Error ? err.message : String(err);

        if (isGeminiRateLimitError(errMsg)) {
          sawRateLimit = true;
          hitRateLimitOnModel = true;
          const hasFallback = modelIndex < modelsToTry.length - 1;
          logger.info('Gemini model rate-limited', {
            model,
            hasFallback,
            fallbackModel: hasFallback ? modelsToTry[modelIndex + 1] : null,
          });
          // Never burn retries on the same quota-exhausted model
          break;
        }

        logger.warn('Gemini structured generation attempt failed', {
          model,
          attempt: attempt + 1,
          maxRetries: env.geminiMaxRetries,
          error: errMsg,
        });

        if (isNonRetryableAuthOrBadRequestError(errMsg)) {
          hitAuthOrBadRequest = true;
          break;
        }

        if (attempt < env.geminiMaxRetries) {
          await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
        }
      }
    }

    if (hitAuthOrBadRequest) {
      break;
    }
    if (!hitRateLimitOnModel) {
      // Only fall back automatically to the alternate model on quota/rate-limit exhaustion;
      // other errors already completed full retries on the primary model.
      break;
    }
  }

  const finalErrMsg = lastError instanceof Error ? lastError.message : String(lastError);
  if (sawRateLimit && isGeminiRateLimitError(finalErrMsg)) {
    throw rateLimited(
      'Gemini API rate limit or daily free-tier quota exceeded. Wait for the quota reset or select a billing-enabled API key in Settings > Secrets.',
      'GEMINI_RATE_LIMITED',
      { providerMessage: finalErrMsg }
    );
  }

  throw serviceUnavailable(`Gemini investigation failed: ${finalErrMsg}`, 'GEMINI_CALL_FAILED');
}

export async function testGeminiConnection(): Promise<{
  configured: boolean;
  connected: boolean;
  model: string;
  latencyMs?: number;
  error?: string;
}> {
  if (!isGeminiConfigured()) {
    return {
      configured: false,
      connected: false,
      model: env.geminiModel,
      error: 'GEMINI_API_KEY is not configured',
    };
  }
  const started = Date.now();
  const ai = getGeminiClient();
  const modelsToTry = getCandidateGeminiModels();
  let lastError = '';

  for (const model of modelsToTry) {
    try {
      const generationConfig = getGenerationConfigForModel(model);
      const interaction = await ai.interactions.create({
        model,
        input: 'Reply with the single word READY.',
        ...(generationConfig ? { generation_config: generationConfig } : {}),
        store: false,
      });
      return {
        configured: true,
        connected: Boolean(interaction.output_text),
        model,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (!isGeminiRateLimitError(lastError)) {
        break;
      }
    }
  }

  return {
    configured: true,
    connected: false,
    model: env.geminiModel,
    latencyMs: Date.now() - started,
    error: lastError,
  };
}

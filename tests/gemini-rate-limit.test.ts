import { beforeEach, describe, expect, it, vi } from 'vitest';

const createMock = vi.fn();

vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class MockGoogleGenAI {
      interactions = {
        create: createMock,
      };
    },
  };
});

describe('Gemini rate-limit handling and fallback model behavior', () => {
  beforeEach(() => {
    vi.resetModules();
    createMock.mockReset();
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
    process.env.GEMINI_MAX_RETRIES = '2';
  });

  it('does not burn retries on a 429 rate-limited primary model and falls back immediately to gemini-3.5-flash-lite', async () => {
    createMock
      .mockRejectedValueOnce(
        new Error(
          '429 Rate limit exceeded for model gemini-4-hydrogen (limit: 20 requests per day on Free Tier).'
        )
      )
      .mockResolvedValueOnce({
        id: 'int_fallback_1',
        output_text: JSON.stringify({ ok: true, summary: 'Fallback succeeded' }),
      });

    const { generateStructuredJsonWithGemini } = await import('../server/src/integrations/gemini.ts');

    const result = await generateStructuredJsonWithGemini({
      systemInstruction: 'Analyze incident',
      input: 'evidence',
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } } },
      validate: (raw) => raw as { ok: boolean; summary: string },
    });

    expect(result.model).toBe('gemini-3.5-flash-lite');
    expect(result.data).toEqual({ ok: true, summary: 'Fallback succeeded' });
    // Exactly 1 attempt on primary (no wasted retries on 429) + 1 attempt on fallback
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0][0].model).toBe('gemini-4-hydrogen');
    expect(createMock.mock.calls[1][0].model).toBe('gemini-3.5-flash-lite');
    expect(createMock.mock.calls[1][0].generation_config).toBeUndefined();
  });

  it('throws 429 GEMINI_RATE_LIMITED immediately without retrying when all models hit rate limit', async () => {
    createMock.mockRejectedValue(new Error('429 Rate limit exceeded for model'));

    const { generateStructuredJsonWithGemini } = await import('../server/src/integrations/gemini.ts');

    await expect(
      generateStructuredJsonWithGemini({
        systemInstruction: 'Analyze incident',
        input: 'evidence',
        schema: { type: 'object', properties: { ok: { type: 'boolean' } } },
        validate: (raw) => raw as { ok: boolean },
      })
    ).rejects.toMatchObject({
      statusCode: 429,
      code: 'GEMINI_RATE_LIMITED',
    });

    // Only 1 call per candidate model (2 total), never 3 retries per model
    expect(createMock).toHaveBeenCalledTimes(2);
  });
});

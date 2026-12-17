import { z } from 'zod';

export const createTargetSchema = z.object({
  name: z.string().trim().min(2).max(120),
  targetType: z.enum(['http', 'https', 'service']).default('https'),
  url: z.string().trim().url().max(2048),
  environment: z.enum(['production', 'staging', 'development']).default('production'),
  description: z.string().trim().max(1000).default(''),
  frequencySeconds: z.number().int().min(15).max(86400).default(60),
  timeoutMs: z.number().int().min(500).max(60000).default(10000),
  expectedStatusCode: z.number().int().min(100).max(599).default(200),
  expectedBodySubstring: z.string().max(500).nullable().optional(),
  consecutiveFailureThreshold: z.number().int().min(1).max(20).default(3),
  recoverySuccessThreshold: z.number().int().min(1).max(20).default(2),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  enabled: z.boolean().default(true),
});

export const updateTargetSchema = createTargetSchema.partial();

export const createVerificationSchema = z.object({
  method: z.enum(['dns_txt', 'html_file', 'html_meta']),
});

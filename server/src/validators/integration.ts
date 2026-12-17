import { z } from 'zod';

export const configureIntegrationSchema = z.object({
  provider: z.enum(['github', 'slack', 'webhook_outbound', 'smtp', 'pagerduty']),
  name: z.string().trim().min(2).max(120),
  configPublic: z.record(z.string(), z.unknown()).default({}),
  credentials: z.record(z.string(), z.string()).optional(),
});

export const createWebhookEndpointSchema = z.object({
  name: z.string().trim().min(2).max(120),
  providerType: z.string().trim().min(2).max(60).default('generic_hmac'),
  targetId: z.string().uuid().nullable().optional(),
});

export const webhookIngestPayloadSchema = z.object({
  title: z.string().trim().min(3).max(240),
  description: z.string().trim().max(8000).default(''),
  severity: z.enum(['critical', 'high', 'medium', 'low', 'informational']).default('high'),
  dedupKey: z.string().trim().max(200).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

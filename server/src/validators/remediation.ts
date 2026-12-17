import { z } from 'zod';

export const createActionProposalSchema = z.object({
  catalogKey: z.enum([
    'http_deep_probe',
    'dns_diagnostic',
    'tls_certificate_inspect',
    'simulate_service_restart',
    'simulate_traffic_drain',
    'github_create_fix_pr',
  ]),
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
});

export const approveActionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().trim().max(1000).default(''),
});

export const verifyRecoverySchema = z.object({
  remediationExecutionId: z.string().uuid().optional(),
  verificationMethod: z.enum(['automated_target_check', 'manual_evidence_check']).default('automated_target_check'),
  manualVerified: z.boolean().optional(),
  notes: z.string().trim().max(2000).optional(),
});

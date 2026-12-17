import { z } from 'zod';

export const orgRoleSchema = z.enum(['owner', 'admin', 'engineer', 'viewer']);

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
    .optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email().max(255),
  role: z.enum(['admin', 'engineer', 'viewer']),
});

export const updateMemberRoleSchema = z.object({
  role: orgRoleSchema,
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(16).max(256),
});

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  settings: z
    .object({
      defaultFrequencySeconds: z.number().int().min(15).max(86400).optional(),
      defaultFailureThreshold: z.number().int().min(1).max(20).optional(),
      defaultRecoveryThreshold: z.number().int().min(1).max(20).optional(),
      alertOnDegraded: z.boolean().optional(),
      webhookRetriesEnabled: z.boolean().optional(),
    })
    .optional(),
});

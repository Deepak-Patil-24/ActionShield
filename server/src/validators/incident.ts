import { z } from 'zod';

export const incidentSeveritySchema = z.enum(['critical', 'high', 'medium', 'low', 'informational']);

export const incidentStatusSchema = z.enum([
  'detected',
  'acknowledged',
  'investigating',
  'action_required',
  'mitigating',
  'monitoring_recovery',
  'resolved',
  'closed',
  'reopened',
]);

export const createIncidentSchema = z.object({
  targetId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(3).max(240),
  description: z.string().trim().max(8000).default(''),
  severity: incidentSeveritySchema.default('high'),
  source: z.enum(['manual', 'api', 'log_event']).default('manual'),
  relatedIncidentId: z.string().uuid().nullable().optional(),
  evidence: z
    .array(
      z.object({
        evidenceType: z.enum([
          'log_excerpt',
          'diagnostic_output',
          'user_note',
          'metric_snapshot',
        ]),
        title: z.string().trim().min(1).max(200),
        content: z.string().trim().min(1).max(16000),
        metadata: z.record(z.string(), z.unknown()).optional(),
      })
    )
    .max(10)
    .optional(),
});

export const transitionIncidentSchema = z.object({
  status: incidentStatusSchema,
  comment: z.string().trim().max(4000).optional(),
  rootCauseHypothesis: z.string().trim().max(4000).optional(),
  resolutionSummary: z.string().trim().max(4000).optional(),
});

export const assignIncidentSchema = z.object({
  assignedTo: z.string().uuid().nullable(),
});

export const addCommentSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

export const addEvidenceSchema = z.object({
  evidenceType: z.enum([
    'monitoring_check',
    'log_excerpt',
    'webhook_payload',
    'tls_inspection',
    'diagnostic_output',
    'user_note',
    'metric_snapshot',
  ]),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(16000),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

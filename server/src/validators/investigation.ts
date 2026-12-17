import { z } from 'zod';

export const runInvestigationSchema = z.object({
  allowWithoutMemory: z.boolean().default(false),
  skipRecall: z.boolean().default(false),
  additionalContext: z.string().trim().max(4000).optional(),
});

export const learningLabScenarioSchema = z.object({
  scenarioKey: z.enum(['shopflow_incident_1', 'shopflow_incident_2']),
  relatedIncidentId: z.string().uuid().nullable().optional(),
});

export const reflectQuerySchema = z.object({
  query: z.string().trim().min(3).max(2000),
  incidentId: z.string().uuid().optional(),
  budget: z.enum(['low', 'mid', 'high']).default('mid'),
});

export const retainOutcomeSchema = z.object({
  confirmedByUser: z.boolean(),
  rootCauseVerified: z.boolean(),
  rootCauseSummary: z.string().trim().min(5).max(3000),
  verificationMethod: z.string().trim().min(3).max(1000),
  actualOutcome: z.enum([
    'resolved_verified',
    'mitigated_unverified',
    'failed_remediation',
    'unresolved',
  ]),
  notes: z.string().trim().max(2000).optional(),
});

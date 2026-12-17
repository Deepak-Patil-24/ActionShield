import { env } from '../config/env.ts';
import { query } from '../database/pool.ts';
import {
  formatHindsightError,
  getHindsightClient,
  isHindsightConfigured,
} from '../integrations/hindsight.ts';
import { badRequest, notFound, serviceUnavailable } from '../utils/errors.ts';
import { redactText } from '../utils/redaction.ts';
import { recordAuditLog } from './auditService.ts';
import { emitOrgEvent } from './realtimeService.ts';

export async function ensureOrganizationBank(input: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  userId?: string | null;
}) {
  const client = getHindsightClient();
  const started = Date.now();

  try {
    const profile = await client.createBank(input.bankId, {
      name: `Reliant AI - ${input.organizationName}`,
      reflectMission:
        'Analyze historical production incidents, verified fixes, failed remediations, and root cause patterns for this organization. Always distinguish verified outcomes from hypotheses.',
      retainMission:
        'Extract factual incident symptoms, affected services, environments, verified root causes, attempted actions, verified successful fixes, and failed fixes without storing secrets or personal data.',
      signal: AbortSignal.timeout(env.hindsightTimeoutMs),
    });

    await query(
      `INSERT INTO hindsight_operations (
        organization_id, bank_id, operation_type, status, request_summary, response_summary, duration_ms, triggered_by
      ) VALUES ($1, $2, 'create_bank', 'succeeded', $3::jsonb, $4::jsonb, $5, $6)`,
      [
        input.organizationId,
        input.bankId,
        JSON.stringify({ organizationName: input.organizationName }),
        JSON.stringify({ bankId: input.bankId, profile }),
        Date.now() - started,
        input.userId || null,
      ]
    );
    return profile;
  } catch (err) {
    const formatted = formatHindsightError(err);
    await query(
      `INSERT INTO hindsight_operations (
        organization_id, bank_id, operation_type, status, request_summary, error_message, duration_ms, triggered_by
      ) VALUES ($1, $2, 'create_bank', 'failed', $3::jsonb, $4, $5, $6)`,
      [
        input.organizationId,
        input.bankId,
        JSON.stringify({ organizationName: input.organizationName }),
        formatted.message,
        Date.now() - started,
        input.userId || null,
      ]
    ).catch(() => {});
    throw err;
  }
}

export async function recallForIncident(input: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incidentId: string;
  queryText: string;
  tags?: string[];
  userId?: string | null;
}) {
  if (!isHindsightConfigured()) {
    throw serviceUnavailable(
      'Hindsight Recall unavailable: HINDSIGHT_API_KEY and HINDSIGHT_BASE_URL must be configured.',
      'HINDSIGHT_NOT_CONFIGURED'
    );
  }

  const client = getHindsightClient();
  await ensureOrganizationBank({
    organizationId: input.organizationId,
    organizationName: input.organizationName,
    bankId: input.bankId,
    userId: input.userId,
  });

  const started = Date.now();
  try {
    const recallResp = await client.recall(input.bankId, input.queryText, {
      budget: 'mid',
      maxTokens: 3000,
      includeEntities: true,
      ...(input.tags && input.tags.length > 0 ? { tags: input.tags, tagsMatch: 'any' } : {}),
      signal: AbortSignal.timeout(env.hindsightTimeoutMs),
    });

    const durationMs = Date.now() - started;
    const opRes = await query<{ id: string }>(
      `INSERT INTO hindsight_operations (
        organization_id, incident_id, bank_id, operation_type, status, request_summary, response_summary, duration_ms, triggered_by
      ) VALUES ($1, $2, $3, 'recall', 'succeeded', $4::jsonb, $5::jsonb, $6, $7)
      RETURNING id`,
      [
        input.organizationId,
        input.incidentId,
        input.bankId,
        JSON.stringify({ query: input.queryText, tags: input.tags || [] }),
        JSON.stringify({ resultCount: recallResp.results.length }),
        durationMs,
        input.userId || null,
      ]
    );
    const operationId = opRes.rows[0].id;

    for (const item of recallResp.results) {
      await query(
        `INSERT INTO hindsight_memory_references (
          organization_id, incident_id, operation_id, bank_id, memory_id, memory_type,
          content_excerpt, relevance_score, metadata, relation_type
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 'recalled')`,
        [
          input.organizationId,
          input.incidentId,
          operationId,
          input.bankId,
          item.id,
          item.type || null,
          redactText(item.text).slice(0, 2000),
          item.scores?.final ?? null,
          JSON.stringify(item.metadata || {}),
        ]
      );
    }

    emitOrgEvent(input.organizationId, 'hindsight.updated', {
      operationType: 'recall',
      incidentId: input.incidentId,
      resultCount: recallResp.results.length,
    });

    return {
      operationId,
      results: recallResp.results,
      entities: recallResp.entities || null,
      durationMs,
    };
  } catch (err) {
    const formatted = formatHindsightError(err);
    await query(
      `INSERT INTO hindsight_operations (
        organization_id, incident_id, bank_id, operation_type, status, request_summary, error_message, duration_ms, triggered_by
      ) VALUES ($1, $2, $3, 'recall', 'failed', $4::jsonb, $5, $6, $7)`,
      [
        input.organizationId,
        input.incidentId,
        input.bankId,
        JSON.stringify({ query: input.queryText }),
        formatted.message,
        Date.now() - started,
        input.userId || null,
      ]
    ).catch(() => {});

    throw serviceUnavailable(`Hindsight Recall failed: ${formatted.message}`, 'HINDSIGHT_RECALL_FAILED');
  }
}

export async function reflectWithHindsight(input: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incidentId?: string | null;
  queryText: string;
  context?: string;
  budget?: 'low' | 'mid' | 'high';
  userId?: string | null;
}) {
  if (!isHindsightConfigured()) {
    throw serviceUnavailable(
      'Hindsight Reflect unavailable: HINDSIGHT_API_KEY and HINDSIGHT_BASE_URL must be configured.',
      'HINDSIGHT_NOT_CONFIGURED'
    );
  }

  const client = getHindsightClient();
  await ensureOrganizationBank({
    organizationId: input.organizationId,
    organizationName: input.organizationName,
    bankId: input.bankId,
    userId: input.userId,
  });

  const started = Date.now();
  try {
    const reflectResp = await client.reflect(input.bankId, input.queryText, {
      context: input.context,
      budget: input.budget || 'mid',
      includeFacts: true,
      signal: AbortSignal.timeout(env.hindsightTimeoutMs),
    });

    const durationMs = Date.now() - started;
    const opRes = await query<{ id: string }>(
      `INSERT INTO hindsight_operations (
        organization_id, incident_id, bank_id, operation_type, status, request_summary, response_summary, duration_ms, triggered_by
      ) VALUES ($1, $2, $3, 'reflect', 'succeeded', $4::jsonb, $5::jsonb, $6, $7)
      RETURNING id`,
      [
        input.organizationId,
        input.incidentId || null,
        input.bankId,
        JSON.stringify({ query: input.queryText, budget: input.budget || 'mid' }),
        JSON.stringify({ textLength: reflectResp.text.length, basedOn: reflectResp.based_on || null }),
        durationMs,
        input.userId || null,
      ]
    );

    emitOrgEvent(input.organizationId, 'hindsight.updated', {
      operationType: 'reflect',
      incidentId: input.incidentId || null,
      operationId: opRes.rows[0].id,
    });

    return {
      operationId: opRes.rows[0].id,
      text: reflectResp.text,
      basedOn: reflectResp.based_on || null,
      usage: reflectResp.usage || null,
      durationMs,
    };
  } catch (err) {
    const formatted = formatHindsightError(err);
    await query(
      `INSERT INTO hindsight_operations (
        organization_id, incident_id, bank_id, operation_type, status, request_summary, error_message, duration_ms, triggered_by
      ) VALUES ($1, $2, $3, 'reflect', 'failed', $4::jsonb, $5, $6, $7)`,
      [
        input.organizationId,
        input.incidentId || null,
        input.bankId,
        JSON.stringify({ query: input.queryText }),
        formatted.message,
        Date.now() - started,
        input.userId || null,
      ]
    ).catch(() => {});

    throw serviceUnavailable(`Hindsight Reflect failed: ${formatted.message}`, 'HINDSIGHT_REFLECT_FAILED');
  }
}

export async function retainVerifiedIncidentOutcome(input: {
  organizationId: string;
  organizationName: string;
  bankId: string;
  incidentId: string;
  userId: string;
  confirmedByUser: boolean;
  rootCauseVerified: boolean;
  rootCauseSummary: string;
  verificationMethod: string;
  actualOutcome: 'resolved_verified' | 'mitigated_unverified' | 'failed_remediation' | 'unresolved';
  notes?: string;
  correlationId?: string;
}) {
  if (!input.confirmedByUser) {
    throw badRequest(
      'Retaining an incident outcome in Hindsight requires explicit user confirmation (confirmedByUser: true).',
      'CONFIRMATION_REQUIRED'
    );
  }
  if (!isHindsightConfigured()) {
    throw serviceUnavailable(
      'Hindsight Retain unavailable: HINDSIGHT_API_KEY and HINDSIGHT_BASE_URL must be configured. Memory was NOT saved.',
      'HINDSIGHT_NOT_CONFIGURED'
    );
  }

  const incRes = await query<{
    id: string;
    title: string;
    description: string;
    severity: string;
    status: string;
    source: string;
    first_detected_at: Date;
    resolved_at: Date | null;
    target_name: string | null;
    target_type: string | null;
    environment: string | null;
  }>(
    `SELECT i.id, i.title, i.description, i.severity, i.status, i.source, i.first_detected_at, i.resolved_at,
            mt.name AS target_name, mt.target_type, mt.environment
     FROM incidents i
     LEFT JOIN monitored_targets mt ON mt.id = i.target_id
     WHERE i.id = $1 AND i.organization_id = $2`,
    [input.incidentId, input.organizationId]
  );

  const incident = incRes.rows[0];
  if (!incident) throw notFound('Incident not found');

  // Enforce Memory Quality Rules: unresolved incidents cannot be retained as resolved_verified
  if (
    input.actualOutcome === 'resolved_verified' &&
    !['resolved', 'closed'].includes(incident.status)
  ) {
    throw badRequest(
      `Cannot retain outcome as 'resolved_verified' while incident status is '${incident.status}'. Verify recovery and resolve the incident first.`,
      'UNVERIFIED_OUTCOME_BLOCKED'
    );
  }

  // Verify actual independent recovery check exists if claiming resolved_verified
  if (input.actualOutcome === 'resolved_verified') {
    const verRes = await query(
      `SELECT id FROM recovery_verifications
       WHERE incident_id = $1 AND organization_id = $2 AND verified = TRUE
       LIMIT 1`,
      [input.incidentId, input.organizationId]
    );
    if (verRes.rows.length === 0) {
      throw badRequest(
        'Cannot label outcome as verified without an independent passing recovery verification record.',
        'RECOVERY_VERIFICATION_REQUIRED'
      );
    }
  }

  // Gather actual executions (never treat recommendations or simulations as real production successes!)
  const execRes = await query<{
    adapter_name: string;
    execution_mode: string;
    is_simulated: boolean;
    status: string;
    name: string;
  }>(
    `SELECT re.adapter_name, re.execution_mode, re.is_simulated, re.status, ra.name
     FROM remediation_executions re
     JOIN recommended_actions ra ON ra.id = re.recommended_action_id
     WHERE re.incident_id = $1 AND re.organization_id = $2
     ORDER BY re.started_at ASC`,
    [input.incidentId, input.organizationId]
  );

  const actionsAttempted = execRes.rows.map((e) => `${e.name} [${e.is_simulated ? 'SIMULATED' : e.execution_mode}: ${e.status}]`);
  const actionsSucceeded = execRes.rows
    .filter((e) => !e.is_simulated && e.status === 'succeeded')
    .map((e) => `${e.name} (${e.adapter_name})`);
  const actionsFailed = execRes.rows
    .filter((e) => !e.is_simulated && (e.status === 'failed' || e.status === 'timed_out'))
    .map((e) => `${e.name} (${e.adapter_name})`);

  const evidenceRes = await query<{ title: string; evidence_type: string; content_sanitized: string }>(
    `SELECT title, evidence_type, content_sanitized FROM incident_evidence
     WHERE incident_id = $1 AND organization_id = $2
     ORDER BY created_at ASC LIMIT 8`,
    [input.incidentId, input.organizationId]
  );

  const memoryDocument = [
    `INCIDENT RECORD (ID: ${incident.id})`,
    `Title: ${redactText(incident.title)}`,
    `Service: ${incident.target_name || 'Unspecified'} (${incident.target_type || 'service'})`,
    `Environment: ${incident.environment || 'unspecified'}`,
    `Severity: ${incident.severity} | Status: ${incident.status} | Source: ${incident.source}`,
    `Detected At: ${new Date(incident.first_detected_at).toISOString()}`,
    `Symptoms: ${redactText(incident.description).slice(0, 1200)}`,
    `Root Cause (${input.rootCauseVerified ? 'VERIFIED FACT' : 'HYPOTHESIS - UNVERIFIED'}): ${redactText(input.rootCauseSummary)}`,
    `Evidence Observed: ${evidenceRes.rows.map((e) => `[${e.evidence_type}] ${redactText(e.title)}: ${redactText(e.content_sanitized).slice(0, 300)}`).join(' | ') || 'None recorded'}`,
    `Actions Attempted: ${actionsAttempted.join('; ') || 'None'}`,
    `Real Production Actions Succeeded: ${actionsSucceeded.join('; ') || 'None'}`,
    `Real Production Actions Failed: ${actionsFailed.join('; ') || 'None'}`,
    `Verification Method: ${redactText(input.verificationMethod)}`,
    `Actual Outcome: ${input.actualOutcome}`,
    ...(input.notes ? [`Notes: ${redactText(input.notes)}`] : []),
  ].join('\n');

  const client = getHindsightClient();
  await ensureOrganizationBank({
    organizationId: input.organizationId,
    organizationName: input.organizationName,
    bankId: input.bankId,
    userId: input.userId,
  });

  const started = Date.now();
  const tags = [
    `env:${incident.environment || 'unknown'}`,
    `severity:${incident.severity}`,
    `outcome:${input.actualOutcome}`,
    `verified:${input.actualOutcome === 'resolved_verified' ? 'true' : 'false'}`,
  ];

  try {
    const retainResp = await client.retain(input.bankId, memoryDocument, {
      documentId: `incident_${incident.id}`,
      timestamp: new Date(),
      context: `Verified incident lifecycle outcome for organization ${input.organizationId}`,
      tags,
      metadata: {
        incidentId: incident.id,
        severity: incident.severity,
        environment: incident.environment || 'unknown',
        actualOutcome: input.actualOutcome,
        rootCauseVerified: String(input.rootCauseVerified),
      },
      signal: AbortSignal.timeout(env.hindsightTimeoutMs),
    });

    const durationMs = Date.now() - started;
    const opRes = await query<{ id: string }>(
      `INSERT INTO hindsight_operations (
        organization_id, incident_id, bank_id, operation_type, status, idempotency_key,
        request_summary, response_summary, hindsight_operation_id, duration_ms, triggered_by
      ) VALUES ($1, $2, $3, 'retain', 'succeeded', $4, $5::jsonb, $6::jsonb, $7, $8, $9)
      RETURNING id`,
      [
        input.organizationId,
        input.incidentId,
        input.bankId,
        `incident_${incident.id}`,
        JSON.stringify({ tags, outcome: input.actualOutcome }),
        JSON.stringify(retainResp),
        retainResp.operation_id || null,
        durationMs,
        input.userId,
      ]
    );

    await query(
      `INSERT INTO hindsight_memory_references (
        organization_id, incident_id, operation_id, bank_id, memory_id, memory_type,
        content_excerpt, metadata, relation_type
      ) VALUES ($1, $2, $3, $4, $5, 'experience', $6, $7::jsonb, 'retained')`,
      [
        input.organizationId,
        input.incidentId,
        opRes.rows[0].id,
        input.bankId,
        `incident_${incident.id}`,
        memoryDocument.slice(0, 1500),
        JSON.stringify({ actualOutcome: input.actualOutcome, tags }),
      ]
    );

    await query(
      `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, summary, payload)
       VALUES ($1, $2, 'hindsight.memory_retained', $3, 'user', $4, $5::jsonb)`,
      [
        input.incidentId,
        input.organizationId,
        input.userId,
        `Retained incident experience in Hindsight (${input.actualOutcome})`,
        JSON.stringify({ operationId: opRes.rows[0].id, bankId: input.bankId }),
      ]
    );

    await recordAuditLog({
      organizationId: input.organizationId,
      actorUserId: input.userId,
      action: 'hindsight.retained',
      resourceType: 'incident',
      resourceId: input.incidentId,
      correlationId: input.correlationId,
      metadata: { bankId: input.bankId, actualOutcome: input.actualOutcome },
    });

    emitOrgEvent(input.organizationId, 'hindsight.updated', {
      operationType: 'retain',
      incidentId: input.incidentId,
      operationId: opRes.rows[0].id,
    });

    return {
      retained: true,
      operationId: opRes.rows[0].id,
      bankId: input.bankId,
      hindsightResponse: retainResp,
      durationMs,
    };
  } catch (err) {
    const formatted = formatHindsightError(err);
    await query(
      `INSERT INTO hindsight_operations (
        organization_id, incident_id, bank_id, operation_type, status, idempotency_key,
        request_summary, error_message, duration_ms, triggered_by
      ) VALUES ($1, $2, $3, 'retain', 'failed', $4, $5::jsonb, $6, $7, $8)`,
      [
        input.organizationId,
        input.incidentId,
        input.bankId,
        `incident_${incident.id}`,
        JSON.stringify({ tags, outcome: input.actualOutcome }),
        formatted.message,
        Date.now() - started,
        input.userId,
      ]
    ).catch(() => {});

    // Never silently pretend Hindsight succeeded!
    throw serviceUnavailable(
      `Failed to retain incident memory in Hindsight: ${formatted.message}. Memory was NOT saved.`,
      'HINDSIGHT_RETAIN_FAILED'
    );
  }
}

export async function listHindsightOperations(organizationId: string, limit = 50, offset = 0) {
  const countRes = await query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM hindsight_operations WHERE organization_id = $1',
    [organizationId]
  );
  const rowsRes = await query(
    `SELECT ho.*, i.title AS incident_title
     FROM hindsight_operations ho
     LEFT JOIN incidents i ON i.id = ho.incident_id
     WHERE ho.organization_id = $1
     ORDER BY ho.created_at DESC
     LIMIT $2 OFFSET $3`,
    [organizationId, limit, offset]
  );
  return {
    items: rowsRes.rows,
    total: Number.parseInt(countRes.rows[0]?.count || '0', 10),
  };
}

export async function listHindsightMemories(
  organizationId: string,
  organizationName: string,
  bankId: string,
  options: { limit?: number; offset?: number; q?: string; type?: string }
) {
  if (!isHindsightConfigured()) {
    return {
      configured: false,
      connected: false,
      bankId,
      items: [],
      total: 0,
      error: 'HINDSIGHT_API_KEY and HINDSIGHT_BASE_URL are not configured.',
    };
  }

  try {
    const client = getHindsightClient();
    await ensureOrganizationBank({ organizationId, organizationName, bankId });
    const listResp = await client.listMemories(bankId, {
      limit: options.limit ?? 30,
      offset: options.offset ?? 0,
      q: options.q,
      type: options.type,
      signal: AbortSignal.timeout(env.hindsightTimeoutMs),
    });
    return {
      configured: true,
      connected: true,
      bankId,
      items: listResp.items || [],
      total: listResp.total ?? (listResp.items?.length || 0),
    };
  } catch (err) {
    const formatted = formatHindsightError(err);
    return {
      configured: true,
      connected: false,
      bankId,
      items: [],
      total: 0,
      error: formatted.message,
    };
  }
}

export async function getIncidentHindsightContext(organizationId: string, incidentId: string) {
  const [opsRes, refsRes] = await Promise.all([
    query(
      `SELECT * FROM hindsight_operations
       WHERE organization_id = $1 AND incident_id = $2
       ORDER BY created_at DESC`,
      [organizationId, incidentId]
    ),
    query(
      `SELECT * FROM hindsight_memory_references
       WHERE organization_id = $1 AND incident_id = $2
       ORDER BY created_at DESC`,
      [organizationId, incidentId]
    ),
  ]);
  return {
    operations: opsRes.rows,
    references: refsRes.rows,
  };
}

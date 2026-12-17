import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { badRequest, notFound } from '../utils/errors.ts';
import { sanitizeExternalText } from '../utils/redaction.ts';
import { recordAuditLog } from './auditService.ts';
import { dispatchNotification } from './notificationService.ts';
import { emitOrgEvent } from './realtimeService.ts';

export type IncidentStatus =
  | 'detected'
  | 'acknowledged'
  | 'investigating'
  | 'action_required'
  | 'mitigating'
  | 'monitoring_recovery'
  | 'resolved'
  | 'closed'
  | 'reopened';

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low' | 'informational';

export const VALID_INCIDENT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  detected: [
    'acknowledged',
    'investigating',
    'action_required',
    'mitigating',
    'monitoring_recovery',
    'resolved',
    'closed',
  ],
  acknowledged: [
    'investigating',
    'action_required',
    'mitigating',
    'monitoring_recovery',
    'resolved',
    'closed',
  ],
  investigating: [
    'action_required',
    'mitigating',
    'monitoring_recovery',
    'resolved',
    'closed',
  ],
  action_required: [
    'investigating',
    'mitigating',
    'monitoring_recovery',
    'resolved',
    'closed',
  ],
  mitigating: [
    'action_required',
    'monitoring_recovery',
    'resolved',
    'investigating',
    'closed',
  ],
  monitoring_recovery: [
    'resolved',
    'mitigating',
    'investigating',
    'action_required',
    'reopened',
  ],
  resolved: ['closed', 'reopened'],
  closed: ['reopened'],
  reopened: [
    'acknowledged',
    'investigating',
    'action_required',
    'mitigating',
    'monitoring_recovery',
    'resolved',
    'closed',
  ],
};

export function isValidIncidentTransition(from: IncidentStatus, to: IncidentStatus): boolean {
  return VALID_INCIDENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export async function createIncident(input: {
  organizationId: string;
  targetId?: string | null;
  title: string;
  description: string;
  severity: IncidentSeverity;
  source: 'monitoring' | 'manual' | 'webhook' | 'api' | 'log_event';
  createdByUserId?: string | null;
  dedupFingerprint?: string | null;
  relatedIncidentId?: string | null;
  actorType?: 'user' | 'system' | 'worker' | 'webhook';
  evidence?: Array<{
    evidenceType: string;
    title: string;
    content: string;
    metadata?: Record<string, unknown>;
    source?: string;
  }>;
  correlationId?: string;
}) {
  if (input.targetId) {
    const targetRes = await query(
      'SELECT id FROM monitored_targets WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
      [input.targetId, input.organizationId]
    );
    if (targetRes.rows.length === 0) {
      throw notFound('Target not found in this organization');
    }
  }

  if (input.relatedIncidentId) {
    const relRes = await query(
      'SELECT id FROM incidents WHERE id = $1 AND organization_id = $2',
      [input.relatedIncidentId, input.organizationId]
    );
    if (relRes.rows.length === 0) {
      throw notFound('Related incident not found in this organization');
    }
  }

  const sanitizedTitle = sanitizeExternalText(input.title, 240);
  const sanitizedDescription = sanitizeExternalText(input.description, 8000);

  const result = await withTransaction(async (client) => {
    // Incident deduplication: if fingerprint matches an active non-resolved/non-closed incident, append an event instead of creating a duplicate
    if (input.dedupFingerprint) {
      const existingRes = await client.query(
        `SELECT * FROM incidents
         WHERE organization_id = $1
           AND dedup_fingerprint = $2
           AND status NOT IN ('resolved', 'closed')
         ORDER BY first_detected_at DESC
         LIMIT 1
         FOR UPDATE`,
        [input.organizationId, input.dedupFingerprint]
      );
      if (existingRes.rows.length > 0) {
        const existing = existingRes.rows[0];
        await client.query(
          `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, summary, payload)
           VALUES ($1, $2, 'incident.deduplicated_signal', $3, $4, $5, $6::jsonb)`,
          [
            existing.id,
            input.organizationId,
            input.createdByUserId || null,
            input.actorType || 'system',
            `Deduplicated matching ${input.source} signal: ${sanitizedTitle}`,
            JSON.stringify({ source: input.source, severity: input.severity }),
          ]
        );
        await client.query('UPDATE incidents SET last_updated_at = NOW(), updated_at = NOW() WHERE id = $1', [
          existing.id,
        ]);
        return { incident: existing, deduplicated: true };
      }
    }

    const incRes = await client.query(
      `INSERT INTO incidents (
        organization_id, target_id, title, description, severity, source, status,
        created_by, dedup_fingerprint, related_incident_id
      ) VALUES ($1, $2, $3, $4, $5, $6, 'detected', $7, $8, $9)
      RETURNING *`,
      [
        input.organizationId,
        input.targetId || null,
        sanitizedTitle,
        sanitizedDescription,
        input.severity,
        input.source,
        input.createdByUserId || null,
        input.dedupFingerprint || null,
        input.relatedIncidentId || null,
      ]
    );
    const incident = incRes.rows[0];

    await client.query(
      `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, to_status, summary, payload)
       VALUES ($1, $2, 'incident.detected', $3, $4, 'detected', $5, $6::jsonb)`,
      [
        incident.id,
        input.organizationId,
        input.createdByUserId || null,
        input.actorType || 'user',
        `Incident detected via ${input.source}: ${sanitizedTitle}`,
        JSON.stringify({ severity: input.severity, source: input.source }),
      ]
    );

    if (input.evidence && input.evidence.length > 0) {
      for (const ev of input.evidence) {
        await client.query(
          `INSERT INTO incident_evidence (incident_id, organization_id, evidence_type, title, content_sanitized, metadata, source, added_by)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
          [
            incident.id,
            input.organizationId,
            ev.evidenceType,
            sanitizeExternalText(ev.title, 200),
            sanitizeExternalText(ev.content, 16000),
            JSON.stringify(ev.metadata || {}),
            ev.source || input.source,
            input.createdByUserId || null,
          ]
        );
      }
    }

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.createdByUserId || null,
        action: 'incident.created',
        resourceType: 'incident',
        resourceId: incident.id,
        correlationId: input.correlationId,
        metadata: { severity: input.severity, source: input.source },
      },
      client
    );

    return { incident, deduplicated: false };
  });

  if (!result.deduplicated) {
    emitOrgEvent(input.organizationId, 'incident.created', {
      incidentId: result.incident.id,
      title: result.incident.title,
      severity: result.incident.severity,
      status: result.incident.status,
    });
  }

  if (!result.deduplicated && (input.severity === 'critical' || input.severity === 'high')) {
    await dispatchNotification({
      organizationId: input.organizationId,
      incidentId: result.incident.id,
      eventType: input.severity === 'critical' ? 'incident.critical_created' : 'incident.high_created',
      title: `[${input.severity.toUpperCase()}] ${sanitizedTitle}`,
      body: sanitizedDescription || sanitizedTitle,
    });
  }

  return result;
}

export async function listIncidents(
  organizationId: string,
  options: {
    limit: number;
    offset: number;
    status?: string;
    severity?: string;
    source?: string;
    targetId?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    sortOrder?: string;
  }
) {
  const conditions = ['i.organization_id = $1'];
  const params: unknown[] = [organizationId];

  if (options.status) {
    params.push(options.status);
    conditions.push(`i.status = $${params.length}`);
  }
  if (options.severity) {
    params.push(options.severity);
    conditions.push(`i.severity = $${params.length}`);
  }
  if (options.source) {
    params.push(options.source);
    conditions.push(`i.source = $${params.length}`);
  }
  if (options.targetId) {
    params.push(options.targetId);
    conditions.push(`i.target_id = $${params.length}`);
  }
  if (options.search) {
    params.push(`%${options.search}%`);
    conditions.push(`(i.title ILIKE $${params.length} OR i.description ILIKE $${params.length})`);
  }
  if (options.dateFrom) {
    params.push(options.dateFrom);
    conditions.push(`i.first_detected_at >= $${params.length}::timestamptz`);
  }
  if (options.dateTo) {
    params.push(options.dateTo);
    conditions.push(`i.first_detected_at <= $${params.length}::timestamptz`);
  }

  const sortColMap: Record<string, string> = {
    first_detected_at: 'i.first_detected_at',
    last_updated_at: 'i.last_updated_at',
    severity: "CASE i.severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END",
    status: 'i.status',
  };
  const sortExpr = sortColMap[options.sortBy || 'first_detected_at'] || 'i.first_detected_at';
  const sortDir = options.sortOrder === 'asc' ? 'ASC' : 'DESC';

  const where = conditions.join(' AND ');
  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM incidents i WHERE ${where}`,
    params
  );

  params.push(options.limit, options.offset);
  const rowsRes = await query(
    `SELECT i.*, mt.name AS target_name, mt.url AS target_url, u.full_name AS assigned_to_name
     FROM incidents i
     LEFT JOIN monitored_targets mt ON mt.id = i.target_id
     LEFT JOIN users u ON u.id = i.assigned_to
     WHERE ${where}
     ORDER BY ${sortExpr} ${sortDir}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    items: rowsRes.rows,
    total: Number.parseInt(countRes.rows[0]?.count || '0', 10),
  };
}

export async function getIncidentDetail(organizationId: string, incidentId: string) {
  const incRes = await query(
    `SELECT i.*, mt.name AS target_name, mt.url AS target_url, mt.environment AS target_environment,
            mt.health_state AS target_health_state, mt.ownership_verified AS target_ownership_verified,
            u.full_name AS assigned_to_name, u.email AS assigned_to_email
     FROM incidents i
     LEFT JOIN monitored_targets mt ON mt.id = i.target_id
     LEFT JOIN users u ON u.id = i.assigned_to
     WHERE i.id = $1 AND i.organization_id = $2`,
    [incidentId, organizationId]
  );

  const incident = incRes.rows[0];
  if (!incident) {
    throw notFound('Incident not found');
  }

  const [
    eventsRes,
    commentsRes,
    evidenceRes,
    investigationsRes,
    actionsRes,
    approvalsRes,
    executionsRes,
    verificationsRes,
    memoryRefsRes,
    relatedRes,
  ] = await Promise.all([
    query(
      `SELECT ie.*, u.full_name AS actor_name
       FROM incident_events ie
       LEFT JOIN users u ON u.id = ie.actor_user_id
       WHERE ie.incident_id = $1 AND ie.organization_id = $2
       ORDER BY ie.created_at ASC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT ic.*, u.full_name AS author_name, u.email AS author_email
       FROM incident_comments ic
       JOIN users u ON u.id = ic.author_user_id
       WHERE ic.incident_id = $1 AND ic.organization_id = $2
       ORDER BY ic.created_at ASC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT * FROM incident_evidence
       WHERE incident_id = $1 AND organization_id = $2
       ORDER BY created_at ASC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT * FROM investigations
       WHERE incident_id = $1 AND organization_id = $2
       ORDER BY version DESC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT * FROM recommended_actions
       WHERE incident_id = $1 AND organization_id = $2
       ORDER BY created_at DESC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT ra.*, u.full_name AS decided_by_name
       FROM remediation_approvals ra
       LEFT JOIN users u ON u.id = ra.decided_by
       WHERE ra.incident_id = $1 AND ra.organization_id = $2
       ORDER BY ra.decided_at DESC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT re.*, act.name AS action_name, act.catalog_key, u.full_name AS executed_by_name
       FROM remediation_executions re
       JOIN recommended_actions act ON act.id = re.recommended_action_id
       LEFT JOIN users u ON u.id = re.executed_by
       WHERE re.incident_id = $1 AND re.organization_id = $2
       ORDER BY re.started_at DESC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT rv.*, u.full_name AS verified_by_name
       FROM recovery_verifications rv
       LEFT JOIN users u ON u.id = rv.verified_by
       WHERE rv.incident_id = $1 AND rv.organization_id = $2
       ORDER BY rv.verified_at DESC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT * FROM hindsight_memory_references
       WHERE incident_id = $1 AND organization_id = $2
       ORDER BY created_at DESC`,
      [incidentId, organizationId]
    ),
    query(
      `SELECT id, title, severity, status, first_detected_at, resolved_at
       FROM incidents
       WHERE organization_id = $1 AND id <> $2
         AND ($3::uuid IS NOT NULL AND target_id = $3 OR id = $4::uuid OR related_incident_id = $2)
       ORDER BY first_detected_at DESC
       LIMIT 6`,
      [organizationId, incidentId, incident.target_id || null, incident.related_incident_id || null]
    ),
  ]);

  return {
    incident,
    timeline: eventsRes.rows,
    comments: commentsRes.rows,
    evidence: evidenceRes.rows,
    investigations: investigationsRes.rows,
    recommendedActions: actionsRes.rows,
    remediationApprovals: approvalsRes.rows,
    remediationExecutions: executionsRes.rows,
    recoveryVerifications: verificationsRes.rows,
    hindsightReferences: memoryRefsRes.rows,
    relatedIncidents: relatedRes.rows,
  };
}

export async function transitionIncidentStatus(input: {
  organizationId: string;
  incidentId: string;
  toStatus: IncidentStatus;
  userId?: string | null;
  actorType?: 'user' | 'system' | 'worker';
  comment?: string;
  rootCauseHypothesis?: string;
  resolutionSummary?: string;
  correlationId?: string;
}) {
  const updated = await withTransaction(async (client) => {
    const incRes = await client.query<{
      id: string;
      status: IncidentStatus;
      title: string;
      acknowledged_at: Date | null;
    }>(
      'SELECT id, status, title, acknowledged_at FROM incidents WHERE id = $1 AND organization_id = $2 FOR UPDATE',
      [input.incidentId, input.organizationId]
    );
    const current = incRes.rows[0];
    if (!current) {
      throw notFound('Incident not found');
    }

    if (current.status === input.toStatus) {
      return current;
    }

    if (!isValidIncidentTransition(current.status, input.toStatus)) {
      throw badRequest(
        `Invalid status transition from '${current.status}' to '${input.toStatus}'`,
        'INVALID_STATUS_TRANSITION',
        { from: current.status, to: input.toStatus, allowed: VALID_INCIDENT_TRANSITIONS[current.status] }
      );
    }

    const res = await client.query(
      `UPDATE incidents SET
        status = $1,
        acknowledged_at = CASE WHEN $1 = 'acknowledged' AND acknowledged_at IS NULL THEN NOW() ELSE acknowledged_at END,
        resolved_at = CASE WHEN $1 = 'resolved' THEN NOW() ELSE resolved_at END,
        closed_at = CASE WHEN $1 = 'closed' THEN NOW() ELSE closed_at END,
        reopened_at = CASE WHEN $1 = 'reopened' THEN NOW() ELSE reopened_at END,
        root_cause_hypothesis = COALESCE($2, root_cause_hypothesis),
        resolution_summary = COALESCE($3, resolution_summary),
        last_updated_at = NOW(),
        updated_at = NOW()
       WHERE id = $4 AND organization_id = $5
       RETURNING *`,
      [
        input.toStatus,
        input.rootCauseHypothesis ? sanitizeExternalText(input.rootCauseHypothesis, 4000) : null,
        input.resolutionSummary ? sanitizeExternalText(input.resolutionSummary, 4000) : null,
        input.incidentId,
        input.organizationId,
      ]
    );

    await client.query(
      `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, from_status, to_status, summary, payload)
       VALUES ($1, $2, 'incident.status_changed', $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        input.incidentId,
        input.organizationId,
        input.userId || null,
        input.actorType || 'user',
        current.status,
        input.toStatus,
        `Status changed from ${current.status} to ${input.toStatus}`,
        JSON.stringify({ comment: input.comment || null }),
      ]
    );

    if (input.comment && input.userId) {
      await client.query(
        `INSERT INTO incident_comments (incident_id, organization_id, author_user_id, body)
         VALUES ($1, $2, $3, $4)`,
        [input.incidentId, input.organizationId, input.userId, sanitizeExternalText(input.comment, 4000)]
      );
    }

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.userId || null,
        action: 'incident.status_changed',
        resourceType: 'incident',
        resourceId: input.incidentId,
        correlationId: input.correlationId,
        metadata: { from: current.status, to: input.toStatus },
      },
      client
    );

    return res.rows[0];
  });

  emitOrgEvent(input.organizationId, 'incident.updated', {
    incidentId: input.incidentId,
    status: updated.status,
  });

  await dispatchNotification({
    organizationId: input.organizationId,
    incidentId: input.incidentId,
    eventType: 'incident.status_changed',
    title: `Incident updated: ${updated.status}`,
    body: `Incident "${updated.title}" transitioned to ${updated.status}.`,
  });

  return updated;
}

export async function assignIncident(input: {
  organizationId: string;
  incidentId: string;
  assignedTo: string | null;
  actorUserId: string;
  correlationId?: string;
}) {
  if (input.assignedTo) {
    const memberCheck = await query(
      'SELECT 1 FROM organization_members WHERE organization_id = $1 AND user_id = $2',
      [input.organizationId, input.assignedTo]
    );
    if (memberCheck.rows.length === 0) {
      throw badRequest('Assigned user must be a member of this organization', 'INVALID_ASSIGNEE');
    }
  }

  const updated = await withTransaction(async (client) => {
    const res = await client.query(
      `UPDATE incidents SET assigned_to = $1, last_updated_at = NOW(), updated_at = NOW()
       WHERE id = $2 AND organization_id = $3
       RETURNING *`,
      [input.assignedTo, input.incidentId, input.organizationId]
    );
    if (res.rows.length === 0) {
      throw notFound('Incident not found');
    }

    await client.query(
      `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, summary, payload)
       VALUES ($1, $2, 'incident.assigned', $3, 'user', $4, $5::jsonb)`,
      [
        input.incidentId,
        input.organizationId,
        input.actorUserId,
        input.assignedTo ? 'Incident assigned to team member' : 'Incident unassigned',
        JSON.stringify({ assignedTo: input.assignedTo }),
      ]
    );

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        action: 'incident.assigned',
        resourceType: 'incident',
        resourceId: input.incidentId,
        correlationId: input.correlationId,
        metadata: { assignedTo: input.assignedTo },
      },
      client
    );

    return res.rows[0];
  });

  emitOrgEvent(input.organizationId, 'incident.assigned', {
    incidentId: input.incidentId,
    assignedTo: input.assignedTo,
  });

  if (input.assignedTo) {
    await dispatchNotification({
      organizationId: input.organizationId,
      incidentId: input.incidentId,
      targetUserId: input.assignedTo,
      eventType: 'incident.assigned',
      title: `Assigned: ${updated.title}`,
      body: `You were assigned to incident "${updated.title}".`,
    });
  }

  return updated;
}

export async function addIncidentComment(input: {
  organizationId: string;
  incidentId: string;
  userId: string;
  body: string;
}) {
  const incRes = await query('SELECT id FROM incidents WHERE id = $1 AND organization_id = $2', [
    input.incidentId,
    input.organizationId,
  ]);
  if (incRes.rows.length === 0) throw notFound('Incident not found');

  const sanitized = sanitizeExternalText(input.body, 4000);
  const res = await query(
    `INSERT INTO incident_comments (incident_id, organization_id, author_user_id, body)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.incidentId, input.organizationId, input.userId, sanitized]
  );

  await query(
    `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, summary)
     VALUES ($1, $2, 'incident.comment_added', $3, 'user', 'Comment added')`,
    [input.incidentId, input.organizationId, input.userId]
  );

  emitOrgEvent(input.organizationId, 'incident.commented', {
    incidentId: input.incidentId,
    commentId: res.rows[0].id,
  });

  return res.rows[0];
}

export async function addIncidentEvidence(input: {
  organizationId: string;
  incidentId: string;
  userId?: string | null;
  evidenceType: string;
  title: string;
  content: string;
  metadata?: Record<string, unknown>;
  source?: string;
}) {
  const incRes = await query('SELECT id FROM incidents WHERE id = $1 AND organization_id = $2', [
    input.incidentId,
    input.organizationId,
  ]);
  if (incRes.rows.length === 0) throw notFound('Incident not found');

  const res = await query(
    `INSERT INTO incident_evidence (incident_id, organization_id, evidence_type, title, content_sanitized, metadata, source, added_by)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
     RETURNING *`,
    [
      input.incidentId,
      input.organizationId,
      input.evidenceType,
      sanitizeExternalText(input.title, 200),
      sanitizeExternalText(input.content, 16000),
      JSON.stringify(input.metadata || {}),
      input.source || 'user',
      input.userId || null,
    ]
  );
  return res.rows[0];
}

import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { notFound } from '../utils/errors.ts';
import { recordAuditLog } from './auditService.ts';
import { validateMonitorUrl } from './ssrfService.ts';

export async function createTarget(input: {
  organizationId: string;
  userId: string;
  name: string;
  targetType: 'http' | 'https' | 'service';
  url: string;
  environment: 'production' | 'staging' | 'development';
  description: string;
  frequencySeconds: number;
  timeoutMs: number;
  expectedStatusCode: number;
  expectedBodySubstring?: string | null;
  consecutiveFailureThreshold: number;
  recoverySuccessThreshold: number;
  tags: string[];
  enabled: boolean;
  correlationId?: string;
}) {
  const validated = await validateMonitorUrl(input.url);

  const created = await withTransaction(async (client) => {
    const res = await client.query(
      `INSERT INTO monitored_targets (
        organization_id, name, target_type, url, hostname, environment, description,
        frequency_seconds, timeout_ms, expected_status_code, expected_body_substring,
        consecutive_failure_threshold, recovery_success_threshold, tags, enabled, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      RETURNING *`,
      [
        input.organizationId,
        input.name,
        input.targetType,
        validated.url.toString(),
        validated.hostname,
        input.environment,
        input.description,
        input.frequencySeconds,
        input.timeoutMs,
        input.expectedStatusCode,
        input.expectedBodySubstring || null,
        input.consecutiveFailureThreshold,
        input.recoverySuccessThreshold,
        input.tags,
        input.enabled,
        input.userId,
      ]
    );
    const target = res.rows[0];

    await client.query(
      `INSERT INTO monitoring_schedules (target_id, organization_id, next_run_at, paused)
       VALUES ($1, $2, NOW(), $3)`,
      [target.id, input.organizationId, !input.enabled]
    );

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.userId,
        action: 'target.created',
        resourceType: 'monitored_target',
        resourceId: target.id,
        correlationId: input.correlationId,
        metadata: { name: target.name, url: target.url, environment: target.environment },
      },
      client
    );

    return target;
  });

  return created;
}

export async function listTargets(
  organizationId: string,
  options: { limit: number; offset: number; environment?: string; healthState?: string; enabled?: boolean }
) {
  const conditions = ['organization_id = $1', 'deleted_at IS NULL'];
  const params: unknown[] = [organizationId];

  if (options.environment) {
    params.push(options.environment);
    conditions.push(`environment = $${params.length}`);
  }
  if (options.healthState) {
    params.push(options.healthState);
    conditions.push(`health_state = $${params.length}`);
  }
  if (options.enabled !== undefined) {
    params.push(options.enabled);
    conditions.push(`enabled = $${params.length}`);
  }

  const where = conditions.join(' AND ');
  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM monitored_targets WHERE ${where}`,
    params
  );

  params.push(options.limit, options.offset);
  const rowsRes = await query(
    `SELECT * FROM monitored_targets WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    items: rowsRes.rows,
    total: Number.parseInt(countRes.rows[0]?.count || '0', 10),
  };
}

export async function getTargetById(organizationId: string, targetId: string) {
  const res = await query(
    'SELECT * FROM monitored_targets WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
    [targetId, organizationId]
  );
  if (res.rows.length === 0) {
    throw notFound('Monitored target not found');
  }
  return res.rows[0];
}

export async function updateTarget(
  organizationId: string,
  targetId: string,
  userId: string,
  updates: Partial<{
    name: string;
    targetType: 'http' | 'https' | 'service';
    url: string;
    environment: 'production' | 'staging' | 'development';
    description: string;
    frequencySeconds: number;
    timeoutMs: number;
    expectedStatusCode: number;
    expectedBodySubstring: string | null;
    consecutiveFailureThreshold: number;
    recoverySuccessThreshold: number;
    tags: string[];
    enabled: boolean;
  }>,
  correlationId?: string
) {
  const existing = await getTargetById(organizationId, targetId);

  let validatedUrl = existing.url as string;
  let validatedHostname = existing.hostname as string;
  let resetOwnership = false;

  if (updates.url && updates.url !== existing.url) {
    const dest = await validateMonitorUrl(updates.url);
    validatedUrl = dest.url.toString();
    if (dest.hostname !== existing.hostname) {
      resetOwnership = true;
    }
    validatedHostname = dest.hostname;
  }

  const updated = await withTransaction(async (client) => {
    const res = await client.query(
      `UPDATE monitored_targets SET
        name = $1,
        target_type = $2,
        url = $3,
        hostname = $4,
        environment = $5,
        description = $6,
        frequency_seconds = $7,
        timeout_ms = $8,
        expected_status_code = $9,
        expected_body_substring = $10,
        consecutive_failure_threshold = $11,
        recovery_success_threshold = $12,
        tags = $13,
        enabled = $14,
        ownership_verified = CASE WHEN $15 THEN FALSE ELSE ownership_verified END,
        ownership_verified_at = CASE WHEN $15 THEN NULL ELSE ownership_verified_at END,
        updated_at = NOW()
      WHERE id = $16 AND organization_id = $17 AND deleted_at IS NULL
      RETURNING *`,
      [
        updates.name ?? existing.name,
        updates.targetType ?? existing.target_type,
        validatedUrl,
        validatedHostname,
        updates.environment ?? existing.environment,
        updates.description ?? existing.description,
        updates.frequencySeconds ?? existing.frequency_seconds,
        updates.timeoutMs ?? existing.timeout_ms,
        updates.expectedStatusCode ?? existing.expected_status_code,
        updates.expectedBodySubstring !== undefined
          ? updates.expectedBodySubstring
          : existing.expected_body_substring,
        updates.consecutiveFailureThreshold ?? existing.consecutive_failure_threshold,
        updates.recoverySuccessThreshold ?? existing.recovery_success_threshold,
        updates.tags ?? existing.tags,
        updates.enabled ?? existing.enabled,
        resetOwnership,
        targetId,
        organizationId,
      ]
    );

    if (updates.enabled !== undefined) {
      await client.query(
        'UPDATE monitoring_schedules SET paused = $1, updated_at = NOW() WHERE target_id = $2',
        [!updates.enabled, targetId]
      );
    }

    await recordAuditLog(
      {
        organizationId,
        actorUserId: userId,
        action: 'target.updated',
        resourceType: 'monitored_target',
        resourceId: targetId,
        correlationId,
        metadata: { resetOwnership },
      },
      client
    );

    return res.rows[0];
  });

  return updated;
}

export async function deleteTarget(
  organizationId: string,
  targetId: string,
  userId: string,
  correlationId?: string
) {
  await getTargetById(organizationId, targetId);
  await withTransaction(async (client) => {
    await client.query(
      'UPDATE monitored_targets SET deleted_at = NOW(), enabled = FALSE, updated_at = NOW() WHERE id = $1 AND organization_id = $2',
      [targetId, organizationId]
    );
    await client.query(
      'UPDATE monitoring_schedules SET paused = TRUE, updated_at = NOW() WHERE target_id = $1',
      [targetId]
    );
    await recordAuditLog(
      {
        organizationId,
        actorUserId: userId,
        action: 'target.deleted',
        resourceType: 'monitored_target',
        resourceId: targetId,
        correlationId,
      },
      client
    );
  });
  return { deleted: true };
}

export async function listTargetChecks(
  organizationId: string,
  targetId: string,
  limit: number,
  offset: number
) {
  await getTargetById(organizationId, targetId);
  const countRes = await query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM monitoring_checks WHERE target_id = $1 AND organization_id = $2',
    [targetId, organizationId]
  );
  const res = await query(
    `SELECT * FROM monitoring_checks
     WHERE target_id = $1 AND organization_id = $2
     ORDER BY checked_at DESC
     LIMIT $3 OFFSET $4`,
    [targetId, organizationId, limit, offset]
  );
  return {
    items: res.rows,
    total: Number.parseInt(countRes.rows[0]?.count || '0', 10),
  };
}

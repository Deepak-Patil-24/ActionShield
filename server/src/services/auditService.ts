import { query, type DbClient } from '../database/pool.ts';
import { redactSecrets } from '../utils/redaction.ts';

export interface AuditLogInput {
  organizationId?: string | null;
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  correlationId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: AuditLogInput, db?: DbClient): Promise<void> {
  const sanitizedMetadata = redactSecrets(input.metadata || {});
  const sql = `
    INSERT INTO audit_logs (
      organization_id, actor_user_id, action, resource_type, resource_id,
      correlation_id, ip_address, user_agent, metadata
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
  `;
  const params = [
    input.organizationId || null,
    input.actorUserId || null,
    input.action,
    input.resourceType,
    input.resourceId || null,
    input.correlationId || null,
    input.ipAddress || null,
    input.userAgent || null,
    JSON.stringify(sanitizedMetadata),
  ];

  if (db) {
    await db.query(sql, params);
  } else {
    await query(sql, params);
  }
}

export async function listAuditLogs(
  organizationId: string,
  options: { limit: number; offset: number; action?: string; resourceType?: string }
) {
  const conditions: string[] = ['al.organization_id = $1'];
  const params: unknown[] = [organizationId];

  if (options.action) {
    params.push(options.action);
    conditions.push(`al.action = $${params.length}`);
  }
  if (options.resourceType) {
    params.push(options.resourceType);
    conditions.push(`al.resource_type = $${params.length}`);
  }

  const whereClause = conditions.join(' AND ');

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM audit_logs al WHERE ${whereClause}`,
    params
  );

  params.push(options.limit, options.offset);
  const rowsRes = await query(
    `SELECT al.id, al.organization_id, al.actor_user_id, u.email AS actor_email, u.full_name AS actor_name,
            al.action, al.resource_type, al.resource_id, al.correlation_id, al.ip_address,
            al.metadata, al.created_at
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.actor_user_id
     WHERE ${whereClause}
     ORDER BY al.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    items: rowsRes.rows,
    total: Number.parseInt(countRes.rows[0]?.count || '0', 10),
  };
}

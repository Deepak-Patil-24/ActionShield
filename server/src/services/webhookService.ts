import { query } from '../database/pool.ts';
import {
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  hmacSha256Hex,
  timingSafeEqualHex,
} from '../utils/crypto.ts';
import { badRequest, conflict, notFound, unauthorized } from '../utils/errors.ts';
import { sanitizeExternalText } from '../utils/redaction.ts';
import { recordAuditLog } from './auditService.ts';
import { createIncident } from './incidentService.ts';
import { webhookIngestPayloadSchema } from '../validators/integration.ts';

const MAX_WEBHOOK_AGE_MS = 5 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;

export async function createWebhookEndpoint(input: {
  organizationId: string;
  userId: string;
  name: string;
  providerType: string;
  targetId?: string | null;
  correlationId?: string;
}) {
  if (input.targetId) {
    const targetCheck = await query(
      'SELECT id FROM monitored_targets WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL',
      [input.targetId, input.organizationId]
    );
    if (targetCheck.rows.length === 0) throw notFound('Target not found');
  }

  const rawSecret = `whsec_${generateOpaqueToken(32)}`;
  const encrypted = encryptSecret(rawSecret);
  const prefix = rawSecret.slice(0, 12);

  const res = await query(
    `INSERT INTO webhook_endpoints (
      organization_id, name, provider_type, secret_encrypted, secret_prefix, target_id, created_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING id, organization_id, name, provider_type, secret_prefix, enabled, target_id, created_at`,
    [
      input.organizationId,
      input.name,
      input.providerType,
      encrypted,
      prefix,
      input.targetId || null,
      input.userId,
    ]
  );

  await recordAuditLog({
    organizationId: input.organizationId,
    actorUserId: input.userId,
    action: 'webhook_endpoint.created',
    resourceType: 'webhook_endpoint',
    resourceId: res.rows[0].id,
    correlationId: input.correlationId,
  });

  return {
    endpoint: res.rows[0],
    signingSecretOnce: rawSecret,
  };
}

export async function listWebhookEndpoints(organizationId: string) {
  const res = await query(
    `SELECT id, organization_id, name, provider_type, secret_prefix, enabled, target_id, created_at, updated_at
     FROM webhook_endpoints WHERE organization_id = $1 ORDER BY created_at DESC`,
    [organizationId]
  );
  return res.rows;
}

export function verifyWebhookSignatureAndTimestamp(params: {
  secret: string;
  rawBody: Buffer | string;
  signatureHeader: string | undefined;
  timestampHeader: string | undefined;
  nowMs?: number;
}): { valid: boolean; reason?: string } {
  if (!params.timestampHeader) {
    return { valid: false, reason: 'Missing X-Reliant-Timestamp header' };
  }
  const tsNum = Number(params.timestampHeader);
  const tsMs = Number.isFinite(tsNum)
    ? tsNum < 1e12
      ? tsNum * 1000
      : tsNum
    : Date.parse(params.timestampHeader);

  if (!Number.isFinite(tsMs)) {
    return { valid: false, reason: 'Invalid X-Reliant-Timestamp format' };
  }

  const now = params.nowMs ?? Date.now();
  if (now - tsMs > MAX_WEBHOOK_AGE_MS) {
    return { valid: false, reason: 'Webhook timestamp expired (replay protection)' };
  }
  if (tsMs - now > MAX_FUTURE_SKEW_MS) {
    return { valid: false, reason: 'Webhook timestamp is too far in the future' };
  }

  if (!params.signatureHeader) {
    return { valid: false, reason: 'Missing X-Reliant-Signature header' };
  }

  const normalizedSig = params.signatureHeader.startsWith('sha256=')
    ? params.signatureHeader.slice(7)
    : params.signatureHeader;
  const signedPayload = `${params.timestampHeader}.${typeof params.rawBody === 'string' ? params.rawBody : params.rawBody.toString('utf8')}`;
  const expectedSig = hmacSha256Hex(params.secret, signedPayload);

  if (!timingSafeEqualHex(normalizedSig, expectedSig)) {
    return { valid: false, reason: 'Invalid webhook HMAC signature' };
  }

  return { valid: true };
}

export async function ingestWebhookIncident(input: {
  endpointId: string;
  rawBody: Buffer;
  parsedBody: unknown;
  signatureHeader?: string;
  timestampHeader?: string;
  deliveryIdHeader?: string;
  correlationId?: string;
}) {
  const epRes = await query<{
    id: string;
    organization_id: string;
    secret_encrypted: string;
    enabled: boolean;
    target_id: string | null;
    name: string;
  }>(
    'SELECT id, organization_id, secret_encrypted, enabled, target_id, name FROM webhook_endpoints WHERE id = $1',
    [input.endpointId]
  );

  const endpoint = epRes.rows[0];
  if (!endpoint || !endpoint.enabled) {
    throw notFound('Webhook endpoint not found or disabled');
  }

  const secret = decryptSecret(endpoint.secret_encrypted);
  const idempotencyKey =
    input.deliveryIdHeader?.trim() ||
    `${input.timestampHeader || 'no-ts'}-${hmacSha256Hex(secret, input.rawBody).slice(0, 24)}`;

  const sigCheck = verifyWebhookSignatureAndTimestamp({
    secret,
    rawBody: input.rawBody,
    signatureHeader: input.signatureHeader,
    timestampHeader: input.timestampHeader,
  });

  if (!sigCheck.valid) {
    await query(
      `INSERT INTO webhook_deliveries (
        organization_id, webhook_endpoint_id, idempotency_key, signature_valid, replay_rejected, status_code, error_message
      ) VALUES ($1, $2, $3, FALSE, $4, 401, $5)
      ON CONFLICT (webhook_endpoint_id, idempotency_key) DO NOTHING`,
      [
        endpoint.organization_id,
        endpoint.id,
        `rejected-${Date.now()}-${idempotencyKey}`,
        Boolean(sigCheck.reason?.includes('replay')),
        sigCheck.reason || 'Signature verification failed',
      ]
    ).catch(() => {});
    throw unauthorized(sigCheck.reason || 'Webhook verification failed', 'INVALID_WEBHOOK_SIGNATURE');
  }

  // Check idempotency replay
  const existingDelivery = await query<{ id: string; incident_id: string | null }>(
    'SELECT id, incident_id FROM webhook_deliveries WHERE webhook_endpoint_id = $1 AND idempotency_key = $2',
    [endpoint.id, idempotencyKey]
  );
  if (existingDelivery.rows.length > 0) {
    throw conflict('Duplicate webhook delivery ignored (idempotent)', 'DUPLICATE_DELIVERY', {
      incidentId: existingDelivery.rows[0].incident_id,
    });
  }

  const payload = webhookIngestPayloadSchema.parse(input.parsedBody);
  const sanitizedTitle = sanitizeExternalText(payload.title, 240);
  const sanitizedDescription = sanitizeExternalText(payload.description, 8000);

  const created = await createIncident({
    organizationId: endpoint.organization_id,
    targetId: endpoint.target_id,
    title: sanitizedTitle,
    description: sanitizedDescription,
    severity: payload.severity,
    source: 'webhook',
    actorType: 'webhook',
    dedupFingerprint: payload.dedupKey ? `webhook:${endpoint.id}:${payload.dedupKey}` : null,
    evidence: [
      {
        evidenceType: 'webhook_payload',
        title: `Webhook ingestion (${endpoint.name})`,
        content: sanitizeExternalText(JSON.stringify(payload), 12000),
        metadata: { endpointId: endpoint.id, idempotencyKey },
        source: `webhook:${endpoint.name}`,
      },
    ],
    correlationId: input.correlationId,
  });

  await query(
    `INSERT INTO webhook_deliveries (
      organization_id, webhook_endpoint_id, idempotency_key, signature_valid, status_code, payload_sanitized, incident_id
    ) VALUES ($1, $2, $3, TRUE, 201, $4::jsonb, $5)`,
    [
      endpoint.organization_id,
      endpoint.id,
      idempotencyKey,
      JSON.stringify({ title: sanitizedTitle, severity: payload.severity }),
      created.incident.id,
    ]
  );

  return {
    accepted: true,
    deduplicated: created.deduplicated,
    incidentId: created.incident.id,
    idempotencyKey,
  };
}

export async function listWebhookDeliveries(organizationId: string, limit = 50, offset = 0) {
  const countRes = await query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM webhook_deliveries WHERE organization_id = $1',
    [organizationId]
  );
  const rowsRes = await query(
    `SELECT wd.*, we.name AS endpoint_name
     FROM webhook_deliveries wd
     JOIN webhook_endpoints we ON we.id = wd.webhook_endpoint_id
     WHERE wd.organization_id = $1
     ORDER BY wd.received_at DESC
     LIMIT $2 OFFSET $3`,
    [organizationId, limit, offset]
  );
  return {
    items: rowsRes.rows,
    total: Number.parseInt(countRes.rows[0]?.count || '0', 10),
  };
}

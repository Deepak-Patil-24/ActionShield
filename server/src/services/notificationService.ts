import { query } from '../database/pool.ts';
import { logger } from '../config/logger.ts';
import { isEmailConfigured, sendEmail } from '../integrations/email.ts';
import { safeFetch } from '../services/ssrfService.ts';
import { decryptSecret } from '../utils/crypto.ts';
import { badRequest, notFound } from '../utils/errors.ts';
import { emitOrgEvent } from './realtimeService.ts';

export type NotificationEventType =
  | 'incident.critical_created'
  | 'incident.high_created'
  | 'incident.assigned'
  | 'incident.status_changed'
  | 'remediation.approval_requested'
  | 'remediation.completed'
  | 'service.recovered'
  | 'monitoring.failure';

export async function dispatchNotification(input: {
  organizationId: string;
  incidentId?: string | null;
  targetUserId?: string | null;
  eventType: NotificationEventType;
  title: string;
  body: string;
}) {
  try {
    // 1. Always create in-app notification for targeted user or active org members (respecting preferences)
    const membersRes = input.targetUserId
      ? await query<{ user_id: string; email: string }>(
          `SELECT u.id AS user_id, u.email
           FROM organization_members om
           JOIN users u ON u.id = om.user_id
           WHERE om.organization_id = $1 AND u.id = $2 AND u.is_active = TRUE`,
          [input.organizationId, input.targetUserId]
        )
      : await query<{ user_id: string; email: string }>(
          `SELECT u.id AS user_id, u.email
           FROM organization_members om
           JOIN users u ON u.id = om.user_id
           WHERE om.organization_id = $1 AND u.is_active = TRUE`,
          [input.organizationId]
        );

    for (const member of membersRes.rows) {
      const prefRes = await query<{ channel: string; enabled: boolean }>(
        `SELECT channel, enabled FROM notification_preferences
         WHERE organization_id = $1 AND user_id = $2 AND event_type = $3`,
        [input.organizationId, member.user_id, input.eventType]
      );
      const prefMap = new Map(prefRes.rows.map((p) => [p.channel, p.enabled]));

      // In-app defaults to enabled unless explicitly disabled
      if (prefMap.get('in_app') !== false) {
        await query(
          `INSERT INTO notifications (
            organization_id, user_id, incident_id, channel, event_type, title, body, delivery_status, provider_response
          ) VALUES ($1, $2, $3, 'in_app', $4, $5, $6, 'delivered', '{"transport":"in_app"}'::jsonb)`,
          [input.organizationId, member.user_id, input.incidentId || null, input.eventType, input.title, input.body]
        );
      }

      // Email only sent when user enabled email preference AND SMTP is configured
      if (prefMap.get('email') === true) {
        if (!isEmailConfigured()) {
          await query(
            `INSERT INTO notifications (
              organization_id, user_id, incident_id, channel, event_type, title, body, delivery_status, error_message
            ) VALUES ($1, $2, $3, 'email', $4, $5, $6, 'unconfigured', $7)`,
            [
              input.organizationId,
              member.user_id,
              input.incidentId || null,
              input.eventType,
              input.title,
              input.body,
              'SMTP email delivery is not configured on this server',
            ]
          );
        } else {
          const emailRes = await sendEmail({
            to: member.email,
            subject: `[Reliant AI] ${input.title}`,
            text: input.body,
          });
          await query(
            `INSERT INTO notifications (
              organization_id, user_id, incident_id, channel, event_type, title, body, delivery_status, provider_response, error_message
            ) VALUES ($1, $2, $3, 'email', $4, $5, $6, $7, $8::jsonb, $9)`,
            [
              input.organizationId,
              member.user_id,
              input.incidentId || null,
              input.eventType,
              input.title,
              input.body,
              emailRes.delivered ? 'delivered' : 'failed',
              JSON.stringify({ messageId: emailRes.messageId || null }),
              emailRes.error || null,
            ]
          );
        }
      }
    }

    // 2. Outbound webhook notifications for configured integrations
    const webhookIntegrations = await query<{
      id: string;
      config_public: { url?: string };
      credentials_encrypted: string | null;
    }>(
      `SELECT id, config_public, credentials_encrypted
       FROM integrations
       WHERE organization_id = $1 AND provider = 'webhook_outbound' AND status IN ('configured', 'connected')`,
      [input.organizationId]
    );

    for (const wh of webhookIntegrations.rows) {
      const targetUrl = wh.config_public?.url;
      if (!targetUrl) continue;
      try {
        const payloadStr = JSON.stringify({
          eventType: input.eventType,
          title: input.title,
          body: input.body,
          incidentId: input.incidentId || null,
          timestamp: new Date().toISOString(),
        });
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Reliant-Event': input.eventType,
        };
        if (wh.credentials_encrypted) {
          try {
            const creds = JSON.parse(decryptSecret(wh.credentials_encrypted)) as { secret?: string };
            if (creds.secret) {
              const { hmacSha256Hex } = await import('../utils/crypto.ts');
              headers['X-Reliant-Signature'] = `sha256=${hmacSha256Hex(creds.secret, payloadStr)}`;
            }
          } catch {
            // Proceed unsigned if secret decryption fails
          }
        }
        const resp = await safeFetch(targetUrl, {
          method: 'POST',
          headers,
          body: payloadStr,
          timeoutMs: 5000,
          maxRedirects: 0,
          maxBodyBytes: 4096,
        });
        const delivered = resp.statusCode >= 200 && resp.statusCode < 300;
        await query(
          `INSERT INTO notifications (
            organization_id, incident_id, channel, event_type, title, body, delivery_status, provider_response, error_message
          ) VALUES ($1, $2, 'webhook', $3, $4, $5, $6, $7::jsonb, $8)`,
          [
            input.organizationId,
            input.incidentId || null,
            input.eventType,
            input.title,
            input.body,
            delivered ? 'delivered' : 'failed',
            JSON.stringify({ statusCode: resp.statusCode, integrationId: wh.id }),
            delivered ? null : `Webhook returned HTTP ${resp.statusCode}`,
          ]
        );
      } catch (err) {
        await query(
          `INSERT INTO notifications (
            organization_id, incident_id, channel, event_type, title, body, delivery_status, error_message
          ) VALUES ($1, $2, 'webhook', $3, $4, $5, 'failed', $6)`,
          [
            input.organizationId,
            input.incidentId || null,
            input.eventType,
            input.title,
            input.body,
            err instanceof Error ? err.message : 'Outbound webhook delivery failed',
          ]
        );
      }
    }

    emitOrgEvent(input.organizationId, 'notification.created', {
      eventType: input.eventType,
      incidentId: input.incidentId || null,
      title: input.title,
    });
  } catch (err) {
    logger.warn('Notification dispatch error', {
      organizationId: input.organizationId,
      eventType: input.eventType,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function listNotifications(
  organizationId: string,
  userId: string,
  options: { limit: number; offset: number; unreadOnly?: boolean }
) {
  const conditions = ['organization_id = $1', '(user_id = $2 OR user_id IS NULL)'];
  const params: unknown[] = [organizationId, userId];

  if (options.unreadOnly) {
    conditions.push('read_at IS NULL');
  }

  const where = conditions.join(' AND ');
  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM notifications WHERE ${where}`,
    params
  );

  params.push(options.limit, options.offset);
  const rowsRes = await query(
    `SELECT * FROM notifications WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    items: rowsRes.rows,
    total: Number.parseInt(countRes.rows[0]?.count || '0', 10),
  };
}

export async function markNotificationRead(organizationId: string, userId: string, notificationId: string) {
  const res = await query(
    `UPDATE notifications SET read_at = NOW()
     WHERE id = $1 AND organization_id = $2 AND user_id = $3
     RETURNING *`,
    [notificationId, organizationId, userId]
  );
  return res.rows[0] || null;
}

export async function upsertNotificationPreference(input: {
  organizationId: string;
  userId: string;
  channel: 'in_app' | 'email' | 'webhook';
  eventType: string;
  enabled: boolean;
}) {
  const res = await query(
    `INSERT INTO notification_preferences (organization_id, user_id, channel, event_type, enabled)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (organization_id, user_id, channel, event_type)
     DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = NOW()
     RETURNING *`,
    [input.organizationId, input.userId, input.channel, input.eventType, input.enabled]
  );
  return res.rows[0];
}

export async function listNotificationPreferences(organizationId: string, userId: string) {
  const res = await query(
    `SELECT * FROM notification_preferences WHERE organization_id = $1 AND user_id = $2 ORDER BY event_type, channel`,
    [organizationId, userId]
  );
  return res.rows;
}

const MAX_NOTIFICATION_RETRIES = 5;

export async function retryFailedNotification(organizationId: string, notificationId: string) {
  const res = await query<{
    id: string;
    user_id: string | null;
    channel: 'in_app' | 'email' | 'webhook';
    event_type: string;
    title: string;
    body: string;
    delivery_status: string;
    retry_count: number;
    provider_response: { integrationId?: string } | null;
  }>(
    `SELECT id, user_id, channel, event_type, title, body, delivery_status, retry_count, provider_response
     FROM notifications
     WHERE id = $1 AND organization_id = $2`,
    [notificationId, organizationId]
  );
  const notif = res.rows[0];
  if (!notif) throw notFound('Notification not found');
  if (notif.channel === 'in_app') {
    throw badRequest('In-app notifications do not require external delivery retry');
  }
  if (notif.delivery_status === 'delivered') {
    throw badRequest('Notification was already delivered');
  }
  if (notif.retry_count >= MAX_NOTIFICATION_RETRIES) {
    throw badRequest(`Maximum retry limit (${MAX_NOTIFICATION_RETRIES}) reached for this notification`, 'MAX_RETRIES_EXCEEDED');
  }

  const nextAttempt = notif.retry_count + 1;
  const backoffSeconds = Math.min(900, Math.pow(2, nextAttempt) * 10);

  if (notif.channel === 'email') {
    if (!isEmailConfigured()) {
      await query(
        `UPDATE notifications SET delivery_status = 'unconfigured', retry_count = $1, error_message = $2 WHERE id = $3`,
        [nextAttempt, 'SMTP email delivery is not configured on this server', notif.id]
      );
      return { retried: true, delivered: false, status: 'unconfigured', error: 'SMTP is not configured' };
    }
    const userRes = notif.user_id
      ? await query<{ email: string }>('SELECT email FROM users WHERE id = $1', [notif.user_id])
      : { rows: [] };
    const recipient = userRes.rows[0]?.email;
    if (!recipient) {
      throw badRequest('Notification recipient email is unavailable');
    }
    const emailRes = await sendEmail({
      to: recipient,
      subject: `[Reliant AI] ${notif.title}`,
      text: notif.body,
    });
    await query(
      `UPDATE notifications
       SET delivery_status = $1, retry_count = $2, next_retry_at = CASE WHEN $1 = 'failed' THEN NOW() + ($3 || ' seconds')::interval ELSE NULL END,
           provider_response = $4::jsonb, error_message = $5
       WHERE id = $6`,
      [
        emailRes.delivered ? 'delivered' : 'failed',
        nextAttempt,
        String(backoffSeconds),
        JSON.stringify({ messageId: emailRes.messageId || null }),
        emailRes.error || null,
        notif.id,
      ]
    );
    return { retried: true, delivered: emailRes.delivered, status: emailRes.delivered ? 'delivered' : 'failed', error: emailRes.error || null };
  }

  // Webhook retry
  const whRes = await query<{ id: string; config_public: { url?: string }; credentials_encrypted: string | null }>(
    `SELECT id, config_public, credentials_encrypted
     FROM integrations
     WHERE organization_id = $1 AND provider = 'webhook_outbound' AND status IN ('configured', 'connected')
     LIMIT 1`,
    [organizationId]
  );
  const wh = whRes.rows[0];
  const targetUrl = wh?.config_public?.url;
  if (!targetUrl) {
    throw badRequest('No configured outbound webhook integration found to retry delivery');
  }

  try {
    const payloadStr = JSON.stringify({
      eventType: notif.event_type,
      title: notif.title,
      body: notif.body,
      retryAttempt: nextAttempt,
      timestamp: new Date().toISOString(),
    });
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Reliant-Event': notif.event_type,
    };
    if (wh.credentials_encrypted) {
      const creds = JSON.parse(decryptSecret(wh.credentials_encrypted)) as { secret?: string };
      if (creds.secret) {
        const { hmacSha256Hex } = await import('../utils/crypto.ts');
        headers['X-Reliant-Signature'] = `sha256=${hmacSha256Hex(creds.secret, payloadStr)}`;
      }
    }
    const resp = await safeFetch(targetUrl, {
      method: 'POST',
      headers,
      body: payloadStr,
      timeoutMs: 5000,
      maxRedirects: 0,
      maxBodyBytes: 4096,
    });
    const delivered = resp.statusCode >= 200 && resp.statusCode < 300;
    await query(
      `UPDATE notifications
       SET delivery_status = $1, retry_count = $2,
           next_retry_at = CASE WHEN $1 = 'failed' THEN NOW() + ($3 || ' seconds')::interval ELSE NULL END,
           provider_response = $4::jsonb, error_message = $5
       WHERE id = $6`,
      [
        delivered ? 'delivered' : 'failed',
        nextAttempt,
        String(backoffSeconds),
        JSON.stringify({ statusCode: resp.statusCode, integrationId: wh.id }),
        delivered ? null : `Webhook returned HTTP ${resp.statusCode}`,
        notif.id,
      ]
    );
    return {
      retried: true,
      delivered,
      status: delivered ? 'delivered' : 'failed',
      error: delivered ? null : `Webhook returned HTTP ${resp.statusCode}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Outbound webhook retry failed';
    await query(
      `UPDATE notifications SET delivery_status = 'failed', retry_count = $1, next_retry_at = NOW() + ($2 || ' seconds')::interval, error_message = $3 WHERE id = $4`,
      [nextAttempt, String(backoffSeconds), msg, notif.id]
    );
    return { retried: true, delivered: false, status: 'failed', error: msg };
  }
}

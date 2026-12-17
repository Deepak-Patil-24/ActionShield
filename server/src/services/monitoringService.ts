import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { sanitizeExternalText } from '../utils/redaction.ts';
import { createIncident, transitionIncidentStatus } from './incidentService.ts';
import { dispatchNotification } from './notificationService.ts';
import { emitOrgEvent } from './realtimeService.ts';
import { safeFetch } from './ssrfService.ts';
import { getTargetById } from './targetService.ts';

export type TargetHealthState = 'healthy' | 'degraded' | 'down' | 'recovering' | 'unknown';

export interface TargetCheckEvaluation {
  checkStatus: 'success' | 'degraded' | 'failure';
  httpStatusCode: number | null;
  responseTimeMs: number | null;
  checkDurationMs: number;
  errorCategory: string | null;
  errorDetails: string | null;
  tlsValid: boolean | null;
  tlsExpiresAt: Date | null;
  resolvedIp: string | null;
}

export function computeNextTargetState(params: {
  previousState: TargetHealthState;
  checkStatus: 'success' | 'degraded' | 'failure';
  previousFailures: number;
  previousSuccesses: number;
  failureThreshold: number;
  recoveryThreshold: number;
}): {
  nextState: TargetHealthState;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  shouldOpenIncident: boolean;
  shouldRecordRecovery: boolean;
} {
  if (params.checkStatus === 'failure') {
    const failures = params.previousFailures + 1;
    const nextState: TargetHealthState =
      failures >= params.failureThreshold ? 'down' : 'degraded';
    return {
      nextState,
      consecutiveFailures: failures,
      consecutiveSuccesses: 0,
      shouldOpenIncident:
        failures >= params.failureThreshold && params.previousState !== 'down',
      shouldRecordRecovery: false,
    };
  }

  if (params.checkStatus === 'degraded') {
    return {
      nextState: params.previousState === 'down' ? 'recovering' : 'degraded',
      consecutiveFailures: params.previousFailures,
      consecutiveSuccesses: 0,
      shouldOpenIncident: false,
      shouldRecordRecovery: false,
    };
  }

  // Success check
  const successes = params.previousSuccesses + 1;
  if (params.previousState === 'down' || params.previousState === 'recovering') {
    if (successes >= params.recoveryThreshold) {
      return {
        nextState: 'healthy',
        consecutiveFailures: 0,
        consecutiveSuccesses: successes,
        shouldOpenIncident: false,
        shouldRecordRecovery: true,
      };
    }
    return {
      nextState: 'recovering',
      consecutiveFailures: 0,
      consecutiveSuccesses: successes,
      shouldOpenIncident: false,
      shouldRecordRecovery: false,
    };
  }

  return {
    nextState: 'healthy',
    consecutiveFailures: 0,
    consecutiveSuccesses: successes,
    shouldOpenIncident: false,
    shouldRecordRecovery: false,
  };
}

function classifyFetchError(err: unknown): { category: string; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (lower.includes('timed out') || lower.includes('timeout')) {
    return { category: 'connection_timeout', message: sanitizeExternalText(msg, 1000) };
  }
  if (lower.includes('dns') || lower.includes('enotfound') || lower.includes('eai_again')) {
    return { category: 'dns_resolution_failure', message: sanitizeExternalText(msg, 1000) };
  }
  if (
    lower.includes('cert') ||
    lower.includes('tls') ||
    lower.includes('ssl') ||
    lower.includes('unable to verify')
  ) {
    return { category: 'tls_error', message: sanitizeExternalText(msg, 1000) };
  }
  if (lower.includes('ssrf') || lower.includes('blocked')) {
    return { category: 'ssrf_policy_blocked', message: sanitizeExternalText(msg, 1000) };
  }
  return { category: 'network_error', message: sanitizeExternalText(msg, 1000) };
}

export async function probeTargetOnce(target: {
  url: string;
  timeout_ms: number;
  expected_status_code: number;
  expected_body_substring: string | null;
}): Promise<TargetCheckEvaluation> {
  const started = Date.now();
  try {
    const resp = await safeFetch(target.url, {
      timeoutMs: target.timeout_ms,
      maxRedirects: 5,
      maxBodyBytes: 131072,
    });

    const duration = Date.now() - started;
    let status: 'success' | 'degraded' | 'failure' = 'success';
    let errorCategory: string | null = null;
    let errorDetails: string | null = null;

    if (resp.statusCode !== target.expected_status_code) {
      status = 'failure';
      errorCategory = 'unexpected_status_code';
      errorDetails = `Expected HTTP ${target.expected_status_code}, received HTTP ${resp.statusCode}`;
    } else if (
      target.expected_body_substring &&
      !resp.body.includes(target.expected_body_substring)
    ) {
      status = 'failure';
      errorCategory = 'unexpected_response_content';
      errorDetails = 'Response body did not contain expected substring';
    } else if (resp.tlsValid === false) {
      status = 'failure';
      errorCategory = 'tls_invalid_certificate';
      errorDetails = 'TLS certificate verification failed';
    } else if (
      resp.tlsExpiresAt &&
      resp.tlsExpiresAt.getTime() - Date.now() < 7 * 24 * 60 * 60 * 1000
    ) {
      status = 'degraded';
      errorCategory = 'tls_expiring_soon';
      errorDetails = `TLS certificate expires on ${resp.tlsExpiresAt.toISOString()}`;
    }

    return {
      checkStatus: status,
      httpStatusCode: resp.statusCode,
      responseTimeMs: resp.responseTimeMs,
      checkDurationMs: duration,
      errorCategory,
      errorDetails,
      tlsValid: resp.tlsValid,
      tlsExpiresAt: resp.tlsExpiresAt,
      resolvedIp: resp.resolvedIp,
    };
  } catch (err) {
    const classified = classifyFetchError(err);
    return {
      checkStatus: 'failure',
      httpStatusCode: null,
      responseTimeMs: null,
      checkDurationMs: Date.now() - started,
      errorCategory: classified.category,
      errorDetails: classified.message,
      tlsValid: classified.category === 'tls_error' ? false : null,
      tlsExpiresAt: null,
      resolvedIp: null,
    };
  }
}

export async function runTargetCheckAndPersist(
  organizationId: string,
  targetId: string,
  options: { triggerIncidentLifecycle?: boolean } = { triggerIncidentLifecycle: true }
) {
  const target = await getTargetById(organizationId, targetId);
  const evaluation = await probeTargetOnce({
    url: target.url,
    timeout_ms: target.timeout_ms,
    expected_status_code: target.expected_status_code,
    expected_body_substring: target.expected_body_substring,
  });

  const transition = computeNextTargetState({
    previousState: target.health_state,
    checkStatus: evaluation.checkStatus,
    previousFailures: target.consecutive_failures,
    previousSuccesses: target.consecutive_successes,
    failureThreshold: target.consecutive_failure_threshold,
    recoveryThreshold: target.recovery_success_threshold,
  });

  const persisted = await withTransaction(async (client) => {
    const checkRes = await client.query(
      `INSERT INTO monitoring_checks (
        target_id, organization_id, status, http_status_code, response_time_ms,
        check_duration_ms, error_category, error_details, tls_valid, tls_expires_at, resolved_ip
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      RETURNING *`,
      [
        target.id,
        organizationId,
        evaluation.checkStatus,
        evaluation.httpStatusCode,
        evaluation.responseTimeMs,
        evaluation.checkDurationMs,
        evaluation.errorCategory,
        evaluation.errorDetails,
        evaluation.tlsValid,
        evaluation.tlsExpiresAt,
        evaluation.resolvedIp,
      ]
    );

    const updatedTargetRes = await client.query(
      `UPDATE monitored_targets SET
        health_state = $1,
        last_checked_at = NOW(),
        last_success_at = CASE WHEN $2 = 'success' THEN NOW() ELSE last_success_at END,
        last_response_time_ms = COALESCE($3, last_response_time_ms),
        consecutive_failures = $4,
        consecutive_successes = $5,
        tls_valid = COALESCE($6, tls_valid),
        tls_expires_at = COALESCE($7, tls_expires_at),
        updated_at = NOW()
      WHERE id = $8 AND organization_id = $9
      RETURNING *`,
      [
        transition.nextState,
        evaluation.checkStatus,
        evaluation.responseTimeMs,
        transition.consecutiveFailures,
        transition.consecutiveSuccesses,
        evaluation.tlsValid,
        evaluation.tlsExpiresAt,
        target.id,
        organizationId,
      ]
    );

    return {
      check: checkRes.rows[0],
      target: updatedTargetRes.rows[0],
    };
  });

  if (options.triggerIncidentLifecycle !== false) {
    const dedupFingerprint = `target:${target.id}:availability`;

    if (transition.shouldOpenIncident) {
      await createIncident({
        organizationId,
        targetId: target.id,
        title: `${target.name} is down (${evaluation.errorCategory || 'check_failed'})`,
        description:
          evaluation.errorDetails ||
          `Target ${target.url} failed ${transition.consecutiveFailures} consecutive monitoring checks.`,
        severity: target.environment === 'production' ? 'critical' : 'high',
        source: 'monitoring',
        actorType: 'worker',
        dedupFingerprint,
        evidence: [
          {
            evidenceType: 'monitoring_check',
            title: `Failing check (${evaluation.errorCategory || 'failure'})`,
            content: JSON.stringify({
              url: target.url,
              httpStatusCode: evaluation.httpStatusCode,
              responseTimeMs: evaluation.responseTimeMs,
              errorCategory: evaluation.errorCategory,
              errorDetails: evaluation.errorDetails,
              consecutiveFailures: transition.consecutiveFailures,
            }),
            source: 'monitoring_worker',
          },
        ],
      });
    } else if (transition.shouldRecordRecovery) {
      // Find any active monitoring incident for this target and move it to monitoring_recovery or resolved
      const activeIncRes = await query<{ id: string; status: string }>(
        `SELECT id, status FROM incidents
         WHERE organization_id = $1 AND target_id = $2 AND dedup_fingerprint = $3
           AND status NOT IN ('resolved', 'closed')
         ORDER BY first_detected_at DESC LIMIT 1`,
        [organizationId, target.id, dedupFingerprint]
      );
      const activeIncident = activeIncRes.rows[0];
      if (activeIncident) {
        await query(
          `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_type, summary, payload)
           VALUES ($1, $2, 'monitoring.recovery_observed', 'worker', $3, $4::jsonb)`,
          [
            activeIncident.id,
            organizationId,
            `Target ${target.name} passed ${transition.consecutiveSuccesses} consecutive checks and returned to healthy state.`,
            JSON.stringify({ checkId: persisted.check.id, responseTimeMs: evaluation.responseTimeMs }),
          ]
        );
        if (activeIncident.status !== 'monitoring_recovery') {
          await transitionIncidentStatus({
            organizationId,
            incidentId: activeIncident.id,
            toStatus: 'monitoring_recovery',
            actorType: 'worker',
            comment: 'Automated monitoring observed service recovery.',
          });
        }
        await dispatchNotification({
          organizationId,
          incidentId: activeIncident.id,
          eventType: 'service.recovered',
          title: `Service recovered: ${target.name}`,
          body: `${target.name} (${target.url}) passed ${transition.consecutiveSuccesses} consecutive checks.`,
        });
      }
    }
  }

  emitOrgEvent(organizationId, 'target.checked', {
    targetId: target.id,
    status: persisted.check.status,
    healthState: persisted.target.health_state,
    responseTimeMs: persisted.check.response_time_ms,
  });

  return {
    check: persisted.check,
    target: persisted.target,
    transition,
  };
}

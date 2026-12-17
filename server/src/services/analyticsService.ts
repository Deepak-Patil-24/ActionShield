import { query } from '../database/pool.ts';

export async function getOrganizationAnalytics(organizationId: string, days = 30) {
  const clampedDays = Math.min(365, Math.max(1, days));

  const [
    totalsRes,
    bySeverityRes,
    byStatusRes,
    trendsRes,
    mttrRes,
    availabilityRes,
    responseTimeTrendRes,
    rootCausesRes,
    remediationRateRes,
    hindsightStatsRes,
  ] = await Promise.all([
    query<{ total: string; open_count: string; resolved_count: string }>(
      `SELECT
        COUNT(*)::text AS total,
        COUNT(*) FILTER (WHERE status NOT IN ('resolved', 'closed'))::text AS open_count,
        COUNT(*) FILTER (WHERE status IN ('resolved', 'closed'))::text AS resolved_count
       FROM incidents WHERE organization_id = $1`,
      [organizationId]
    ),
    query<{ severity: string; count: string }>(
      `SELECT severity, COUNT(*)::text AS count
       FROM incidents WHERE organization_id = $1
       GROUP BY severity`,
      [organizationId]
    ),
    query<{ status: string; count: string }>(
      `SELECT status, COUNT(*)::text AS count
       FROM incidents WHERE organization_id = $1
       GROUP BY status`,
      [organizationId]
    ),
    query<{ day: string; count: string }>(
      `SELECT TO_CHAR(DATE_TRUNC('day', first_detected_at), 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
       FROM incidents
       WHERE organization_id = $1 AND first_detected_at >= NOW() - ($2 || ' days')::interval
       GROUP BY 1 ORDER BY 1 ASC`,
      [organizationId, String(clampedDays)]
    ),
    query<{ avg_ack_seconds: number | null; avg_resolve_seconds: number | null }>(
      `SELECT
        AVG(EXTRACT(EPOCH FROM (acknowledged_at - first_detected_at))) FILTER (WHERE acknowledged_at IS NOT NULL) AS avg_ack_seconds,
        AVG(EXTRACT(EPOCH FROM (resolved_at - first_detected_at))) FILTER (WHERE resolved_at IS NOT NULL) AS avg_resolve_seconds
       FROM incidents WHERE organization_id = $1`,
      [organizationId]
    ),
    query<{
      total_checks: string;
      success_checks: string;
      availability_pct: number | null;
      avg_response_ms: number | null;
    }>(
      `SELECT
        COUNT(*)::text AS total_checks,
        COUNT(*) FILTER (WHERE status = 'success')::text AS success_checks,
        CASE WHEN COUNT(*) > 0 THEN ROUND((COUNT(*) FILTER (WHERE status = 'success')::numeric / COUNT(*)::numeric) * 100, 2)::float ELSE NULL END AS availability_pct,
        ROUND(AVG(response_time_ms))::float AS avg_response_ms
       FROM monitoring_checks
       WHERE organization_id = $1 AND checked_at >= NOW() - ($2 || ' days')::interval`,
      [organizationId, String(clampedDays)]
    ),
    query<{ day: string; avg_response_ms: number | null; check_count: string }>(
      `SELECT
        TO_CHAR(DATE_TRUNC('day', checked_at), 'YYYY-MM-DD') AS day,
        ROUND(AVG(response_time_ms))::float AS avg_response_ms,
        COUNT(*)::text AS check_count
       FROM monitoring_checks
       WHERE organization_id = $1 AND checked_at >= NOW() - ($2 || ' days')::interval
       GROUP BY 1 ORDER BY 1 ASC`,
      [organizationId, String(clampedDays)]
    ),
    query<{ root_cause: string; occurrences: string }>(
      `SELECT root_cause_hypothesis AS root_cause, COUNT(*)::text AS occurrences
       FROM incidents
       WHERE organization_id = $1 AND root_cause_hypothesis IS NOT NULL AND root_cause_hypothesis <> ''
       GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 10`,
      [organizationId]
    ),
    query<{
      real_executions: string;
      verified_success_count: string;
      simulated_executions: string;
    }>(
      `SELECT
        COUNT(*) FILTER (WHERE is_simulated = FALSE)::text AS real_executions,
        COUNT(*) FILTER (WHERE is_simulated = FALSE AND status = 'succeeded' AND EXISTS (
          SELECT 1 FROM recovery_verifications rv WHERE rv.remediation_execution_id = re.id AND rv.verified = TRUE
        ))::text AS verified_success_count,
        COUNT(*) FILTER (WHERE is_simulated = TRUE)::text AS simulated_executions
       FROM remediation_executions re WHERE organization_id = $1`,
      [organizationId]
    ),
    query<{
      recall_operations: string;
      reflect_operations: string;
      retain_operations: string;
      memory_assisted_investigations: string;
      memories_reused: string;
    }>(
      `SELECT
        (SELECT COUNT(*)::text FROM hindsight_operations WHERE organization_id = $1 AND operation_type = 'recall' AND status = 'succeeded') AS recall_operations,
        (SELECT COUNT(*)::text FROM hindsight_operations WHERE organization_id = $1 AND operation_type = 'reflect' AND status = 'succeeded') AS reflect_operations,
        (SELECT COUNT(*)::text FROM hindsight_operations WHERE organization_id = $1 AND operation_type = 'retain' AND status = 'succeeded') AS retain_operations,
        (SELECT COUNT(*)::text FROM investigations WHERE organization_id = $1 AND hindsight_recall_used = TRUE AND status = 'completed') AS memory_assisted_investigations,
        (SELECT COUNT(*)::text FROM hindsight_memory_references WHERE organization_id = $1 AND relation_type = 'recalled') AS memories_reused`,
      [organizationId]
    ),
  ]);

  const realExecs = Number.parseInt(remediationRateRes.rows[0]?.real_executions || '0', 10);
  const verifiedSuccess = Number.parseInt(remediationRateRes.rows[0]?.verified_success_count || '0', 10);

  return {
    windowDays: clampedDays,
    incidents: {
      total: Number.parseInt(totalsRes.rows[0]?.total || '0', 10),
      open: Number.parseInt(totalsRes.rows[0]?.open_count || '0', 10),
      resolved: Number.parseInt(totalsRes.rows[0]?.resolved_count || '0', 10),
      bySeverity: bySeverityRes.rows.map((r) => ({ severity: r.severity, count: Number.parseInt(r.count, 10) })),
      byStatus: byStatusRes.rows.map((r) => ({ status: r.status, count: Number.parseInt(r.count, 10) })),
      trend: trendsRes.rows.map((r) => ({ day: r.day, count: Number.parseInt(r.count, 10) })),
    },
    timings: {
      meanTimeToAcknowledgeSeconds: mttrRes.rows[0]?.avg_ack_seconds ?? null,
      meanTimeToResolveSeconds: mttrRes.rows[0]?.avg_resolve_seconds ?? null,
      note: 'MTTD/MTTA/MTTR are computed strictly from persisted incident timestamps; null indicates no acknowledged/resolved incidents yet.',
    },
    monitoring: {
      totalChecks: Number.parseInt(availabilityRes.rows[0]?.total_checks || '0', 10),
      successfulChecks: Number.parseInt(availabilityRes.rows[0]?.success_checks || '0', 10),
      availabilityPercent: availabilityRes.rows[0]?.availability_pct ?? null,
      averageResponseTimeMs: availabilityRes.rows[0]?.avg_response_ms ?? null,
      responseTimeTrend: responseTimeTrendRes.rows.map((r) => ({
        day: r.day,
        averageResponseTimeMs: r.avg_response_ms,
        checks: Number.parseInt(r.check_count, 10),
      })),
    },
    repeatedRootCauses: rootCausesRes.rows.map((r) => ({
      rootCause: r.root_cause,
      occurrences: Number.parseInt(r.occurrences, 10),
    })),
    remediation: {
      realExecutions: realExecs,
      verifiedSuccesses: verifiedSuccess,
      verifiedSuccessRatePercent: realExecs > 0 ? Math.round((verifiedSuccess / realExecs) * 10000) / 100 : null,
      simulatedExecutions: Number.parseInt(remediationRateRes.rows[0]?.simulated_executions || '0', 10),
    },
    hindsight: {
      recallOperations: Number.parseInt(hindsightStatsRes.rows[0]?.recall_operations || '0', 10),
      reflectOperations: Number.parseInt(hindsightStatsRes.rows[0]?.reflect_operations || '0', 10),
      retainOperations: Number.parseInt(hindsightStatsRes.rows[0]?.retain_operations || '0', 10),
      memoryAssistedInvestigations: Number.parseInt(
        hindsightStatsRes.rows[0]?.memory_assisted_investigations || '0',
        10
      ),
      memoriesReused: Number.parseInt(hindsightStatsRes.rows[0]?.memories_reused || '0', 10),
    },
    formulas: {
      meanTimeToAcknowledgeSeconds: 'AVG(acknowledged_at - first_detected_at) for incidents with acknowledged_at IS NOT NULL',
      meanTimeToResolveSeconds: 'AVG(resolved_at - first_detected_at) for incidents with resolved_at IS NOT NULL',
      availabilityPercent: '(successful_checks / total_checks) * 100 over monitoring_checks in window',
      verifiedSuccessRatePercent: '(real_succeeded_executions_with_verified_recovery / real_executions) * 100',
    },
  };
}

export async function getDashboardSummary(organizationId: string, days = 7) {
  const clampedDays = Math.min(90, Math.max(1, days));

  const [
    targetHealthRes,
    incidentCountsRes,
    recentChecksRes,
    recentIncidentsRes,
    recentInvestigationsRes,
    recentHindsightRes,
    incidentTrendRes,
  ] = await Promise.all([
    query<{ health_state: string; count: string }>(
      `SELECT health_state, COUNT(*)::text AS count
       FROM monitored_targets
       WHERE organization_id = $1 AND deleted_at IS NULL
       GROUP BY health_state`,
      [organizationId]
    ),
    query<{
      total_incidents: string;
      active_incidents: string;
      critical_active: string;
      resolved_recent: string;
    }>(
      `SELECT
        COUNT(*)::text AS total_incidents,
        COUNT(*) FILTER (WHERE status NOT IN ('resolved', 'closed'))::text AS active_incidents,
        COUNT(*) FILTER (WHERE status NOT IN ('resolved', 'closed') AND severity = 'critical')::text AS critical_active,
        COUNT(*) FILTER (WHERE status IN ('resolved', 'closed') AND resolved_at >= NOW() - ($2 || ' days')::interval)::text AS resolved_recent
       FROM incidents
       WHERE organization_id = $1`,
      [organizationId, String(clampedDays)]
    ),
    query(
      `SELECT mc.id, mc.target_id, mt.name AS target_name, mt.url AS target_url,
              mc.checked_at, mc.status, mc.http_status_code, mc.response_time_ms, mc.error_category
       FROM monitoring_checks mc
       JOIN monitored_targets mt ON mt.id = mc.target_id
       WHERE mc.organization_id = $1
       ORDER BY mc.checked_at DESC
       LIMIT 12`,
      [organizationId]
    ),
    query(
      `SELECT i.id, i.title, i.severity, i.status, i.source, i.first_detected_at, i.resolved_at,
              mt.name AS target_name
       FROM incidents i
       LEFT JOIN monitored_targets mt ON mt.id = i.target_id
       WHERE i.organization_id = $1
       ORDER BY i.first_detected_at DESC
       LIMIT 10`,
      [organizationId]
    ),
    query(
      `SELECT inv.id, inv.incident_id, inv.version, inv.status, inv.model_name,
              inv.confidence_level, inv.hindsight_recall_used, inv.probable_root_cause,
              inv.latency_ms, inv.created_at, i.title AS incident_title
       FROM investigations inv
       JOIN incidents i ON i.id = inv.incident_id
       WHERE inv.organization_id = $1
       ORDER BY inv.created_at DESC
       LIMIT 8`,
      [organizationId]
    ),
    query(
      `SELECT ho.id, ho.incident_id, ho.operation_type, ho.status, ho.bank_id,
              ho.duration_ms, ho.error_message, ho.created_at, i.title AS incident_title
       FROM hindsight_operations ho
       LEFT JOIN incidents i ON i.id = ho.incident_id
       WHERE ho.organization_id = $1
       ORDER BY ho.created_at DESC
       LIMIT 10`,
      [organizationId]
    ),
    query<{ day: string; total: string; critical_or_high: string }>(
      `SELECT
        TO_CHAR(DATE_TRUNC('day', first_detected_at), 'YYYY-MM-DD') AS day,
        COUNT(*)::text AS total,
        COUNT(*) FILTER (WHERE severity IN ('critical', 'high'))::text AS critical_or_high
       FROM incidents
       WHERE organization_id = $1 AND first_detected_at >= NOW() - ($2 || ' days')::interval
       GROUP BY 1
       ORDER BY 1 ASC`,
      [organizationId, String(clampedDays)]
    ),
  ]);

  const byHealth: Record<string, number> = {
    healthy: 0,
    degraded: 0,
    down: 0,
    recovering: 0,
    unknown: 0,
  };
  let totalTargets = 0;
  for (const row of targetHealthRes.rows) {
    const cnt = Number.parseInt(row.count, 10);
    byHealth[row.health_state] = cnt;
    totalTargets += cnt;
  }

  return {
    windowDays: clampedDays,
    targets: {
      total: totalTargets,
      healthy: byHealth.healthy,
      degraded: byHealth.degraded,
      down: byHealth.down,
      recovering: byHealth.recovering,
      unknown: byHealth.unknown,
    },
    incidents: {
      total: Number.parseInt(incidentCountsRes.rows[0]?.total_incidents || '0', 10),
      active: Number.parseInt(incidentCountsRes.rows[0]?.active_incidents || '0', 10),
      criticalActive: Number.parseInt(incidentCountsRes.rows[0]?.critical_active || '0', 10),
      resolvedInWindow: Number.parseInt(incidentCountsRes.rows[0]?.resolved_recent || '0', 10),
      trend: incidentTrendRes.rows.map((r) => ({
        day: r.day,
        total: Number.parseInt(r.total, 10),
        criticalOrHigh: Number.parseInt(r.critical_or_high, 10),
      })),
    },
    recentChecks: recentChecksRes.rows,
    recentIncidents: recentIncidentsRes.rows,
    recentInvestigations: recentInvestigationsRes.rows,
    recentHindsightActivity: recentHindsightRes.rows,
  };
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportOrganizationAnalyticsCsv(
  analytics: Awaited<ReturnType<typeof getOrganizationAnalytics>>
): string {
  const lines: string[] = [];
  lines.push('section,metric,value,detail');
  lines.push(['summary', 'window_days', analytics.windowDays, 'Selected analytics window'].map(escapeCsvCell).join(','));
  lines.push(['incidents', 'total', analytics.incidents.total, 'All persisted incidents'].map(escapeCsvCell).join(','));
  lines.push(['incidents', 'open', analytics.incidents.open, 'Non-resolved/non-closed incidents'].map(escapeCsvCell).join(','));
  lines.push(['incidents', 'resolved', analytics.incidents.resolved, 'Resolved or closed incidents'].map(escapeCsvCell).join(','));
  lines.push(['timings', 'mtta_seconds', analytics.timings.meanTimeToAcknowledgeSeconds ?? 'N/A', analytics.timings.note].map(escapeCsvCell).join(','));
  lines.push(['timings', 'mttr_seconds', analytics.timings.meanTimeToResolveSeconds ?? 'N/A', analytics.timings.note].map(escapeCsvCell).join(','));
  lines.push(['monitoring', 'total_checks', analytics.monitoring.totalChecks, 'Checks in window'].map(escapeCsvCell).join(','));
  lines.push(['monitoring', 'successful_checks', analytics.monitoring.successfulChecks, 'Passing checks in window'].map(escapeCsvCell).join(','));
  lines.push(['monitoring', 'availability_percent', analytics.monitoring.availabilityPercent ?? 'N/A', 'successful_checks / total_checks * 100'].map(escapeCsvCell).join(','));
  lines.push(['monitoring', 'average_response_time_ms', analytics.monitoring.averageResponseTimeMs ?? 'N/A', 'Average latency in window'].map(escapeCsvCell).join(','));
  lines.push(['remediation', 'real_executions', analytics.remediation.realExecutions, 'Non-simulated executions'].map(escapeCsvCell).join(','));
  lines.push(['remediation', 'verified_successes', analytics.remediation.verifiedSuccesses, 'Real executions with verified recovery'].map(escapeCsvCell).join(','));
  lines.push(['remediation', 'simulated_executions', analytics.remediation.simulatedExecutions, 'Dry-run simulation executions'].map(escapeCsvCell).join(','));
  lines.push(['hindsight', 'recall_operations', analytics.hindsight.recallOperations, 'Succeeded recall ops'].map(escapeCsvCell).join(','));
  lines.push(['hindsight', 'reflect_operations', analytics.hindsight.reflectOperations, 'Succeeded reflect ops'].map(escapeCsvCell).join(','));
  lines.push(['hindsight', 'retain_operations', analytics.hindsight.retainOperations, 'Succeeded retain ops'].map(escapeCsvCell).join(','));
  lines.push(['hindsight', 'memory_assisted_investigations', analytics.hindsight.memoryAssistedInvestigations, 'Completed Gemini runs with Hindsight recall'].map(escapeCsvCell).join(','));
  lines.push(['hindsight', 'memories_reused', analytics.hindsight.memoriesReused, 'Recalled memory references'].map(escapeCsvCell).join(','));

  for (const row of analytics.incidents.trend) {
    lines.push(['incident_trend', row.day, row.count, 'Daily detected incidents'].map(escapeCsvCell).join(','));
  }
  for (const row of analytics.monitoring.responseTimeTrend) {
    lines.push(['latency_trend', row.day, row.averageResponseTimeMs ?? 'N/A', `${row.checks} checks`].map(escapeCsvCell).join(','));
  }
  for (const row of analytics.repeatedRootCauses) {
    lines.push(['repeated_root_cause', row.rootCause, row.occurrences, 'Occurrences'].map(escapeCsvCell).join(','));
  }

  return lines.join('\n');
}

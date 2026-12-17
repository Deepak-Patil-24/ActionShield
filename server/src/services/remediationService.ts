import dns from 'dns/promises';
import tls from 'tls';
import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { createIsolatedFixPullRequest, getGitHubPullRequestStatus } from '../integrations/github.ts';
import { decryptSecret } from '../utils/crypto.ts';
import { badRequest, forbidden, notFound, serviceUnavailable } from '../utils/errors.ts';
import type { OrgRole } from '../middleware/rbac.ts';
import { hasMinimumRole } from '../middleware/rbac.ts';
import { recordAuditLog } from './auditService.ts';
import { transitionIncidentStatus } from './incidentService.ts';
import { runTargetCheckAndPersist } from './monitoringService.ts';
import { dispatchNotification } from './notificationService.ts';
import { emitOrgEvent } from './realtimeService.ts';
import { safeFetch, validateMonitorUrl } from './ssrfService.ts';

export interface RemediationCatalogEntry {
  catalogKey: string;
  name: string;
  description: string;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  actionMode: 'diagnostic' | 'simulation' | 'external_adapter';
  preconditions: string[];
  requiredPermissions: OrgRole[];
  approvalRequired: boolean;
  executionAdapter: string;
  timeoutMs: number;
  rollbackGuidance: string;
  verificationProcedure: string;
}

export const REMEDIATION_CATALOG: Record<string, RemediationCatalogEntry> = {
  http_deep_probe: {
    catalogKey: 'http_deep_probe',
    name: 'HTTP Deep Probe Diagnostic',
    description: 'Executes an SSRF-safe live HTTP probe against the incident target and captures status, headers, IP, and response time.',
    riskLevel: 'low',
    actionMode: 'diagnostic',
    preconditions: ['Incident must be linked to a monitored target with a valid URL.'],
    requiredPermissions: ['engineer', 'admin', 'owner'],
    approvalRequired: false,
    executionAdapter: 'reliant.http_probe',
    timeoutMs: 15000,
    rollbackGuidance: 'Read-only diagnostic probe; no state changes performed.',
    verificationProcedure: 'Inspect returned HTTP status code, response latency, and TLS validity.',
  },
  dns_diagnostic: {
    catalogKey: 'dns_diagnostic',
    name: 'DNS Resolution Diagnostic',
    description: 'Resolves A, AAAA, CNAME, and TXT records for the target hostname to diagnose DNS propagation or resolution failures.',
    riskLevel: 'low',
    actionMode: 'diagnostic',
    preconditions: ['Incident target must specify a hostname.'],
    requiredPermissions: ['engineer', 'admin', 'owner'],
    approvalRequired: false,
    executionAdapter: 'reliant.dns_lookup',
    timeoutMs: 10000,
    rollbackGuidance: 'Read-only DNS query; no state changes performed.',
    verificationProcedure: 'Verify resolved IP addresses match expected origin endpoints.',
  },
  tls_certificate_inspect: {
    catalogKey: 'tls_certificate_inspect',
    name: 'TLS Certificate Inspection',
    description: 'Establishes a direct TLS handshake to inspect peer certificate validity, issuer, SANs, and expiration timestamp.',
    riskLevel: 'low',
    actionMode: 'diagnostic',
    preconditions: ['Target must use HTTPS.'],
    requiredPermissions: ['engineer', 'admin', 'owner'],
    approvalRequired: false,
    executionAdapter: 'reliant.tls_inspect',
    timeoutMs: 10000,
    rollbackGuidance: 'Read-only TLS handshake; no state changes performed.',
    verificationProcedure: 'Confirm certificate is authorized and valid_to is in the future.',
  },
  simulate_service_restart: {
    catalogKey: 'simulate_service_restart',
    name: 'Simulated Rolling Service Restart',
    description: 'SIMULATED dry-run evaluating preconditions, drain sequence, and rollback plan for restarting the affected service. Does NOT restart real infrastructure.',
    riskLevel: 'high',
    actionMode: 'simulation',
    preconditions: ['Human approval required', 'Verify target ownership or operational authorization'],
    requiredPermissions: ['admin', 'owner'],
    approvalRequired: true,
    executionAdapter: 'reliant.simulator.restart',
    timeoutMs: 5000,
    rollbackGuidance: 'Simulation only; no production infrastructure modified.',
    verificationProcedure: 'Execute real production restart via verified orchestrator, then run automated health check.',
  },
  simulate_traffic_drain: {
    catalogKey: 'simulate_traffic_drain',
    name: 'Simulated Upstream Traffic Drain',
    description: 'SIMULATED dry-run modeling traffic shift away from degraded nodes. Does NOT alter live load balancers or DNS.',
    riskLevel: 'high',
    actionMode: 'simulation',
    preconditions: ['Human approval required', 'Confirm healthy standby capacity exists'],
    requiredPermissions: ['admin', 'owner'],
    approvalRequired: true,
    executionAdapter: 'reliant.simulator.traffic_drain',
    timeoutMs: 5000,
    rollbackGuidance: 'Simulation only; no live routing tables modified.',
    verificationProcedure: 'Apply real drain in load balancer control plane and confirm error rate drops.',
  },
  github_create_fix_pr: {
    catalogKey: 'github_create_fix_pr',
    name: 'Create Isolated GitHub Remediation PR',
    description: 'Creates an isolated remediation branch and opens a Pull Request in the configured GitHub repository for human review. Never pushes to main/production.',
    riskLevel: 'medium',
    actionMode: 'external_adapter',
    preconditions: [
      'GitHub integration must be configured for the organization',
      'Human approval required before creating PR',
      'Target ownership verification recommended',
    ],
    requiredPermissions: ['engineer', 'admin', 'owner'],
    approvalRequired: true,
    executionAdapter: 'github.pull_request',
    timeoutMs: 20000,
    rollbackGuidance: 'Close the Pull Request and delete the temporary branch in GitHub.',
    verificationProcedure: 'Review, merge PR after CI passes, deploy, and run automated target health verification.',
  },
};

export function getRemediationCatalog() {
  return Object.values(REMEDIATION_CATALOG);
}

export async function proposeRemediationAction(input: {
  organizationId: string;
  incidentId: string;
  catalogKey: string;
  name?: string;
  description?: string;
  parameters?: Record<string, unknown>;
  userId: string;
}) {
  const spec = REMEDIATION_CATALOG[input.catalogKey];
  if (!spec) {
    throw badRequest(`Unknown remediation catalog key '${input.catalogKey}'`, 'UNKNOWN_CATALOG_ACTION');
  }

  const incRes = await query('SELECT id FROM incidents WHERE id = $1 AND organization_id = $2', [
    input.incidentId,
    input.organizationId,
  ]);
  if (incRes.rows.length === 0) throw notFound('Incident not found');

  const res = await query(
    `INSERT INTO recommended_actions (
      organization_id, incident_id, catalog_key, name, description, risk_level, action_mode,
      preconditions, required_permissions, approval_required, execution_adapter, timeout_ms,
      rollback_guidance, verification_procedure, parameters, status
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15::jsonb,'proposed')
    RETURNING *`,
    [
      input.organizationId,
      input.incidentId,
      spec.catalogKey,
      input.name || spec.name,
      input.description || spec.description,
      spec.riskLevel,
      spec.actionMode,
      JSON.stringify(spec.preconditions),
      spec.requiredPermissions,
      spec.approvalRequired,
      spec.executionAdapter,
      spec.timeoutMs,
      spec.rollbackGuidance,
      spec.verificationProcedure,
      JSON.stringify(input.parameters || {}),
    ]
  );

  return res.rows[0];
}

export async function approveOrRejectAction(input: {
  organizationId: string;
  incidentId: string;
  actionId: string;
  decision: 'approved' | 'rejected';
  comment: string;
  actorUserId: string;
  actorRole: OrgRole;
  correlationId?: string;
}) {
  const actionRes = await query<{
    id: string;
    risk_level: 'low' | 'medium' | 'high' | 'critical';
    status: string;
    name: string;
  }>(
    'SELECT id, risk_level, status, name FROM recommended_actions WHERE id = $1 AND incident_id = $2 AND organization_id = $3',
    [input.actionId, input.incidentId, input.organizationId]
  );
  const action = actionRes.rows[0];
  if (!action) throw notFound('Recommended action not found');

  const minRole: OrgRole =
    action.risk_level === 'high' || action.risk_level === 'critical' ? 'admin' : 'engineer';
  if (!hasMinimumRole(input.actorRole, minRole)) {
    throw forbidden(
      `Approving or rejecting '${action.risk_level}' risk actions requires at least '${minRole}' role`,
      'INSUFFICIENT_APPROVAL_ROLE'
    );
  }

  const updated = await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO remediation_approvals (
        organization_id, recommended_action_id, incident_id, decision, decided_by, comment
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.organizationId, input.actionId, input.incidentId, input.decision, input.actorUserId, input.comment]
    );

    const nextStatus = input.decision === 'approved' ? 'approved' : 'rejected';
    const updRes = await client.query(
      `UPDATE recommended_actions SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [nextStatus, input.actionId]
    );

    await client.query(
      `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, summary, payload)
       VALUES ($1, $2, 'remediation.approval_decision', $3, 'user', $4, $5::jsonb)`,
      [
        input.incidentId,
        input.organizationId,
        input.actorUserId,
        `Remediation action "${action.name}" ${input.decision}`,
        JSON.stringify({ actionId: input.actionId, decision: input.decision, comment: input.comment }),
      ]
    );

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        action: `remediation.${input.decision}`,
        resourceType: 'recommended_action',
        resourceId: input.actionId,
        correlationId: input.correlationId,
        metadata: { incidentId: input.incidentId, decision: input.decision },
      },
      client
    );

    return updRes.rows[0];
  });

  emitOrgEvent(input.organizationId, 'remediation.updated', {
    incidentId: input.incidentId,
    actionId: input.actionId,
    status: updated.status,
  });

  return updated;
}

export async function executeRemediationAction(input: {
  organizationId: string;
  incidentId: string;
  actionId: string;
  actorUserId: string;
  actorRole: OrgRole;
  correlationId?: string;
}) {
  const actionRes = await query<{
    id: string;
    catalog_key: string;
    name: string;
    risk_level: string;
    action_mode: 'recommendation_only' | 'diagnostic' | 'simulation' | 'external_adapter';
    approval_required: boolean;
    execution_adapter: string;
    status: string;
    parameters: Record<string, unknown>;
  }>(
    'SELECT * FROM recommended_actions WHERE id = $1 AND incident_id = $2 AND organization_id = $3',
    [input.actionId, input.incidentId, input.organizationId]
  );
  const action = actionRes.rows[0];
  if (!action) throw notFound('Recommended action not found');

  if (action.action_mode === 'recommendation_only') {
    throw badRequest('Recommendation-only steps cannot be auto-executed', 'NOT_EXECUTABLE');
  }

  let approvedBy: string | null = null;
  if (action.approval_required) {
    const approvalRes = await query<{ decided_by: string }>(
      `SELECT decided_by FROM remediation_approvals
       WHERE recommended_action_id = $1 AND organization_id = $2 AND decision = 'approved'
       ORDER BY decided_at DESC LIMIT 1`,
      [action.id, input.organizationId]
    );
    if (approvalRes.rows.length === 0 || action.status !== 'approved') {
      throw forbidden('Explicit human approval is required before executing this action', 'APPROVAL_REQUIRED');
    }
    approvedBy = approvalRes.rows[0].decided_by;
  }

  const incRes = await query<{
    id: string;
    title: string;
    description: string;
    target_id: string | null;
    target_url: string | null;
    target_hostname: string | null;
    target_ownership_verified: boolean | null;
  }>(
    `SELECT i.id, i.title, i.description, i.target_id,
            mt.url AS target_url, mt.hostname AS target_hostname, mt.ownership_verified AS target_ownership_verified
     FROM incidents i
     LEFT JOIN monitored_targets mt ON mt.id = i.target_id
     WHERE i.id = $1 AND i.organization_id = $2`,
    [input.incidentId, input.organizationId]
  );
  const incident = incRes.rows[0];
  if (!incident) throw notFound('Incident not found');

  const isSimulated = action.action_mode === 'simulation';
  const executionMode =
    action.action_mode === 'diagnostic'
      ? 'diagnostic'
      : isSimulated
        ? 'simulated'
        : 'external';

  const execInsert = await query<{ id: string }>(
    `INSERT INTO remediation_executions (
      organization_id, recommended_action_id, incident_id, execution_mode, is_simulated,
      adapter_name, status, executed_by, approved_by, request_payload
    ) VALUES ($1,$2,$3,$4,$5,$6,'running',$7,$8,$9::jsonb)
    RETURNING id`,
    [
      input.organizationId,
      action.id,
      input.incidentId,
      executionMode,
      isSimulated,
      action.execution_adapter,
      input.actorUserId,
      approvedBy,
      JSON.stringify(action.parameters || {}),
    ]
  );
  const executionId = execInsert.rows[0].id;

  try {
    let resultPayload: Record<string, unknown> = {};

    if (action.catalog_key === 'http_deep_probe') {
      if (!incident.target_url) throw badRequest('Incident has no monitored target URL');
      const probe = await safeFetch(incident.target_url, { timeoutMs: 12000, maxBodyBytes: 8192 });
      resultPayload = {
        statusCode: probe.statusCode,
        finalUrl: probe.finalUrl,
        resolvedIp: probe.resolvedIp,
        responseTimeMs: probe.responseTimeMs,
        tlsValid: probe.tlsValid,
        tlsExpiresAt: probe.tlsExpiresAt,
        headersSample: {
          server: probe.headers.server,
          contentType: probe.headers['content-type'],
          cacheControl: probe.headers['cache-control'],
        },
      };
    } else if (action.catalog_key === 'dns_diagnostic') {
      if (!incident.target_hostname) throw badRequest('Incident target has no hostname');
      const [aRecords, aaaaRecords, cnameRecords] = await Promise.all([
        dns.resolve4(incident.target_hostname).catch(() => []),
        dns.resolve6(incident.target_hostname).catch(() => []),
        dns.resolveCname(incident.target_hostname).catch(() => []),
      ]);
      resultPayload = {
        hostname: incident.target_hostname,
        aRecords,
        aaaaRecords,
        cnameRecords,
      };
    } else if (action.catalog_key === 'tls_certificate_inspect') {
      if (!incident.target_url) throw badRequest('Incident has no monitored target URL');
      const dest = await validateMonitorUrl(incident.target_url);
      if (dest.url.protocol !== 'https:') {
        throw badRequest('TLS inspection requires an HTTPS target');
      }
      resultPayload = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const socket = tls.connect(
          {
            host: dest.resolvedIp,
            port: dest.port,
            servername: dest.hostname,
            rejectUnauthorized: false,
            timeout: 8000,
          },
          () => {
            const cert = socket.getPeerCertificate();
            resolve({
              authorized: socket.authorized,
              authorizationError: socket.authorizationError || null,
              protocol: socket.getProtocol(),
              subject: cert.subject,
              issuer: cert.issuer,
              validFrom: cert.valid_from,
              validTo: cert.valid_to,
            });
            socket.end();
          }
        );
        socket.on('error', reject);
      });
    } else if (isSimulated) {
      // Explicitly labeled SIMULATED dry-run — never alters production or claims real resolution
      resultPayload = {
        SIMULATED: true,
        notice: 'This action ran as a safe simulation. No production infrastructure was changed.',
        action: action.catalog_key,
        targetUrl: incident.target_url,
        simulatedSteps: [
          'Validated preconditions and approval record',
          'Simulated execution plan with zero production mutation',
          'Rollback plan ready',
        ],
      };
    } else if (action.catalog_key === 'github_create_fix_pr') {
      if (incident.target_id && !incident.target_ownership_verified) {
        throw forbidden(
          'Target ownership verification is required before running external remediation adapters.',
          'OWNERSHIP_VERIFICATION_REQUIRED'
        );
      }

      const ghRes = await query<{
        config_public: { owner?: string; repo?: string; defaultBranch?: string; baseBranch?: string };
        credentials_encrypted: string | null;
      }>(
        `SELECT config_public, credentials_encrypted FROM integrations
         WHERE organization_id = $1 AND provider = 'github' AND status IN ('configured', 'connected')
         LIMIT 1`,
        [input.organizationId]
      );
      const gh = ghRes.rows[0];
      if (!gh || !gh.credentials_encrypted || !gh.config_public?.owner || !gh.config_public?.repo) {
        throw serviceUnavailable(
          'GitHub integration is not configured for this organization. Configure owner, repo, and token in Integrations first.',
          'GITHUB_NOT_CONFIGURED'
        );
      }
      const creds = JSON.parse(decryptSecret(gh.credentials_encrypted)) as { token?: string };
      if (!creds.token) {
        throw serviceUnavailable('GitHub integration credentials are missing token', 'GITHUB_NOT_CONFIGURED');
      }

      const branch = `reliant-fix-${incident.id.slice(0, 8)}-${Date.now().toString(36)}`;
      const prResult = await createIsolatedFixPullRequest({
        token: creds.token,
        owner: gh.config_public.owner,
        repo: gh.config_public.repo,
        baseBranch: gh.config_public.defaultBranch || gh.config_public.baseBranch || 'main',
        headBranch: branch,
        title: `[Reliant AI] Remediation for incident: ${incident.title.slice(0, 80)}`,
        body: `Automated remediation PR proposed for incident \`${incident.id}\`.\n\n**Description:**\n${incident.description.slice(0, 1000)}\n\nPlease review carefully before merging.`,
      });
      resultPayload = prResult;
    }

    const finishedRes = await withTransaction(async (client) => {
      const execUpd = await client.query(
        `UPDATE remediation_executions
         SET status = 'succeeded', result_payload = $1::jsonb, finished_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [JSON.stringify(resultPayload), executionId]
      );

      await client.query(
        `UPDATE recommended_actions SET status = $1, updated_at = NOW() WHERE id = $2`,
        [isSimulated ? 'simulated' : 'executed', action.id]
      );

      await client.query(
        `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, summary, payload)
         VALUES ($1, $2, 'remediation.executed', $3, 'user', $4, $5::jsonb)`,
        [
          input.incidentId,
          input.organizationId,
          input.actorUserId,
          `${isSimulated ? '[SIMULATED] ' : ''}Executed remediation action "${action.name}"`,
          JSON.stringify({ executionId, isSimulated, adapter: action.execution_adapter }),
        ]
      );

      await recordAuditLog(
        {
          organizationId: input.organizationId,
          actorUserId: input.actorUserId,
          action: 'remediation.executed',
          resourceType: 'remediation_execution',
          resourceId: executionId,
          correlationId: input.correlationId,
          metadata: { isSimulated, adapter: action.execution_adapter, incidentId: input.incidentId },
        },
        client
      );

      return execUpd.rows[0];
    });

    emitOrgEvent(input.organizationId, 'remediation.updated', {
      incidentId: input.incidentId,
      actionId: action.id,
      executionId,
      isSimulated,
    });

    await dispatchNotification({
      organizationId: input.organizationId,
      incidentId: input.incidentId,
      eventType: 'remediation.completed',
      title: `${isSimulated ? '[SIMULATED] ' : ''}Action completed: ${action.name}`,
      body: `Remediation action "${action.name}" finished. Independent recovery verification is required before marking resolved.`,
    });

    return finishedRes;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await query(
      `UPDATE remediation_executions SET status = 'failed', error_message = $1, finished_at = NOW() WHERE id = $2`,
      [errMsg.slice(0, 2000), executionId]
    );
    await query(`UPDATE recommended_actions SET status = 'failed', updated_at = NOW() WHERE id = $1`, [
      action.id,
    ]);
    throw err;
  }
}

export async function verifyIncidentRecovery(input: {
  organizationId: string;
  incidentId: string;
  userId: string;
  remediationExecutionId?: string;
  verificationMethod: 'automated_target_check' | 'manual_evidence_check';
  manualVerified?: boolean;
  notes?: string;
  correlationId?: string;
}) {
  const incRes = await query<{ id: string; target_id: string | null; status: string }>(
    'SELECT id, target_id, status FROM incidents WHERE id = $1 AND organization_id = $2',
    [input.incidentId, input.organizationId]
  );
  const incident = incRes.rows[0];
  if (!incident) throw notFound('Incident not found');

  let verified = false;
  let checkId: string | null = null;
  let details: Record<string, unknown> = { notes: input.notes || '' };

  if (input.verificationMethod === 'automated_target_check') {
    if (!incident.target_id) {
      throw badRequest(
        'Incident has no linked monitored target for automated verification; use manual_evidence_check with notes.',
        'NO_TARGET_FOR_VERIFICATION'
      );
    }
    const checkResult = await runTargetCheckAndPersist(input.organizationId, incident.target_id, {
      triggerIncidentLifecycle: false,
    });
    checkId = checkResult.check.id;
    verified = checkResult.check.status === 'success';
    details = {
      checkId,
      checkStatus: checkResult.check.status,
      httpStatusCode: checkResult.check.http_status_code,
      responseTimeMs: checkResult.check.response_time_ms,
      errorCategory: checkResult.check.error_category,
      errorDetails: checkResult.check.error_details,
      notes: input.notes || '',
    };
  } else {
    verified = Boolean(input.manualVerified);
    details = { manualVerified: verified, notes: input.notes || '' };
  }

  const verRes = await query(
    `INSERT INTO recovery_verifications (
      organization_id, incident_id, remediation_execution_id, target_id, check_id,
      verification_method, verified, details, verified_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
    RETURNING *`,
    [
      input.organizationId,
      input.incidentId,
      input.remediationExecutionId || null,
      incident.target_id,
      checkId,
      input.verificationMethod,
      verified,
      JSON.stringify(details),
      input.userId,
    ]
  );

  await query(
    `UPDATE incidents SET verification_result = $1::jsonb, last_updated_at = NOW(), updated_at = NOW() WHERE id = $2`,
    [JSON.stringify({ verified, method: input.verificationMethod, verifiedAt: new Date().toISOString(), details }), input.incidentId]
  );

  await query(
    `INSERT INTO incident_events (incident_id, organization_id, event_type, actor_user_id, actor_type, summary, payload)
     VALUES ($1, $2, 'incident.recovery_verification', $3, 'user', $4, $5::jsonb)`,
    [
      input.incidentId,
      input.organizationId,
      input.userId,
      verified ? 'Recovery verification PASSED' : 'Recovery verification FAILED',
      JSON.stringify(details),
    ]
  );

  if (verified && !['resolved', 'closed'].includes(incident.status)) {
    await transitionIncidentStatus({
      organizationId: input.organizationId,
      incidentId: input.incidentId,
      toStatus: 'resolved',
      userId: input.userId,
      resolutionSummary: input.notes || 'Independent recovery verification passed.',
      correlationId: input.correlationId,
    });
  }

  emitOrgEvent(input.organizationId, 'recovery.verified', {
    incidentId: input.incidentId,
    verified,
    verificationMethod: input.verificationMethod,
  });

  return verRes.rows[0];
}

export async function refreshGitHubPrExecutionStatus(
  organizationId: string,
  incidentId: string,
  executionId: string
) {
  const execRes = await query<{
    id: string;
    adapter_name: string;
    result_payload: { pullRequestNumber?: number };
  }>(
    `SELECT id, adapter_name, result_payload
     FROM remediation_executions
     WHERE id = $1 AND incident_id = $2 AND organization_id = $3`,
    [executionId, incidentId, organizationId]
  );
  const exec = execRes.rows[0];
  if (!exec) throw notFound('Remediation execution not found');
  if (exec.adapter_name !== 'github.pull_request' || !exec.result_payload?.pullRequestNumber) {
    throw badRequest('Execution does not contain a GitHub pull request reference');
  }

  const ghRes = await query<{
    config_public: { owner?: string; repo?: string };
    credentials_encrypted: string | null;
  }>(
    `SELECT config_public, credentials_encrypted FROM integrations
     WHERE organization_id = $1 AND provider = 'github' AND status IN ('configured', 'connected')
     ORDER BY updated_at DESC LIMIT 1`,
    [organizationId]
  );
  const gh = ghRes.rows[0];
  if (!gh || !gh.credentials_encrypted || !gh.config_public?.owner || !gh.config_public?.repo) {
    throw serviceUnavailable('GitHub integration is not configured', 'GITHUB_NOT_CONFIGURED');
  }
  const creds = JSON.parse(decryptSecret(gh.credentials_encrypted)) as { token?: string };
  if (!creds.token) throw serviceUnavailable('GitHub token missing', 'GITHUB_NOT_CONFIGURED');

  const prStatus = await getGitHubPullRequestStatus(
    creds.token,
    gh.config_public.owner,
    gh.config_public.repo,
    exec.result_payload.pullRequestNumber
  );

  const mergedPayload = { ...exec.result_payload, ...prStatus };
  const updRes = await query(
    `UPDATE remediation_executions SET result_payload = $1::jsonb WHERE id = $2 RETURNING *`,
    [JSON.stringify(mergedPayload), executionId]
  );
  return updRes.rows[0];
}

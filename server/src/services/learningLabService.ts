import crypto from 'crypto';
import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { badRequest, forbidden, notFound } from '../utils/errors.ts';
import { recordAuditLog } from './auditService.ts';
import { createIncident } from './incidentService.ts';
import { runIncidentInvestigation } from './investigationService.ts';

export type LearningLabScenarioKey = 'shopflow_incident_1' | 'shopflow_incident_2';

const SCENARIO_TEMPLATES: Record<
  LearningLabScenarioKey,
  {
    title: string;
    severity: 'critical' | 'high';
    description: string;
    evidence: Array<{
      evidenceType: 'log_excerpt' | 'metric_snapshot' | 'user_note';
      title: string;
      content: string;
    }>;
  }
> = {
  shopflow_incident_1: {
    title: 'ShopFlow Checkout API returning HTTP 500 — PgBouncer connection pool saturation',
    severity: 'critical',
    description:
      'Checkout service endpoints (/api/v2/checkout/confirm) began returning HTTP 500 after traffic doubled during a flash sale. Upstream database connections reached 100/100 active slots in PgBouncer while transaction idle timeout was set to 300s.',
    evidence: [
      {
        evidenceType: 'log_excerpt',
        title: 'shopflow-checkout-api application log',
        content:
          'ERROR checkout_worker: TimeoutError acquiring connection from pool (max=100, active=100, waiting=84) after 5000ms. Upstream pg-primary-01 reports 0 deadlocks; 63 connections stuck in "idle in transaction".',
      },
      {
        evidenceType: 'metric_snapshot',
        title: 'PgBouncer & Checkout p99 telemetry',
        content:
          'http_500_rate=41.2%, pgbouncer_cl_waiting=84, pgbouncer_sv_active=100/100, idle_in_transaction_duration_p95=242s, p99_latency_ms=5120.',
      },
    ],
  },
  shopflow_incident_2: {
    title: 'ShopFlow Order Fulfillment API HTTP 503 timeouts & slow checkout retries',
    severity: 'high',
    description:
      'Order fulfillment worker (/api/v2/orders/dispatch) is failing with HTTP 503 Gateway Timeout and elevated upstream latency two weeks after a payment retry deployment. Similar symptoms to prior checkout saturation, with additional webhook retry storms.',
    evidence: [
      {
        evidenceType: 'log_excerpt',
        title: 'shopflow-orders-worker stderr & DB trace',
        content:
          'WARN order_dispatch: Connection acquisition wait exceeded 4800ms (pool saturation 98/100). Retry storm detected from payment_webhook_consumer (concurrency=40) holding open DB transactions during external HTTP calls.',
      },
      {
        evidenceType: 'metric_snapshot',
        title: 'Orders API pool & retry queue snapshot',
        content:
          'http_503_rate=28.6%, pgbouncer_cl_waiting=57, idle_in_transaction_sessions=49, external_http_inside_tx_ms=4200, p99_latency_ms=4950.',
      },
    ],
  },
};

export async function initializeLearningLab(userId: string, sessionId?: string) {
  // Check if user already belongs to a clearly labeled demo organization
  const existing = await query<{
    id: string;
    name: string;
    slug: string;
    hindsight_bank_id: string;
    is_demo: boolean;
  }>(
    `SELECT o.id, o.name, o.slug, o.hindsight_bank_id, o.is_demo
     FROM organizations o
     JOIN organization_members om ON om.organization_id = o.id
     WHERE om.user_id = $1 AND o.is_demo = TRUE AND o.deleted_at IS NULL
     LIMIT 1`,
    [userId]
  );

  if (existing.rows[0]) {
    const org = existing.rows[0];
    const targetRes = await query(
      `SELECT * FROM monitored_targets WHERE organization_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`,
      [org.id]
    );
    return {
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        hindsightBankId: org.hindsight_bank_id,
        isDemo: true,
      },
      demoTarget: targetRes.rows[0] || null,
      alreadyInitialized: true,
    };
  }

  const orgId = crypto.randomUUID();
  const shortSuffix = crypto.randomBytes(3).toString('hex');
  const slug = `reliant-demo-${shortSuffix}`;
  const bankId = `reliant_demo_${orgId.replace(/-/g, '')}`;

  const created = await withTransaction(async (client) => {
    const orgRes = await client.query<{
      id: string;
      name: string;
      slug: string;
      hindsight_bank_id: string;
      is_demo: boolean;
    }>(
      `INSERT INTO organizations (id, name, slug, hindsight_bank_id, is_demo, created_by, settings)
       VALUES ($1, 'Reliant Demo', $2, $3, TRUE, $4, '{"sandbox":true}'::jsonb)
       RETURNING id, name, slug, hindsight_bank_id, is_demo`,
      [orgId, slug, bankId, userId]
    );
    const org = orgRes.rows[0];

    await client.query(
      `INSERT INTO organization_members (organization_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [org.id, userId]
    );

    if (sessionId) {
      await client.query('UPDATE sessions SET active_organization_id = $1 WHERE id = $2', [
        org.id,
        sessionId,
      ]);
    }

    // Create a paused demo target representing ShopFlow (does not hit fake endpoints in background unless enabled by user)
    const targetRes = await client.query(
      `INSERT INTO monitored_targets (
        organization_id, name, target_type, url, hostname, environment, description,
        frequency_seconds, timeout_ms, expected_status_code, enabled, health_state, tags, created_by
      ) VALUES (
        $1, 'ShopFlow Production API (Demo Sandbox)', 'https', 'https://example.com', 'example.com',
        'production', 'Isolated Memory Learning Lab sandbox target for ShopFlow Incident 1 & 2 workflows.',
        300, 10000, 200, FALSE, 'unknown', ARRAY['learning-lab', 'shopflow'], $2
      ) RETURNING *`,
      [org.id, userId]
    );

    await client.query(
      `INSERT INTO monitoring_schedules (target_id, organization_id, next_run_at, paused)
       VALUES ($1, $2, NOW(), TRUE)`,
      [targetRes.rows[0].id, org.id]
    );

    await recordAuditLog(
      {
        organizationId: org.id,
        actorUserId: userId,
        action: 'learning_lab.initialized',
        resourceType: 'organization',
        resourceId: org.id,
        metadata: { isDemo: true, bankId },
      },
      client
    );

    return { org, target: targetRes.rows[0] };
  });

  return {
    organization: {
      id: created.org.id,
      name: created.org.name,
      slug: created.org.slug,
      hindsightBankId: created.org.hindsight_bank_id,
      isDemo: true,
    },
    demoTarget: created.target,
    alreadyInitialized: false,
  };
}

export async function createLearningLabScenario(input: {
  organizationId: string;
  userId: string;
  scenarioKey: LearningLabScenarioKey;
  relatedIncidentId?: string | null;
}) {
  const orgRes = await query<{ id: string; is_demo: boolean; name: string }>(
    'SELECT id, is_demo, name FROM organizations WHERE id = $1 AND deleted_at IS NULL',
    [input.organizationId]
  );
  const org = orgRes.rows[0];
  if (!org) throw notFound('Organization not found');
  if (!org.is_demo) {
    throw forbidden(
      'Learning Lab scenarios can only be created inside a clearly labeled Reliant Demo organization.',
      'DEMO_ORG_REQUIRED'
    );
  }

  const template = SCENARIO_TEMPLATES[input.scenarioKey];
  if (!template) throw badRequest('Unknown Learning Lab scenario key');

  const targetRes = await query<{ id: string }>(
    `SELECT id FROM monitored_targets WHERE organization_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`,
    [input.organizationId]
  );

  const created = await createIncident({
    organizationId: input.organizationId,
    targetId: targetRes.rows[0]?.id || null,
    title: template.title,
    description: template.description,
    severity: template.severity,
    source: 'manual',
    relatedIncidentId: input.relatedIncidentId || null,
    createdByUserId: input.userId,
    evidence: template.evidence.map((e) => ({
      evidenceType: e.evidenceType,
      title: e.title,
      content: e.content,
      source: `learning_lab:${input.scenarioKey}`,
    })),
  });

  return created;
}

export async function resetLearningLab(organizationId: string, userId: string) {
  const orgRes = await query<{ id: string; is_demo: boolean; hindsight_bank_id: string }>(
    'SELECT id, is_demo, hindsight_bank_id FROM organizations WHERE id = $1 AND deleted_at IS NULL',
    [organizationId]
  );
  const org = orgRes.rows[0];
  if (!org) throw notFound('Organization not found');
  if (!org.is_demo) {
    throw forbidden(
      'Only Reliant Demo sandbox organizations can be reset via Learning Lab reset.',
      'DEMO_ORG_REQUIRED'
    );
  }

  // Rotate the Hindsight bank ID so the new Learning Lab run genuinely starts from an empty Hindsight memory bank
  const newBankId = `reliant_demo_${org.id.replace(/-/g, '').slice(0, 16)}_${crypto.randomBytes(4).toString('hex')}`;

  await withTransaction(async (client) => {
    await client.query('DELETE FROM hindsight_memory_references WHERE organization_id = $1', [organizationId]);
    await client.query('DELETE FROM hindsight_operations WHERE organization_id = $1', [organizationId]);
    await client.query('DELETE FROM recovery_verifications WHERE organization_id = $1', [organizationId]);
    await client.query('DELETE FROM remediation_executions WHERE organization_id = $1', [organizationId]);
    await client.query('DELETE FROM remediation_approvals WHERE organization_id = $1', [organizationId]);
    await client.query('DELETE FROM recommended_actions WHERE organization_id = $1', [organizationId]);
    await client.query('DELETE FROM investigations WHERE organization_id = $1', [organizationId]);
    await client.query('DELETE FROM incidents WHERE organization_id = $1', [organizationId]);
    await client.query('UPDATE organizations SET hindsight_bank_id = $1, updated_at = NOW() WHERE id = $2', [
      newBankId,
      organizationId,
    ]);
    await recordAuditLog(
      {
        organizationId,
        actorUserId: userId,
        action: 'learning_lab.reset',
        resourceType: 'organization',
        resourceId: organizationId,
        metadata: { previousBankId: org.hindsight_bank_id, newBankId },
      },
      client
    );
  });

  return {
    reset: true,
    organizationId,
    newHindsightBankId: newBankId,
  };
}

export async function runLearningLabComparison(input: {
  organizationId: string;
  organizationName: string;
  hindsightBankId: string;
  incidentId: string;
  userId: string;
}) {
  // 1. Run REAL Gemini investigation WITHOUT Hindsight Recall (baseline)
  const baseline = await runIncidentInvestigation({
    organizationId: input.organizationId,
    organizationName: input.organizationName,
    hindsightBankId: input.hindsightBankId,
    incidentId: input.incidentId,
    userId: input.userId,
    skipRecall: true,
    allowWithoutMemory: true,
    additionalContext: 'Learning Lab baseline run: evaluate strictly without Hindsight historical memory.',
  });

  // 2. Run REAL Gemini investigation WITH Hindsight Recall
  const memoryAssisted = await runIncidentInvestigation({
    organizationId: input.organizationId,
    organizationName: input.organizationName,
    hindsightBankId: input.hindsightBankId,
    incidentId: input.incidentId,
    userId: input.userId,
    skipRecall: false,
    allowWithoutMemory: false,
    additionalContext: 'Learning Lab memory-assisted run: evaluate using recalled Hindsight memories.',
  });

  return {
    baseline,
    memoryAssisted,
    comparison: {
      baselineRecallUsed: baseline.investigation.hindsight_recall_used,
      memoryAssistedRecallUsed: memoryAssisted.investigation.hindsight_recall_used,
      recalledMemoryCount: memoryAssisted.recalledMemories.length,
      baselineConfidence: baseline.investigation.confidence_level,
      memoryAssistedConfidence: memoryAssisted.investigation.confidence_level,
      baselineLatencyMs: baseline.investigation.latency_ms,
      memoryAssistedLatencyMs: memoryAssisted.investigation.latency_ms,
    },
  };
}

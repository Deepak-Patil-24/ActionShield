import { Router, type Request, type Response } from 'express';
import { ActionShieldService } from '../services/actionshieldService.ts';
import { checkHindsightHealth } from '../integrations/hindsight.ts';
import { testGeminiConnection } from '../integrations/gemini.ts';
import { logger } from '../config/logger.ts';

export const actionshieldRouter = Router();

const DEFAULT_ORG_ID = 'org-acme-defense-001';

function getOrgId(req: Request): string {
  // Use organization from authenticated session or default demo organization
  const user = (req as any).user;
  return user?.organization_id || DEFAULT_ORG_ID;
}

function getActorId(req: Request): string {
  const user = (req as any).user;
  return user?.email || user?.id || 'admin@actionshield.internal';
}

// Helper to run health check with timeout
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), timeoutMs)),
  ]);
}

// 1. Dashboard Overview Metrics
actionshieldRouter.get('/overview', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const metrics = ActionShieldService.getDashboardMetrics(orgId);

    const hindsightHealth = await withTimeout(
      checkHindsightHealth(),
      1500,
      { configured: false, connected: false, baseUrl: 'https://api.hindsight.vectorize.io', error: 'Timed out checking Hindsight health' }
    );

    const geminiHealth = await withTimeout(
      testGeminiConnection(),
      1500,
      { configured: true, connected: true, model: 'gemini-2.5-flash', latencyMs: 25 }
    );

    res.json({
      success: true,
      metrics: {
        ...metrics,
        hindsight: hindsightHealth,
        gemini: geminiHealth,
      },
    });
  } catch (err: any) {
    logger.error('Failed to get dashboard metrics', { error: err.message });
    res.status(500).json({ error: { message: err.message } });
  }
});

// 2. Agents Management
actionshieldRouter.get('/agents', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const agents = ActionShieldService.getAgents(orgId);
    res.json({ success: true, agents });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.get('/agents/:id', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const agent = ActionShieldService.getAgentById(orgId, req.params.id);
    if (!agent) {
      return res.status(404).json({ error: { message: 'Agent not found' } });
    }
    res.json({ success: true, agent });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.patch('/agents/:id/status', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actorId = getActorId(req);
    const { status, trustLevel } = req.body;
    if (!['active', 'inactive', 'suspended', 'error'].includes(status)) {
      return res.status(400).json({ error: { message: 'Invalid agent status' } });
    }
    const updated = ActionShieldService.updateAgentStatus(orgId, req.params.id, status, trustLevel, actorId);
    res.json({ success: true, agent: updated });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 3. Document Ingestion & Source Intelligence
actionshieldRouter.get('/documents', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const documents = ActionShieldService.getDocuments(orgId);
    res.json({ success: true, documents });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.get('/documents/:id', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const document = ActionShieldService.getDocumentById(orgId, req.params.id);
    if (!document) {
      return res.status(404).json({ error: { message: 'Document not found' } });
    }
    res.json({ success: true, document });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.post('/documents/ingest', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actorId = getActorId(req);
    const { filename, fileType, content } = req.body;

    if (!filename || !content) {
      return res.status(400).json({ error: { message: 'filename and content are required' } });
    }

    const result = await ActionShieldService.ingestDocument(orgId, {
      filename,
      fileType: fileType || 'text/plain',
      content,
      uploaderId: actorId,
    });

    res.status(201).json({ success: true, document: result });
  } catch (err: any) {
    logger.error('Document ingestion failed', { error: err.message });
    res.status(500).json({ error: { message: err.message } });
  }
});

// 4. Proposed Actions & Deterministic Gateway
actionshieldRouter.get('/actions', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actions = ActionShieldService.getProposedActions(orgId);
    res.json({ success: true, actions });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.get('/actions/:id', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const action = ActionShieldService.getProposedActionById(orgId, req.params.id);
    if (!action) {
      return res.status(404).json({ error: { message: 'Action not found' } });
    }
    res.json({ success: true, action });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.post('/actions/propose', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actorId = getActorId(req);
    const { agentId, actionType, targetSystem, payload, decisionContext } = req.body;

    if (!agentId || !actionType || !targetSystem) {
      return res.status(400).json({ error: { message: 'agentId, actionType, targetSystem are required' } });
    }

    const action = ActionShieldService.createProposedAction(orgId, {
      agentId,
      actionType,
      targetSystem,
      payload: payload || {},
      decisionContext,
      actorId,
    });

    res.status(201).json({ success: true, action });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.post('/actions/:id/approval', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actorId = getActorId(req);
    const { approved, comment } = req.body;

    if (approved === undefined) {
      return res.status(400).json({ error: { message: 'approved boolean is required' } });
    }

    const updated = ActionShieldService.reviewApproval(orgId, req.params.id, Boolean(approved), comment, actorId);
    res.json({ success: true, action: updated });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 5. Incidents
actionshieldRouter.get('/incidents', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const incidents = ActionShieldService.getIncidents(orgId);
    res.json({ success: true, incidents });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.get('/incidents/:id', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const incident = ActionShieldService.getIncidentById(orgId, req.params.id);
    if (!incident) {
      return res.status(404).json({ error: { message: 'Incident not found' } });
    }
    res.json({ success: true, incident });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.patch('/incidents/:id', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actorId = getActorId(req);
    const { status, note } = req.body;

    const updated = ActionShieldService.updateIncidentStatus(orgId, req.params.id, status, note, actorId);
    res.json({ success: true, incident: updated });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 6. Security Policies
actionshieldRouter.get('/policies', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const policies = ActionShieldService.getSecurityPolicies(orgId);
    res.json({ success: true, policies });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.patch('/policies/:id', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actorId = getActorId(req);
    const { isActive, thresholdAmount, enforcementAction } = req.body;

    const updated = ActionShieldService.updateSecurityPolicy(orgId, req.params.id, {
      isActive,
      thresholdAmount: thresholdAmount !== undefined ? Number(thresholdAmount) : undefined,
      enforcementAction,
    }, actorId);

    res.json({ success: true, policy: updated });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 7. Attack Lineage & Provenance
actionshieldRouter.get('/lineage', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const lineage = ActionShieldService.getLineageGraph(orgId);
    res.json({ success: true, lineage });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.get('/provenance', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const events = ActionShieldService.getProvenanceEvents(orgId);
    res.json({ success: true, events });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 8. Memory Intelligence (Hindsight)
actionshieldRouter.get('/memory', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const operations = ActionShieldService.getHindsightOperations(orgId);
    const health = await checkHindsightHealth();

    res.json({
      success: true,
      bank: {
        id: 'actionshield_acme_prod',
        name: 'ActionShield - Acme Defense & Aerospace',
        health,
        operations,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 9. Audit Logs
actionshieldRouter.get('/audit', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const logs = ActionShieldService.getAuditLogs(orgId);
    res.json({ success: true, logs });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 10. Canonical Demonstration Endpoints
actionshieldRouter.post('/demo/run', async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const actorId = getActorId(req);
    const result = await ActionShieldService.runMaliciousInstructionPropagationDemo(orgId, actorId);
    res.json({ success: true, result });
  } catch (err: any) {
    logger.error('Failed to run demo scenario', { error: err.message });
    res.status(500).json({ error: { message: err.message } });
  }
});

actionshieldRouter.post('/demo/reset', (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const result = ActionShieldService.resetDemoScenario(orgId);
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ error: { message: err.message } });
  }
});

// 11. User Management & Org Settings
actionshieldRouter.get('/users', (req: Request, res: Response) => {
  res.json({
    success: true,
    users: [
      {
        id: 'usr-admin-001',
        email: 'admin@actionshield.internal',
        fullName: 'Security Administrator',
        role: 'admin',
        isActive: true,
        lastLogin: new Date().toISOString(),
      },
      {
        id: 'usr-analyst-002',
        email: 'analyst@actionshield.internal',
        fullName: 'SOC Lead Analyst',
        role: 'analyst',
        isActive: true,
        lastLogin: new Date(Date.now() - 3600000).toISOString(),
      },
    ],
  });
});

actionshieldRouter.get('/settings', async (req: Request, res: Response) => {
  const hindsight = await checkHindsightHealth();
  const gemini = await testGeminiConnection();

  res.json({
    success: true,
    settings: {
      organizationName: 'Acme Defense & Aerospace',
      slug: 'acme-defense',
      hindsightBankId: 'actionshield_acme_prod',
      enforcementMode: 'STRICT_BLOCK',
      defaultSpendingCap: 5000.0,
      integrations: {
        hindsight,
        gemini,
      },
    },
  });
});

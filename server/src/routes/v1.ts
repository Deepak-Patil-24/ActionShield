import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { env, getIntegrationReadiness } from '../config/env.ts';
import { checkDatabaseHealth } from '../database/pool.ts';
import { checkEmailHealth } from '../integrations/email.ts';
import { testGeminiConnection } from '../integrations/gemini.ts';
import { checkHindsightHealth } from '../integrations/hindsight.ts';
import { checkRedisHealth } from '../integrations/redis.ts';
import { getQueueHealth } from '../jobs/queue.ts';
import { monitoringWorker } from '../jobs/monitoringWorker.ts';
import { requireAuth, SESSION_COOKIE_NAME } from '../middleware/auth.ts';
import { apiRateLimiter, authRateLimiter, webhookRateLimiter } from '../middleware/rateLimit.ts';
import { requireOrgRole } from '../middleware/rbac.ts';
import { validateBody } from '../middleware/validate.ts';
import {
  exportOrganizationAnalyticsCsv,
  getDashboardSummary,
  getOrganizationAnalytics,
} from '../services/analyticsService.ts';
import { listAuditLogs } from '../services/auditService.ts';
import {
  changePassword,
  confirmEmailVerification,
  confirmPasswordReset,
  getCurrentUserProfile,
  listUserSessions,
  loginUser,
  logoutSession,
  registerUser,
  requestPasswordReset,
  revokeUserSession,
  updateCurrentUserProfile,
} from '../services/authService.ts';
import {
  getIncidentHindsightContext,
  listHindsightMemories,
  listHindsightOperations,
  reflectWithHindsight,
  retainVerifiedIncidentOutcome,
} from '../services/hindsightMemoryService.ts';
import {
  addIncidentComment,
  addIncidentEvidence,
  assignIncident,
  createIncident,
  getIncidentDetail,
  listIncidents,
  transitionIncidentStatus,
} from '../services/incidentService.ts';
import {
  completeGitHubOAuth,
  deleteIntegration,
  getOrganizationGitHubRepositories,
  initiateGitHubOAuth,
  listIntegrations,
  testIntegrationConnection,
  upsertIntegration,
} from '../services/integrationService.ts';
import {
  compareInvestigations,
  listIncidentInvestigations,
  runIncidentInvestigation,
} from '../services/investigationService.ts';
import {
  createLearningLabScenario,
  initializeLearningLab,
  resetLearningLab,
  runLearningLabComparison,
} from '../services/learningLabService.ts';
import { runTargetCheckAndPersist } from '../services/monitoringService.ts';
import {
  listNotificationPreferences,
  listNotifications,
  markNotificationRead,
  retryFailedNotification,
  upsertNotificationPreference,
} from '../services/notificationService.ts';
import {
  acceptInvitation,
  createOrganization,
  getOrganizationDetails,
  inviteOrganizationMember,
  listOrganizationInvitations,
  listOrganizationMembers,
  listUserOrganizations,
  removeMember,
  updateMemberRole,
  updateOrganizationSettings,
} from '../services/orgService.ts';
import { registerSseClient } from '../services/realtimeService.ts';
import {
  approveOrRejectAction,
  executeRemediationAction,
  getRemediationCatalog,
  proposeRemediationAction,
  refreshGitHubPrExecutionStatus,
  verifyIncidentRecovery,
} from '../services/remediationService.ts';
import {
  createTarget,
  deleteTarget,
  getTargetById,
  listTargetChecks,
  listTargets,
  updateTarget,
} from '../services/targetService.ts';
import {
  initiateOwnershipVerification,
  listOwnershipVerifications,
  verifyOwnershipChallenge,
} from '../services/verificationService.ts';
import {
  createWebhookEndpoint,
  ingestWebhookIncident,
  listWebhookDeliveries,
  listWebhookEndpoints,
} from '../services/webhookService.ts';
import { badRequest } from '../utils/errors.ts';
import { buildPaginatedResponse, parsePagination } from '../utils/pagination.ts';
import {
  changePasswordSchema,
  loginSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerSchema,
  updateProfileSchema,
  verifyEmailConfirmSchema,
} from '../validators/auth.ts';
import {
  addCommentSchema,
  addEvidenceSchema,
  assignIncidentSchema,
  createIncidentSchema,
  transitionIncidentSchema,
} from '../validators/incident.ts';
import {
  configureIntegrationSchema,
  createWebhookEndpointSchema,
} from '../validators/integration.ts';
import {
  learningLabScenarioSchema,
  reflectQuerySchema,
  retainOutcomeSchema,
  runInvestigationSchema,
} from '../validators/investigation.ts';
import {
  acceptInvitationSchema,
  createOrganizationSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from '../validators/org.ts';
import {
  approveActionSchema,
  createActionProposalSchema,
  verifyRecoverySchema,
} from '../validators/remediation.ts';
import {
  createTargetSchema,
  createVerificationSchema,
  updateTargetSchema,
} from '../validators/target.ts';
import { buildOpenApiSpec } from './openapi.ts';

function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    expires: expiresAt,
    path: '/',
  });
}

export function createV1Router(): Router {
  const router = Router();

  // =========================================================================
  // SYSTEM HEALTH, READINESS & OPENAPI DOCS
  // =========================================================================
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'reliant-ai',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      environment: env.nodeEnv,
      configuration: getIntegrationReadiness(),
    });
  });

  router.get('/ready', async (_req: Request, res: Response, next) => {
    try {
      const withGuard = <T>(p: Promise<T>, fallback: T, ms = 5000): Promise<T> =>
        Promise.race([
          p.catch(() => fallback),
          new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
        ]);

      const [db, redis, hindsight, email] = await Promise.all([
        withGuard(checkDatabaseHealth(), { connected: false, configured: Boolean(env.databaseUrl), error: 'Database check timed out' }),
        withGuard(checkRedisHealth(), { configured: Boolean(env.redisUrl), connected: false, mode: 'postgres_fallback', error: 'Redis check timed out' }),
        withGuard(checkHindsightHealth(), { configured: Boolean(env.hindsightApiKey), connected: false, baseUrl: env.hindsightBaseUrl, error: 'Hindsight check timed out' }),
        withGuard(checkEmailHealth(), { configured: Boolean(env.smtpHost && env.smtpFrom), connected: false, error: 'Email check timed out' }),
      ]);
      let queueCounts: Record<string, number> | null = null;
      if (db.connected) {
        queueCounts = await getQueueHealth().catch(() => null);
      }

      const ready = db.connected;
      res.status(ready ? 200 : 503).json({
        ready,
        timestamp: new Date().toISOString(),
        checks: {
          database: db,
          redis,
          gemini: {
            configured: Boolean(env.geminiApiKey),
            model: env.geminiModel,
          },
          hindsight,
          email,
          worker: monitoringWorker.getStatus(),
          queue: queueCounts,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/system/test-gemini', requireAuth, async (_req: Request, res: Response, next) => {
    try {
      const result = await testGeminiConnection();
      res.status(result.connected ? 200 : 503).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/docs/openapi.json', (req: Request, res: Response) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    res.json(buildOpenApiSpec(origin));
  });

  // =========================================================================
  // AUTHENTICATION & ACCOUNT MANAGEMENT
  // =========================================================================
  router.post('/auth/register', authRateLimiter, validateBody(registerSchema), async (req, res, next) => {
    try {
      const result = await registerUser({
        ...req.body,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
        correlationId: req.correlationId,
      });
      setSessionCookie(res, result.sessionToken, result.expiresAt);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', authRateLimiter, validateBody(loginSchema), async (req, res, next) => {
    try {
      const result = await loginUser({
        ...req.body,
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
        correlationId: req.correlationId,
      });
      setSessionCookie(res, result.sessionToken, result.expiresAt);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', requireAuth, async (req, res, next) => {
    try {
      await logoutSession(req.auth!.sessionId, req.auth!.userId, req.correlationId);
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/', httpOnly: true, secure: true, sameSite: 'none' });
      res.json({ loggedOut: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', requireAuth, async (req, res, next) => {
    try {
      const profile = await getCurrentUserProfile(req.auth!.userId, req.auth!.activeOrganizationId);
      res.json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/auth/me', requireAuth, validateBody(updateProfileSchema), async (req, res, next) => {
    try {
      const profile = await updateCurrentUserProfile(req.auth!.userId, req.auth!.sessionId, req.body);
      res.json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/auth/password-reset/request',
    authRateLimiter,
    validateBody(passwordResetRequestSchema),
    async (req, res, next) => {
      try {
        const result = await requestPasswordReset(req.body.email);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auth/password-reset/confirm',
    authRateLimiter,
    validateBody(passwordResetConfirmSchema),
    async (req, res, next) => {
      try {
        const result = await confirmPasswordReset(req.body.token, req.body.newPassword);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auth/verify-email/confirm',
    authRateLimiter,
    validateBody(verifyEmailConfirmSchema),
    async (req, res, next) => {
      try {
        const result = await confirmEmailVerification(req.body.token);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auth/change-password',
    apiRateLimiter,
    requireAuth,
    validateBody(changePasswordSchema),
    async (req, res, next) => {
      try {
        const result = await changePassword({
          userId: req.auth!.userId,
          sessionId: req.auth!.sessionId,
          currentPassword: req.body.currentPassword,
          newPassword: req.body.newPassword,
          correlationId: req.correlationId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/auth/sessions', apiRateLimiter, requireAuth, async (req, res, next) => {
    try {
      const items = await listUserSessions(req.auth!.userId, req.auth!.sessionId);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/auth/sessions/:sessionId', apiRateLimiter, requireAuth, async (req, res, next) => {
    try {
      const result = await revokeUserSession(req.auth!.userId, req.params.sessionId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // REAL-TIME EVENTS STREAM (SSE) & DASHBOARD SUMMARY
  // =========================================================================
  router.get(
    '/events/stream',
    requireAuth,
    requireOrgRole('viewer'),
    (req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const orgId = req.orgContext!.organizationId;
      const clientId = crypto.randomUUID();
      res.write(
        `event: connected\ndata: ${JSON.stringify({
          type: 'connected',
          organizationId: orgId,
          timestamp: new Date().toISOString(),
          data: { clientId },
        })}\n\n`
      );

      const unregister = registerSseClient({
        id: clientId,
        userId: req.auth!.userId,
        organizationId: orgId,
        res,
      });

      const keepalive = setInterval(() => {
        try {
          res.write(`: keepalive ${Date.now()}\n\n`);
        } catch {
          clearInterval(keepalive);
          unregister();
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepalive);
        unregister();
      });
    }
  );

  router.get(
    '/dashboard/summary',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const days = Number.parseInt(String(req.query.days || '7'), 10);
        const summary = await getDashboardSummary(
          req.orgContext!.organizationId,
          Number.isFinite(days) ? days : 7
        );
        res.json({
          ...summary,
          readiness: getIntegrationReadiness(),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // ORGANIZATIONS, MEMBERSHIPS & INVITATIONS
  // =========================================================================
  router.get('/organizations', apiRateLimiter, requireAuth, async (req, res, next) => {
    try {
      const orgs = await listUserOrganizations(req.auth!.userId);
      res.json({ items: orgs });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/organizations',
    apiRateLimiter,
    requireAuth,
    validateBody(createOrganizationSchema),
    async (req, res, next) => {
      try {
        const org = await createOrganization({
          ...req.body,
          userId: req.auth!.userId,
          sessionId: req.auth!.sessionId,
          correlationId: req.correlationId,
        });
        res.status(201).json(org);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/organizations/invitations/accept',
    apiRateLimiter,
    requireAuth,
    validateBody(acceptInvitationSchema),
    async (req, res, next) => {
      try {
        const result = await acceptInvitation({
          token: req.body.token,
          userId: req.auth!.userId,
          userEmail: req.auth!.email,
          correlationId: req.correlationId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/organizations/:orgId/members',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const members = await listOrganizationMembers(req.orgContext!.organizationId);
        res.json({ items: members });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/organizations/:orgId/invitations',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const invitations = await listOrganizationInvitations(req.orgContext!.organizationId);
        res.json({ items: invitations });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/organizations/:orgId/invitations',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    validateBody(inviteMemberSchema),
    async (req, res, next) => {
      try {
        const result = await inviteOrganizationMember({
          organizationId: req.orgContext!.organizationId,
          organizationName: req.orgContext!.organizationName,
          invitedByUserId: req.auth!.userId,
          email: req.body.email,
          role: req.body.role,
          correlationId: req.correlationId,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/organizations/:orgId/members/:memberId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    validateBody(updateMemberRoleSchema),
    async (req, res, next) => {
      try {
        const result = await updateMemberRole({
          organizationId: req.orgContext!.organizationId,
          memberId: req.params.memberId,
          newRole: req.body.role,
          actorUserId: req.auth!.userId,
          actorRole: req.orgContext!.role,
          correlationId: req.correlationId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/organizations/:orgId/members/:memberId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const result = await removeMember({
          organizationId: req.orgContext!.organizationId,
          memberId: req.params.memberId,
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/organizations/:orgId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const org = await getOrganizationDetails(req.orgContext!.organizationId);
        res.json(org);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/organizations/:orgId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    validateBody(updateOrganizationSchema),
    async (req, res, next) => {
      try {
        const updated = await updateOrganizationSettings({
          organizationId: req.orgContext!.organizationId,
          actorUserId: req.auth!.userId,
          name: req.body.name,
          settings: req.body.settings,
          correlationId: req.correlationId,
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // MONITORED TARGETS & DOMAIN OWNERSHIP VERIFICATION
  // =========================================================================
  router.get(
    '/targets',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const enabled =
          req.query.enabled === 'true' ? true : req.query.enabled === 'false' ? false : undefined;
        const data = await listTargets(req.orgContext!.organizationId, {
          limit: pagination.limit,
          offset: pagination.offset,
          environment: typeof req.query.environment === 'string' ? req.query.environment : undefined,
          healthState: typeof req.query.healthState === 'string' ? req.query.healthState : undefined,
          enabled,
        });
        res.json(buildPaginatedResponse(data.items, data.total, pagination));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/targets',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(createTargetSchema),
    async (req, res, next) => {
      try {
        const target = await createTarget({
          ...req.body,
          organizationId: req.orgContext!.organizationId,
          userId: req.auth!.userId,
          correlationId: req.correlationId,
        });
        res.status(201).json(target);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/targets/:targetId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const target = await getTargetById(req.orgContext!.organizationId, req.params.targetId);
        res.json(target);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/targets/:targetId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(updateTargetSchema),
    async (req, res, next) => {
      try {
        const target = await updateTarget(
          req.orgContext!.organizationId,
          req.params.targetId,
          req.auth!.userId,
          req.body,
          req.correlationId
        );
        res.json(target);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/targets/:targetId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    async (req, res, next) => {
      try {
        const result = await deleteTarget(
          req.orgContext!.organizationId,
          req.params.targetId,
          req.auth!.userId,
          req.correlationId
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/targets/:targetId/test-connection',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    async (req, res, next) => {
      try {
        const result = await runTargetCheckAndPersist(
          req.orgContext!.organizationId,
          req.params.targetId,
          { triggerIncidentLifecycle: false }
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/targets/:targetId/checks',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const data = await listTargetChecks(
          req.orgContext!.organizationId,
          req.params.targetId,
          pagination.limit,
          pagination.offset
        );
        res.json(buildPaginatedResponse(data.items, data.total, pagination));
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/targets/:targetId/verifications',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const items = await listOwnershipVerifications(
          req.orgContext!.organizationId,
          req.params.targetId
        );
        res.json({ items });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/targets/:targetId/verifications',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(createVerificationSchema),
    async (req, res, next) => {
      try {
        const result = await initiateOwnershipVerification({
          organizationId: req.orgContext!.organizationId,
          targetId: req.params.targetId,
          userId: req.auth!.userId,
          method: req.body.method,
          correlationId: req.correlationId,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/targets/:targetId/verifications/:verificationId/verify',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    async (req, res, next) => {
      try {
        const result = await verifyOwnershipChallenge({
          organizationId: req.orgContext!.organizationId,
          targetId: req.params.targetId,
          verificationId: req.params.verificationId,
          userId: req.auth!.userId,
          correlationId: req.correlationId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // INCIDENTS & LIFECYCLE
  // =========================================================================
  router.get(
    '/incidents',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const data = await listIncidents(req.orgContext!.organizationId, {
          limit: pagination.limit,
          offset: pagination.offset,
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
          severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
          source: typeof req.query.source === 'string' ? req.query.source : undefined,
          targetId: typeof req.query.targetId === 'string' ? req.query.targetId : undefined,
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
          dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
          sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined,
          sortOrder: typeof req.query.sortOrder === 'string' ? req.query.sortOrder : undefined,
        });
        res.json(buildPaginatedResponse(data.items, data.total, pagination));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(createIncidentSchema),
    async (req, res, next) => {
      try {
        const idempKey = req.header('idempotency-key');
        const result = await createIncident({
          organizationId: req.orgContext!.organizationId,
          targetId: req.body.targetId,
          title: req.body.title,
          description: req.body.description,
          severity: req.body.severity,
          source: req.body.source,
          relatedIncidentId: req.body.relatedIncidentId,
          createdByUserId: req.auth!.userId,
          dedupFingerprint: idempKey ? `idemp:${idempKey}` : null,
          evidence: req.body.evidence,
          correlationId: req.correlationId,
        });
        res.status(result.deduplicated ? 200 : 201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/incidents/:incidentId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const detail = await getIncidentDetail(req.orgContext!.organizationId, req.params.incidentId);
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/transition',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(transitionIncidentSchema),
    async (req, res, next) => {
      try {
        const updated = await transitionIncidentStatus({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          toStatus: req.body.status,
          userId: req.auth!.userId,
          comment: req.body.comment,
          rootCauseHypothesis: req.body.rootCauseHypothesis,
          resolutionSummary: req.body.resolutionSummary,
          correlationId: req.correlationId,
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/assign',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(assignIncidentSchema),
    async (req, res, next) => {
      try {
        const updated = await assignIncident({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          assignedTo: req.body.assignedTo,
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/comments',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(addCommentSchema),
    async (req, res, next) => {
      try {
        const comment = await addIncidentComment({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          userId: req.auth!.userId,
          body: req.body.body,
        });
        res.status(201).json(comment);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/evidence',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(addEvidenceSchema),
    async (req, res, next) => {
      try {
        const ev = await addIncidentEvidence({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          userId: req.auth!.userId,
          ...req.body,
        });
        res.status(201).json(ev);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // GEMINI INVESTIGATIONS
  // =========================================================================
  router.get(
    '/incidents/:incidentId/investigations',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const items = await listIncidentInvestigations(
          req.orgContext!.organizationId,
          req.params.incidentId
        );
        res.json({ items });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/investigations',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(runInvestigationSchema),
    async (req, res, next) => {
      try {
        const result = await runIncidentInvestigation({
          organizationId: req.orgContext!.organizationId,
          organizationName: req.orgContext!.organizationName,
          hindsightBankId: req.orgContext!.hindsightBankId,
          incidentId: req.params.incidentId,
          userId: req.auth!.userId,
          allowWithoutMemory: req.body.allowWithoutMemory,
          skipRecall: req.body.skipRecall,
          additionalContext: req.body.additionalContext,
          correlationId: req.correlationId,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/incidents/:incidentId/investigations/compare',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const vA = Number.parseInt(String(req.query.vA || ''), 10);
        const vB = Number.parseInt(String(req.query.vB || ''), 10);
        if (!Number.isFinite(vA) || !Number.isFinite(vB)) {
          throw badRequest('Query parameters vA and vB must be integer version numbers');
        }
        const comparison = await compareInvestigations(
          req.orgContext!.organizationId,
          req.params.incidentId,
          vA,
          vB
        );
        res.json(comparison);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // HINDSIGHT LONG-TERM MEMORY OPERATIONS
  // =========================================================================
  router.get(
    '/hindsight/status',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const health = await checkHindsightHealth();
        res.json({
          ...health,
          organizationBankId: req.orgContext!.hindsightBankId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/hindsight/reflect',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(reflectQuerySchema),
    async (req, res, next) => {
      try {
        const result = await reflectWithHindsight({
          organizationId: req.orgContext!.organizationId,
          organizationName: req.orgContext!.organizationName,
          bankId: req.orgContext!.hindsightBankId,
          incidentId: req.body.incidentId,
          queryText: req.body.query,
          budget: req.body.budget,
          userId: req.auth!.userId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/hindsight/operations',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const data = await listHindsightOperations(
          req.orgContext!.organizationId,
          pagination.limit,
          pagination.offset
        );
        res.json(buildPaginatedResponse(data.items, data.total, pagination));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/hindsight/incidents/:incidentId/retain',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(retainOutcomeSchema),
    async (req, res, next) => {
      try {
        const result = await retainVerifiedIncidentOutcome({
          organizationId: req.orgContext!.organizationId,
          organizationName: req.orgContext!.organizationName,
          bankId: req.orgContext!.hindsightBankId,
          incidentId: req.params.incidentId,
          userId: req.auth!.userId,
          ...req.body,
          correlationId: req.correlationId,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/hindsight/memories',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const data = await listHindsightMemories(
          req.orgContext!.organizationId,
          req.orgContext!.organizationName,
          req.orgContext!.hindsightBankId,
          {
            limit: pagination.limit,
            offset: pagination.offset,
            q: typeof req.query.q === 'string' ? req.query.q : undefined,
            type: typeof req.query.type === 'string' ? req.query.type : undefined,
          }
        );
        res.json(data);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/incidents/:incidentId/hindsight-context',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const data = await getIncidentHindsightContext(
          req.orgContext!.organizationId,
          req.params.incidentId
        );
        res.json(data);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // MEMORY LEARNING LAB (ISOLATED "RELIANT DEMO" SANDBOX)
  // =========================================================================
  router.post('/learning-lab/initialize', apiRateLimiter, requireAuth, async (req, res, next) => {
    try {
      const result = await initializeLearningLab(req.auth!.userId, req.auth!.sessionId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/learning-lab/scenarios',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(learningLabScenarioSchema),
    async (req, res, next) => {
      try {
        const result = await createLearningLabScenario({
          organizationId: req.orgContext!.organizationId,
          userId: req.auth!.userId,
          scenarioKey: req.body.scenarioKey,
          relatedIncidentId: req.body.relatedIncidentId,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/learning-lab/reset',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('owner'),
    async (req, res, next) => {
      try {
        const result = await resetLearningLab(req.orgContext!.organizationId, req.auth!.userId);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/learning-lab/incidents/:incidentId/compare',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    async (req, res, next) => {
      try {
        const result = await runLearningLabComparison({
          organizationId: req.orgContext!.organizationId,
          organizationName: req.orgContext!.organizationName,
          hindsightBankId: req.orgContext!.hindsightBankId,
          incidentId: req.params.incidentId,
          userId: req.auth!.userId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // RECOVERY & REMEDIATION
  // =========================================================================
  router.get('/remediation/catalog', apiRateLimiter, requireAuth, (_req, res) => {
    res.json({ items: getRemediationCatalog() });
  });

  router.post(
    '/incidents/:incidentId/actions',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(createActionProposalSchema),
    async (req, res, next) => {
      try {
        const action = await proposeRemediationAction({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          userId: req.auth!.userId,
          ...req.body,
        });
        res.status(201).json(action);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/actions/:actionId/approve',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(approveActionSchema),
    async (req, res, next) => {
      try {
        const updated = await approveOrRejectAction({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          actionId: req.params.actionId,
          decision: req.body.decision,
          comment: req.body.comment,
          actorUserId: req.auth!.userId,
          actorRole: req.orgContext!.role,
          correlationId: req.correlationId,
        });
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/actions/:actionId/execute',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    async (req, res, next) => {
      try {
        const execResult = await executeRemediationAction({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          actionId: req.params.actionId,
          actorUserId: req.auth!.userId,
          actorRole: req.orgContext!.role,
          correlationId: req.correlationId,
        });
        res.json(execResult);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/verify-recovery',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    validateBody(verifyRecoverySchema),
    async (req, res, next) => {
      try {
        const result = await verifyIncidentRecovery({
          organizationId: req.orgContext!.organizationId,
          incidentId: req.params.incidentId,
          userId: req.auth!.userId,
          ...req.body,
          correlationId: req.correlationId,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/incidents/:incidentId/executions/:executionId/refresh-pr',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    async (req, res, next) => {
      try {
        const updated = await refreshGitHubPrExecutionStatus(
          req.orgContext!.organizationId,
          req.params.incidentId,
          req.params.executionId
        );
        res.json(updated);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // NOTIFICATIONS
  // =========================================================================
  router.get(
    '/notifications',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const data = await listNotifications(req.orgContext!.organizationId, req.auth!.userId, {
          limit: pagination.limit,
          offset: pagination.offset,
          unreadOnly: req.query.unreadOnly === 'true',
        });
        res.json(buildPaginatedResponse(data.items, data.total, pagination));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/notifications/:notificationId/read',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const updated = await markNotificationRead(
          req.orgContext!.organizationId,
          req.auth!.userId,
          req.params.notificationId
        );
        res.json({ updated });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/notifications/:notificationId/retry',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('engineer'),
    async (req, res, next) => {
      try {
        const result = await retryFailedNotification(
          req.orgContext!.organizationId,
          req.params.notificationId
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/notifications/preferences',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const items = await listNotificationPreferences(
          req.orgContext!.organizationId,
          req.auth!.userId
        );
        res.json({ items });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/notifications/preferences',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const { channel, eventType, enabled } = req.body as {
          channel?: 'in_app' | 'email' | 'webhook';
          eventType?: string;
          enabled?: boolean;
        };
        if (!channel || !eventType || typeof enabled !== 'boolean') {
          throw badRequest('channel, eventType, and boolean enabled are required');
        }
        const pref = await upsertNotificationPreference({
          organizationId: req.orgContext!.organizationId,
          userId: req.auth!.userId,
          channel,
          eventType,
          enabled,
        });
        res.json(pref);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // ANALYTICS
  // =========================================================================
  router.get(
    '/analytics/overview',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const days = Number.parseInt(String(req.query.days || '30'), 10);
        const analytics = await getOrganizationAnalytics(
          req.orgContext!.organizationId,
          Number.isFinite(days) ? days : 30
        );
        res.json(analytics);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/analytics/export',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('viewer'),
    async (req, res, next) => {
      try {
        const days = Number.parseInt(String(req.query.days || '30'), 10);
        const format = req.query.format === 'csv' ? 'csv' : 'json';
        const analytics = await getOrganizationAnalytics(
          req.orgContext!.organizationId,
          Number.isFinite(days) ? days : 30
        );
        if (format === 'csv') {
          const csv = exportOrganizationAnalyticsCsv(analytics);
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="reliant-analytics-${analytics.windowDays}d.csv"`);
          res.send(csv);
          return;
        }
        res.setHeader('Content-Disposition', `attachment; filename="reliant-analytics-${analytics.windowDays}d.json"`);
        res.json(analytics);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // INTEGRATIONS & WEBHOOK INGESTION
  // =========================================================================
  router.get(
    '/integrations',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const items = await listIntegrations(req.orgContext!.organizationId);
        res.json({ items, readiness: getIntegrationReadiness() });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/integrations',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    validateBody(configureIntegrationSchema),
    async (req, res, next) => {
      try {
        const item = await upsertIntegration({
          organizationId: req.orgContext!.organizationId,
          userId: req.auth!.userId,
          correlationId: req.correlationId,
          ...req.body,
        });
        res.status(201).json(item);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/integrations/:integrationId',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const result = await deleteIntegration(
          req.orgContext!.organizationId,
          req.params.integrationId,
          req.auth!.userId,
          req.correlationId
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/integrations/:integrationId/test',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const result = await testIntegrationConnection(
          req.orgContext!.organizationId,
          req.params.integrationId
        );
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/integrations/github/oauth/start',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const result = await initiateGitHubOAuth({
          organizationId: req.orgContext!.organizationId,
          userId: req.auth!.userId,
          redirectPath: typeof req.query.redirectPath === 'string' ? req.query.redirectPath : '/app/integrations',
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/integrations/github/oauth/callback', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const errParam = typeof req.query.error === 'string' ? req.query.error : '';
    const safeJson = (val: unknown) => JSON.stringify(val).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

    if (errParam || !code || !state) {
      return res.status(400).send(
        `<!doctype html><html><body><script>
          if (window.opener) {
            window.opener.postMessage({ type: 'reliant:github-oauth', success: false, error: ${safeJson(errParam || 'Missing authorization code or state')} }, window.location.origin);
            window.close();
          } else {
            window.location.href = '/app/integrations';
          }
        </script><p>GitHub OAuth failed or was cancelled. You can close this window.</p></body></html>`
      );
    }

    try {
      const done = await completeGitHubOAuth({ code, state });
      return res.send(
        `<!doctype html><html><body><script>
          if (window.opener) {
            window.opener.postMessage({ type: 'reliant:github-oauth', success: true, login: ${safeJson(done.viewerLogin)} }, window.location.origin);
            window.close();
          } else {
            window.location.href = '/app/integrations';
          }
        </script><p>Connected GitHub account @${done.viewerLogin.replace(/[<>&"']/g, '')}. You can close this window.</p></body></html>`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub OAuth callback failed';
      return res.status(400).send(
        `<!doctype html><html><body><script>
          if (window.opener) {
            window.opener.postMessage({ type: 'reliant:github-oauth', success: false, error: ${safeJson(msg)} }, window.location.origin);
            window.close();
          } else {
            window.location.href = '/app/integrations';
          }
        </script><p>${msg.replace(/[<>&"']/g, '')}</p></body></html>`
      );
    }
  });

  router.get(
    '/integrations/github/repositories',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const result = await getOrganizationGitHubRepositories(req.orgContext!.organizationId);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/webhooks/endpoints',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const items = await listWebhookEndpoints(req.orgContext!.organizationId);
        res.json({ items });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/webhooks/endpoints',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    validateBody(createWebhookEndpointSchema),
    async (req, res, next) => {
      try {
        const result = await createWebhookEndpoint({
          organizationId: req.orgContext!.organizationId,
          userId: req.auth!.userId,
          correlationId: req.correlationId,
          ...req.body,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/webhooks/deliveries',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const data = await listWebhookDeliveries(
          req.orgContext!.organizationId,
          pagination.limit,
          pagination.offset
        );
        res.json(buildPaginatedResponse(data.items, data.total, pagination));
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/webhooks/ingest/:endpointId',
    webhookRateLimiter,
    async (req, res, next) => {
      try {
        const rawBody = (req as Request & { rawBody?: Buffer }).rawBody || Buffer.from(JSON.stringify(req.body || {}));
        const result = await ingestWebhookIncident({
          endpointId: req.params.endpointId,
          rawBody,
          parsedBody: req.body,
          signatureHeader: req.header('x-reliant-signature'),
          timestampHeader: req.header('x-reliant-timestamp'),
          deliveryIdHeader: req.header('x-reliant-delivery'),
          correlationId: req.correlationId,
        });
        res.status(result.deduplicated ? 200 : 201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // AUDIT LOGS
  // =========================================================================
  router.get(
    '/audit-logs',
    apiRateLimiter,
    requireAuth,
    requireOrgRole('admin'),
    async (req, res, next) => {
      try {
        const pagination = parsePagination(req.query as Record<string, unknown>);
        const data = await listAuditLogs(req.orgContext!.organizationId, {
          limit: pagination.limit,
          offset: pagination.offset,
          action: typeof req.query.action === 'string' ? req.query.action : undefined,
          resourceType: typeof req.query.resourceType === 'string' ? req.query.resourceType : undefined,
        });
        res.json(buildPaginatedResponse(data.items, data.total, pagination));
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

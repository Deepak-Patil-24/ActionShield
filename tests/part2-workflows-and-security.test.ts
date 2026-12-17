import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Response } from 'express';
import request from 'supertest';
import { createApp } from '../server/src/app.ts';
import * as poolModule from '../server/src/database/pool.ts';
import * as learningLabService from '../server/src/services/learningLabService.ts';
import * as hindsightMemoryService from '../server/src/services/hindsightMemoryService.ts';
import { exportOrganizationAnalyticsCsv } from '../server/src/services/analyticsService.ts';
import { createIsolatedFixPullRequest } from '../server/src/integrations/github.ts';
import { emitOrgEvent, registerSseClient, getRealtimeClientCount } from '../server/src/services/realtimeService.ts';
import { safeFetch } from '../server/src/services/ssrfService.ts';
import { verifyWebhookSignatureAndTimestamp } from '../server/src/services/webhookService.ts';
import { encryptSecret, hmacSha256Hex } from '../server/src/utils/crypto.ts';
import { env } from '../server/src/config/env.ts';

const mutableEnv = env as unknown as {
  hindsightApiKey: string;
  hindsightBaseUrl: string;
  encryptionKey: string;
};

describe('Part 2 workflows, security controls, and memory guardrails', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('Learning Lab demo isolation', () => {
    it('blocks scenario creation inside non-demo production organizations with 403 DEMO_ORG_REQUIRED', async () => {
      vi.spyOn(poolModule, 'query').mockResolvedValueOnce({
        rows: [{ id: 'org-prod-1', is_demo: false, name: 'Acme Production' }],
        rowCount: 1,
      } as never);

      await expect(
        learningLabService.createLearningLabScenario({
          organizationId: 'org-prod-1',
          userId: 'user-1',
          scenarioKey: 'shopflow_incident_1',
        })
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'DEMO_ORG_REQUIRED',
      });
    });

    it('blocks Learning Lab reset inside non-demo organizations with 403 DEMO_ORG_REQUIRED', async () => {
      vi.spyOn(poolModule, 'query').mockResolvedValueOnce({
        rows: [{ id: 'org-prod-1', is_demo: false, hindsight_bank_id: 'reliant_org_prod' }],
        rowCount: 1,
      } as never);

      await expect(learningLabService.resetLearningLab('org-prod-1', 'user-1')).rejects.toMatchObject({
        statusCode: 403,
        code: 'DEMO_ORG_REQUIRED',
      });
    });
  });

  describe('Analytics CSV export', () => {
    it('formats KPI metrics, MTTA/MTTR, Hindsight counts, and CSV escaping properly', () => {
      const csv = exportOrganizationAnalyticsCsv({
        windowDays: 30,
        incidents: {
          total: 4,
          open: 1,
          resolved: 3,
          bySeverity: [{ severity: 'critical', count: 2 }],
          byStatus: [{ status: 'resolved', count: 3 }],
          trend: [{ day: '2026-12-01', count: 2 }],
        },
        timings: {
          meanTimeToAcknowledgeSeconds: 45.2,
          meanTimeToResolveSeconds: 312.8,
          note: 'Computed from real timestamps',
        },
        monitoring: {
          totalChecks: 120,
          successfulChecks: 118,
          availabilityPercent: 98.33,
          averageResponseTimeMs: 142.5,
          responseTimeTrend: [{ day: '2026-12-01', averageResponseTimeMs: 142.5, checks: 120 }],
        },
        remediation: {
          realExecutions: 2,
          verifiedSuccesses: 2,
          verifiedSuccessRatePercent: 100,
          simulatedExecutions: 1,
        },
        hindsight: {
          recallOperations: 5,
          reflectOperations: 2,
          retainOperations: 3,
          memoryAssistedInvestigations: 4,
          memoriesReused: 6,
        },
        formulas: {
          meanTimeToAcknowledgeSeconds: 'avg ack',
          meanTimeToResolveSeconds: 'avg resolve',
          availabilityPercent: 'ok / total',
          verifiedSuccessRatePercent: 'verified / real',
        },
        repeatedRootCauses: [
          {
            rootCause: 'PgBouncer pool saturation, "idle in transaction"',
            occurrences: 2,
          },
        ],
      });

      expect(csv).toContain('section,metric,value,detail');
      expect(csv).toContain('incidents,total,4,All persisted incidents');
      expect(csv).toContain('timings,mtta_seconds,45.2,Computed from real timestamps');
      expect(csv).toContain('monitoring,availability_percent,98.33');
      expect(csv).toContain('hindsight,memories_reused,6');
      expect(csv).toContain('"PgBouncer pool saturation, ""idle in transaction"""');
    });
  });

  describe('GitHub isolated remediation PR safety checks', () => {
    it('refuses protected target branches such as main, master, and production', async () => {
      for (const protectedBranch of ['main', 'master', 'production', 'prod']) {
        await expect(
          createIsolatedFixPullRequest({
            token: 'ghp_test_token',
            owner: 'acme',
            repo: 'checkout-api',
            baseBranch: 'main',
            headBranch: protectedBranch,
            title: 'Fix PgBouncer pool timeout',
            body: 'Proposed config fix',
          })
        ).rejects.toMatchObject({
          statusCode: 400,
          code: 'PROTECTED_BRANCH_BLOCKED',
        });
      }
    });

    it('rejects malformed branch names and path traversal file paths before network calls', async () => {
      await expect(
        createIsolatedFixPullRequest({
          token: 'ghp_test_token',
          owner: 'acme',
          repo: 'checkout-api',
          baseBranch: 'main',
          headBranch: 'fix/../main',
          title: 'Fix attempt',
          body: 'Body',
        })
      ).rejects.toMatchObject({
        statusCode: 400,
        code: 'INVALID_BRANCH_NAME',
      });

      await expect(
        createIsolatedFixPullRequest({
          token: 'ghp_test_token',
          owner: 'acme',
          repo: 'checkout-api',
          baseBranch: 'main',
          headBranch: 'reliant/fix-pool-1',
          title: 'Fix attempt',
          body: 'Body',
          filePath: '../../etc/passwd',
        })
      ).rejects.toMatchObject({
        statusCode: 400,
        code: 'INVALID_FILE_PATH',
      });
    });
  });

  describe('Hindsight Memory Quality Rules', () => {
    it('requires explicit user confirmation before retaining memory', async () => {
      await expect(
        hindsightMemoryService.retainVerifiedIncidentOutcome({
          organizationId: 'org-1',
          organizationName: 'Acme',
          bankId: 'reliant_org_1',
          incidentId: 'inc-1',
          userId: 'user-1',
          confirmedByUser: false,
          rootCauseVerified: true,
          rootCauseSummary: 'PgBouncer max_client_conn exhausted',
          verificationMethod: 'Target check HTTP 200',
          actualOutcome: 'resolved_verified',
        })
      ).rejects.toMatchObject({
        statusCode: 400,
        code: 'CONFIRMATION_REQUIRED',
      });
    });

    it('rejects retain cleanly when Hindsight is not configured', async () => {
      const origKey = mutableEnv.hindsightApiKey;
      try {
        mutableEnv.hindsightApiKey = '';
        await expect(
          hindsightMemoryService.retainVerifiedIncidentOutcome({
            organizationId: 'org-1',
            organizationName: 'Acme',
            bankId: 'reliant_org_1',
            incidentId: 'inc-1',
            userId: 'user-1',
            confirmedByUser: true,
            rootCauseVerified: true,
            rootCauseSummary: 'PgBouncer max_client_conn exhausted',
            verificationMethod: 'Target check HTTP 200',
            actualOutcome: 'resolved_verified',
          })
        ).rejects.toMatchObject({
          statusCode: 503,
          code: 'HINDSIGHT_NOT_CONFIGURED',
        });
      } finally {
        mutableEnv.hindsightApiKey = origKey;
      }
    });

    it('blocks resolved_verified memory retention if incident is not resolved or lacks passing recovery verification', async () => {
      const origKey = mutableEnv.hindsightApiKey;
      const origUrl = mutableEnv.hindsightBaseUrl;
      try {
        mutableEnv.hindsightApiKey = 'hs_test_key';
        mutableEnv.hindsightBaseUrl = 'https://api.hindsight.ai';

        // Case 1: Incident still open -> UNVERIFIED_OUTCOME_BLOCKED
        vi.spyOn(poolModule, 'query').mockResolvedValueOnce({
          rows: [
            {
              id: 'inc-1',
              title: 'API Down',
              description: '500 errors',
              severity: 'critical',
              status: 'investigating',
              source: 'monitor',
              first_detected_at: new Date(),
              resolved_at: null,
              target_name: 'API',
              target_type: 'https',
              environment: 'production',
            },
          ],
          rowCount: 1,
        } as never);

        await expect(
          hindsightMemoryService.retainVerifiedIncidentOutcome({
            organizationId: 'org-1',
            organizationName: 'Acme',
            bankId: 'reliant_org_1',
            incidentId: 'inc-1',
            userId: 'user-1',
            confirmedByUser: true,
            rootCauseVerified: true,
            rootCauseSummary: 'Pool saturation',
            verificationMethod: 'Manual check',
            actualOutcome: 'resolved_verified',
          })
        ).rejects.toMatchObject({
          statusCode: 400,
          code: 'UNVERIFIED_OUTCOME_BLOCKED',
        });

        // Case 2: Incident marked resolved, but no passing recovery_verifications -> RECOVERY_VERIFICATION_REQUIRED
        vi.spyOn(poolModule, 'query')
          .mockResolvedValueOnce({
            rows: [
              {
                id: 'inc-1',
                title: 'API Down',
                description: '500 errors',
                severity: 'critical',
                status: 'resolved',
                source: 'monitor',
                first_detected_at: new Date(),
                resolved_at: new Date(),
                target_name: 'API',
                target_type: 'https',
                environment: 'production',
              },
            ],
            rowCount: 1,
          } as never)
          .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

        await expect(
          hindsightMemoryService.retainVerifiedIncidentOutcome({
            organizationId: 'org-1',
            organizationName: 'Acme',
            bankId: 'reliant_org_1',
            incidentId: 'inc-1',
            userId: 'user-1',
            confirmedByUser: true,
            rootCauseVerified: true,
            rootCauseSummary: 'Pool saturation',
            verificationMethod: 'Manual check',
            actualOutcome: 'resolved_verified',
          })
        ).rejects.toMatchObject({
          statusCode: 400,
          code: 'RECOVERY_VERIFICATION_REQUIRED',
        });
      } finally {
        mutableEnv.hindsightApiKey = origKey;
        mutableEnv.hindsightBaseUrl = origUrl;
      }
    });
  });

  describe('Realtime SSE tenant isolation', () => {
    it('delivers organization events only to SSE clients of that organization', () => {
      const writesOrgA: string[] = [];
      const writesOrgB: string[] = [];

      const unsubA = registerSseClient({
        id: 'client-a',
        userId: 'user-a',
        organizationId: 'org-a',
        res: { write: (chunk: string) => writesOrgA.push(chunk) } as unknown as Response,
      });
      const unsubB = registerSseClient({
        id: 'client-b',
        userId: 'user-b',
        organizationId: 'org-b',
        res: { write: (chunk: string) => writesOrgB.push(chunk) } as unknown as Response,
      });

      try {
        expect(getRealtimeClientCount('org-a')).toBeGreaterThanOrEqual(1);
        emitOrgEvent('org-a', 'incident.created', { incidentId: 'inc-a-1' });
        expect(writesOrgA.length).toBe(1);
        expect(writesOrgA[0]).toContain('inc-a-1');
        expect(writesOrgB.length).toBe(0);
      } finally {
        unsubA();
        unsubB();
      }
    });
  });

  describe('HTTP failure modes & SSRF outbound webhook protection', () => {
    it('rejects unauthenticated SSE stream and Learning Lab endpoints with 401', async () => {
      const app = createApp();
      const sseRes = await request(app).get('/api/v1/events/stream');
      expect(sseRes.status).toBe(401);

      const labRes = await request(app).post('/api/v1/learning-lab/initialize').send({});
      expect(labRes.status).toBe(401);
    });

    it('enforces HMAC signature and timestamp replay window on inbound webhooks', async () => {
      const secret = 'whsec_test_signing_secret_12345';
      const nowSec = Math.floor(Date.now() / 1000);
      const staleSec = nowSec - 600;
      const bodyStr = JSON.stringify({ event: 'alert' });

      const validSig = `sha256=${hmacSha256Hex(secret, `${nowSec}.${bodyStr}`)}`;
      expect(
        verifyWebhookSignatureAndTimestamp({
          secret,
          rawBody: bodyStr,
          signatureHeader: validSig,
          timestampHeader: String(nowSec),
          nowMs: nowSec * 1000,
        }).valid
      ).toBe(true);

      const staleSig = `sha256=${hmacSha256Hex(secret, `${staleSec}.${bodyStr}`)}`;
      expect(
        verifyWebhookSignatureAndTimestamp({
          secret,
          rawBody: bodyStr,
          signatureHeader: staleSig,
          timestampHeader: String(staleSec),
          nowMs: nowSec * 1000,
        })
      ).toMatchObject({ valid: false, reason: expect.stringMatching(/expired/i) });

      const origEnc = mutableEnv.encryptionKey;
      try {
        mutableEnv.encryptionKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        const encrypted = encryptSecret(secret);
        vi.spyOn(poolModule, 'query').mockImplementation(async (sql: string) => {
          if (sql.includes('FROM webhook_endpoints')) {
            return {
              rows: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  organization_id: 'org-1',
                  secret_encrypted: encrypted,
                  enabled: true,
                  target_id: null,
                  name: 'Datadog Alert Hook',
                },
              ],
              rowCount: 1,
            } as never;
          }
          return { rows: [], rowCount: 0 } as never;
        });

        const app = createApp();
        const res = await request(app)
          .post('/api/v1/webhooks/ingest/11111111-1111-4111-8111-111111111111')
          .set('X-Reliant-Timestamp', String(nowSec))
          .set('X-Reliant-Signature', 'sha256=00000000000000000000000000000000')
          .send({ event: 'alert' });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');
      } finally {
        mutableEnv.encryptionKey = origEnc;
      }
    });

    it('blocks outbound POST safeFetch to metadata and loopback destinations before opening a socket', async () => {
      await expect(
        safeFetch('http://169.254.169.254/latest/meta-data/', {
          method: 'POST',
          body: '{"test":true}',
          maxRedirects: 0,
        })
      ).rejects.toThrow(/restricted network range/);

      await expect(
        safeFetch('http://127.0.0.1:8080/webhook', {
          method: 'POST',
          body: '{"test":true}',
          maxRedirects: 0,
        })
      ).rejects.toThrow(/restricted network range/);
    });
  });

  describe('Optional live integration smoke checks (runs only when DATABASE_URL is configured)', () => {
    const hasDb = Boolean(process.env.DATABASE_URL);
    it.skipIf(!hasDb)('verifies live PostgreSQL readiness via /api/v1/ready', async () => {
      const app = createApp();
      const res = await request(app).get('/api/v1/ready');
      expect(res.status).toBe(200);
      expect(res.body.checks.database.connected).toBe(true);
    });
  });
});

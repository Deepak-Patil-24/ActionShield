import { describe, expect, it, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/src/app.ts';
import * as poolModule from '../server/src/database/pool.ts';
import { hasMinimumRole } from '../server/src/middleware/rbac.ts';
import { loadMigrationFiles } from '../server/src/database/migrator.ts';

describe('API health, schema validation, RBAC, and organization isolation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates migration SQL files exist and contain required normalized tables', () => {
    const migrations = loadMigrationFiles();
    expect(migrations.length).toBeGreaterThanOrEqual(1);
    const sql = migrations[0].sql;
    for (const table of [
      'users',
      'organizations',
      'organization_members',
      'monitored_targets',
      'ownership_verifications',
      'monitoring_checks',
      'monitoring_schedules',
      'incidents',
      'investigations',
      'hindsight_operations',
      'hindsight_memory_references',
      'recommended_actions',
      'remediation_executions',
      'recovery_verifications',
      'audit_logs',
      'background_jobs',
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });

  it('serves /api/v1/health and /api/v1/docs/openapi.json without leaking secrets', async () => {
    const app = createApp();
    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.service).toBe('reliant-ai');
    expect(healthRes.headers['x-correlation-id']).toBeTruthy();

    const bodyText = JSON.stringify(healthRes.body);
    expect(bodyText).not.toContain('GEMINI_API_KEY');
    expect(bodyText).not.toContain('AIza');

    const docsRes = await request(app).get('/api/v1/docs/openapi.json');
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.openapi).toBe('3.1.0');
  });

  it('rejects unauthenticated requests to protected endpoints with 401', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/incidents');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('blocks cross-organization access with 403 ORG_ACCESS_DENIED when user is not a member', async () => {
    const orgA = '11111111-1111-4111-8111-111111111111';
    const orgB = '22222222-2222-4222-8222-222222222222';
    const userId = '33333333-3333-4333-8333-333333333333';

    vi.spyOn(poolModule, 'query').mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM sessions s')) {
        return {
          rows: [
            {
              session_id: '44444444-4444-4444-8444-444444444444',
              user_id: userId,
              email: 'engineer@org-a.com',
              full_name: 'Alice Engineer',
              email_verified: true,
              is_active: true,
              active_organization_id: orgA,
            },
          ],
          rowCount: 1,
        } as never;
      }
      if (sql.includes('FROM organization_members om')) {
        const requestedOrg = params?.[0];
        if (requestedOrg === orgB) {
          // User is NOT a member of Org B
          return { rows: [], rowCount: 0 } as never;
        }
      }
      return { rows: [], rowCount: 0 } as never;
    });

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/incidents')
      .set('Authorization', 'Bearer test-session-token')
      .set('X-Organization-Id', orgB);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORG_ACCESS_DENIED');
  });

  it('enforces RBAC role hierarchy properly', () => {
    expect(hasMinimumRole('owner', 'admin')).toBe(true);
    expect(hasMinimumRole('admin', 'engineer')).toBe(true);
    expect(hasMinimumRole('engineer', 'viewer')).toBe(true);
    expect(hasMinimumRole('viewer', 'engineer')).toBe(false);
    expect(hasMinimumRole('engineer', 'admin')).toBe(false);
    expect(hasMinimumRole('admin', 'owner')).toBe(false);
  });
});

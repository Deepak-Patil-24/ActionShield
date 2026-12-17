import { env } from '../config/env.ts';
import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import {
  buildGitHubOAuthUrl,
  exchangeGitHubOAuthCode,
  fetchGitHubViewer,
  listGitHubRepositories,
  testGitHubConnection,
} from '../integrations/github.ts';
import { decryptSecret, encryptSecret, generateOpaqueToken, hashToken } from '../utils/crypto.ts';
import { badRequest, notFound, serviceUnavailable } from '../utils/errors.ts';
import { recordAuditLog } from './auditService.ts';
import { validateMonitorUrl } from './ssrfService.ts';

export async function upsertIntegration(input: {
  organizationId: string;
  userId: string;
  provider: 'github' | 'slack' | 'webhook_outbound' | 'smtp' | 'pagerduty';
  name: string;
  configPublic: Record<string, unknown>;
  credentials?: Record<string, string>;
  correlationId?: string;
}) {
  if (input.provider === 'webhook_outbound' && typeof input.configPublic.url === 'string') {
    await validateMonitorUrl(input.configPublic.url);
  }

  const encrypted = input.credentials ? encryptSecret(JSON.stringify(input.credentials)) : null;
  const status = encrypted || Object.keys(input.configPublic).length > 0 ? 'configured' : 'not_configured';

  const res = await query(
    `INSERT INTO integrations (
      organization_id, provider, name, status, config_public, credentials_encrypted, created_by
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
    ON CONFLICT (organization_id, provider, name)
    DO UPDATE SET
      status = EXCLUDED.status,
      config_public = EXCLUDED.config_public,
      credentials_encrypted = COALESCE(EXCLUDED.credentials_encrypted, integrations.credentials_encrypted),
      updated_at = NOW()
    RETURNING id, organization_id, provider, name, status, config_public, last_tested_at, last_error, created_at, updated_at`,
    [
      input.organizationId,
      input.provider,
      input.name,
      status,
      JSON.stringify(input.configPublic),
      encrypted,
      input.userId,
    ]
  );

  await recordAuditLog({
    organizationId: input.organizationId,
    actorUserId: input.userId,
    action: 'integration.configured',
    resourceType: 'integration',
    resourceId: res.rows[0].id,
    correlationId: input.correlationId,
    metadata: { provider: input.provider, name: input.name },
  });

  return res.rows[0];
}

export async function listIntegrations(organizationId: string) {
  const res = await query(
    `SELECT id, organization_id, provider, name, status, config_public, last_tested_at, last_error, created_at, updated_at
     FROM integrations
     WHERE organization_id = $1
     ORDER BY created_at DESC`,
    [organizationId]
  );
  return res.rows;
}

export async function deleteIntegration(
  organizationId: string,
  integrationId: string,
  userId: string,
  correlationId?: string
) {
  const res = await query<{ id: string; provider: string; name: string }>(
    'DELETE FROM integrations WHERE id = $1 AND organization_id = $2 RETURNING id, provider, name',
    [integrationId, organizationId]
  );
  if (res.rows.length === 0) {
    throw notFound('Integration not found');
  }

  await recordAuditLog({
    organizationId,
    actorUserId: userId,
    action: 'integration.disconnected',
    resourceType: 'integration',
    resourceId: integrationId,
    correlationId,
    metadata: { provider: res.rows[0].provider, name: res.rows[0].name },
  });

  return { deleted: true, id: integrationId };
}

export async function testIntegrationConnection(organizationId: string, integrationId: string) {
  const res = await query<{
    id: string;
    provider: string;
    config_public: Record<string, unknown>;
    credentials_encrypted: string | null;
  }>(
    'SELECT id, provider, config_public, credentials_encrypted FROM integrations WHERE id = $1 AND organization_id = $2',
    [integrationId, organizationId]
  );
  const integration = res.rows[0];
  if (!integration) throw notFound('Integration not found');

  try {
    let testDetails: Record<string, unknown> = {};
    if (integration.provider === 'github') {
      const creds = integration.credentials_encrypted
        ? (JSON.parse(decryptSecret(integration.credentials_encrypted)) as { token?: string })
        : {};
      const owner = String(integration.config_public.owner || '');
      const repo = String(integration.config_public.repo || '');
      if (!creds.token) {
        throw new Error('GitHub integration is missing access token');
      }
      if (owner && repo) {
        testDetails = await testGitHubConnection(creds.token, owner, repo);
      } else {
        const viewer = await fetchGitHubViewer(creds.token);
        testDetails = { connected: true, viewerLogin: viewer.login, note: 'Select an owner and repository to enable PR creation.' };
      }
    } else if (integration.provider === 'webhook_outbound') {
      const url = String(integration.config_public.url || '');
      await validateMonitorUrl(url);
      testDetails = { urlValidated: true };
    } else {
      throw new Error(`Provider '${integration.provider}' requires live credential verification when configured`);
    }

    await query(
      `UPDATE integrations SET status = 'connected', last_tested_at = NOW(), last_error = NULL, updated_at = NOW() WHERE id = $1`,
      [integration.id]
    );
    return { connected: true, details: testDetails };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await query(
      `UPDATE integrations SET status = 'error', last_tested_at = NOW(), last_error = $1, updated_at = NOW() WHERE id = $2`,
      [errMsg.slice(0, 1000), integration.id]
    );
    return { connected: false, error: errMsg };
  }
}

export async function initiateGitHubOAuth(input: {
  organizationId: string;
  userId: string;
  redirectPath?: string;
}) {
  const rawState = generateOpaqueToken(24);
  const stateHash = hashToken(rawState);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const callbackUrl = `${env.appUrl.replace(/\/$/, '')}/api/v1/integrations/github/oauth/callback`;
  const authorizationUrl = buildGitHubOAuthUrl(rawState, callbackUrl);

  await query(
    `INSERT INTO oauth_states (organization_id, user_id, provider, state_hash, redirect_path, expires_at)
     VALUES ($1, $2, 'github', $3, $4, $5)`,
    [input.organizationId, input.userId, stateHash, input.redirectPath || '/app/integrations', expiresAt]
  );

  return {
    authorizationUrl,
    callbackUrl,
  };
}

export async function completeGitHubOAuth(input: { code: string; state: string }) {
  const stateHash = hashToken(input.state);
  const callbackUrl = `${env.appUrl.replace(/\/$/, '')}/api/v1/integrations/github/oauth/callback`;

  const stateRow = await withTransaction(async (client) => {
    const res = await client.query<{
      id: string;
      organization_id: string;
      user_id: string;
      redirect_path: string;
    }>(
      `UPDATE oauth_states
       SET used_at = NOW()
       WHERE state_hash = $1 AND provider = 'github' AND used_at IS NULL AND expires_at > NOW()
       RETURNING id, organization_id, user_id, redirect_path`,
      [stateHash]
    );
    return res.rows[0];
  });

  if (!stateRow) {
    throw badRequest('Invalid or expired GitHub OAuth state', 'INVALID_OAUTH_STATE');
  }

  const accessToken = await exchangeGitHubOAuthCode(input.code, callbackUrl);
  const viewer = await fetchGitHubViewer(accessToken);
  const encrypted = encryptSecret(JSON.stringify({ token: accessToken, authType: 'oauth' }));

  const integrationRes = await query(
    `INSERT INTO integrations (
      organization_id, provider, name, status, config_public, credentials_encrypted, last_tested_at, created_by
    ) VALUES ($1, 'github', 'GitHub OAuth', 'connected', $2::jsonb, $3, NOW(), $4)
    ON CONFLICT (organization_id, provider, name)
    DO UPDATE SET
      status = 'connected',
      config_public = integrations.config_public || EXCLUDED.config_public,
      credentials_encrypted = EXCLUDED.credentials_encrypted,
      last_tested_at = NOW(),
      last_error = NULL,
      updated_at = NOW()
    RETURNING id`,
    [
      stateRow.organization_id,
      JSON.stringify({ connectedAccount: viewer.login, authType: 'oauth' }),
      encrypted,
      stateRow.user_id,
    ]
  );

  await recordAuditLog({
    organizationId: stateRow.organization_id,
    actorUserId: stateRow.user_id,
    action: 'integration.github_oauth_connected',
    resourceType: 'integration',
    resourceId: integrationRes.rows[0].id,
    metadata: { githubLogin: viewer.login },
  });

  return {
    organizationId: stateRow.organization_id,
    redirectPath: stateRow.redirect_path,
    viewerLogin: viewer.login,
  };
}

export async function getOrganizationGitHubRepositories(organizationId: string) {
  const res = await query<{
    id: string;
    credentials_encrypted: string | null;
    config_public: Record<string, unknown>;
  }>(
    `SELECT id, credentials_encrypted, config_public
     FROM integrations
     WHERE organization_id = $1 AND provider = 'github' AND status IN ('configured', 'connected')
     ORDER BY updated_at DESC LIMIT 1`,
    [organizationId]
  );
  const gh = res.rows[0];
  if (!gh || !gh.credentials_encrypted) {
    return {
      connected: false,
      integrationId: gh?.id || null,
      selectedOwner: gh?.config_public?.owner || null,
      selectedRepo: gh?.config_public?.repo || null,
      repositories: [],
    };
  }
  const creds = JSON.parse(decryptSecret(gh.credentials_encrypted)) as { token?: string };
  if (!creds.token) {
    return {
      connected: false,
      integrationId: gh.id,
      selectedOwner: gh.config_public?.owner || null,
      selectedRepo: gh.config_public?.repo || null,
      repositories: [],
    };
  }
  const repos = await listGitHubRepositories(creds.token);
  return {
    connected: true,
    integrationId: gh.id,
    selectedOwner: gh.config_public?.owner || null,
    selectedRepo: gh.config_public?.repo || null,
    repositories: repos,
  };
}

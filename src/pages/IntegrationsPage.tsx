import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Plug, RefreshCw, Trash2, Webhook } from 'lucide-react';
import { Link } from '../components/Router.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  SectionCard,
  StatusIndicator,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../services/api.ts';
import type {
  IntegrationItem,
  IntegrationReadiness,
  MonitoredTarget,
  PaginatedResponse,
  WebhookEndpoint,
} from '../types/reliant.ts';
import { formatDateTime } from '../utils/format.ts';

interface WebhookDelivery {
  id: string;
  endpoint_name: string;
  idempotency_key: string;
  signature_valid: boolean;
  replay_rejected: boolean;
  status_code: number;
  incident_id: string | null;
  error_message: string | null;
  received_at: string;
}

export function IntegrationsPage() {
  const { activeOrg } = useAuth();
  const isAdmin = activeOrg ? ['owner', 'admin'].includes(activeOrg.role) : false;

  const [readiness, setReadiness] = useState<IntegrationReadiness | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [targets, setTargets] = useState<MonitoredTarget[]>([]);
  const [githubRepos, setGithubRepos] = useState<Array<{ fullName: string; owner: string; repo: string; defaultBranch: string }>>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Live Gemini test
  const [geminiTestRes, setGeminiTestRes] = useState<{ connected: boolean; model: string; latencyMs?: number; error?: string } | null>(null);
  const [testingGemini, setTestingGemini] = useState(false);

  // GitHub PAT config form
  const [ghOwner, setGhOwner] = useState('');
  const [ghRepo, setGhRepo] = useState('');
  const [ghBranch, setGhBranch] = useState('main');
  const [ghToken, setGhToken] = useState('');
  const [savingGh, setSavingGh] = useState(false);

  // Outbound webhook config form
  const [whName, setWhName] = useState('Primary Alert Webhook');
  const [whUrl, setWhUrl] = useState('https://');
  const [whSecret, setWhSecret] = useState('');
  const [savingWh, setSavingWh] = useState(false);

  // Inbound webhook endpoint creator
  const [inName, setInName] = useState('');
  const [inProvider, setInProvider] = useState<'generic' | 'github' | 'prometheus' | 'datadog'>('generic');
  const [inTargetId, setInTargetId] = useState('');
  const [creatingEndpoint, setCreatingEndpoint] = useState(false);
  const [createdEndpoint, setCreatedEndpoint] = useState<{
    endpoint: WebhookEndpoint;
    ingestUrl: string;
    signingSecret: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const healthRes = await apiFetch<{ configuration: IntegrationReadiness }>('/health');
      setReadiness(healthRes.configuration);

      if (isAdmin) {
        const [intRes, epRes, delRes, tRes] = await Promise.all([
          apiFetch<{ items: IntegrationItem[]; readiness: IntegrationReadiness }>('/integrations', {
            organizationId: activeOrg.id,
          }),
          apiFetch<{ items: WebhookEndpoint[] }>('/webhooks/endpoints', {
            organizationId: activeOrg.id,
          }),
          apiFetch<PaginatedResponse<WebhookDelivery>>('/webhooks/deliveries?limit=20', {
            organizationId: activeOrg.id,
          }),
          apiFetch<PaginatedResponse<MonitoredTarget>>('/targets?limit=50', {
            organizationId: activeOrg.id,
          }).catch(() => ({ items: [], pagination: { total: 0, limit: 50, offset: 0, hasMore: false } })),
        ]);
        setIntegrations(intRes.items);
        setReadiness(intRes.readiness);
        setEndpoints(epRes.items);
        setDeliveries(delRes.items);
        setTargets(tRes.items);

        const ghInt = intRes.items.find((i) => i.provider === 'github');
        if (ghInt) {
          if (typeof ghInt.config_public?.owner === 'string') setGhOwner(ghInt.config_public.owner);
          if (typeof ghInt.config_public?.repo === 'string') setGhRepo(ghInt.config_public.repo);
          const branchVal = ghInt.config_public?.defaultBranch || ghInt.config_public?.baseBranch;
          if (typeof branchVal === 'string') setGhBranch(branchVal);
          if (ghInt.status === 'configured' || ghInt.status === 'connected') {
            apiFetch<{ repositories: Array<{ fullName: string; owner: string; repo: string; defaultBranch: string }> }>(
              '/integrations/github/repositories',
              { organizationId: activeOrg.id }
            )
              .then((r) => setGithubRepos(r.repositories || []))
              .catch(() => setGithubRepos([]));
          } else {
            setGithubRepos([]);
          }
        } else {
          setGithubRepos([]);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load integrations');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.data?.type === 'reliant:github-oauth') {
        if (ev.data.success) {
          setNotice(`Connected GitHub OAuth account @${ev.data.login}. Select a repository below.`);
          void loadAll();
        } else {
          setError(ev.data.error || 'GitHub OAuth authorization failed');
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadAll]);

  const handleTestGemini = async () => {
    setTestingGemini(true);
    setError(null);
    try {
      const res = await apiFetch<{ connected: boolean; model: string; latencyMs?: number; error?: string }>(
        '/system/test-gemini',
        { method: 'POST' }
      );
      setGeminiTestRes(res);
    } catch (err) {
      setGeminiTestRes({
        connected: false,
        model: readiness?.gemini.model || 'unknown',
        error: err instanceof Error ? err.message : 'Gemini connection failed',
      });
    } finally {
      setTestingGemini(false);
    }
  };

  const handleStartGitHubOAuth = async () => {
    if (!activeOrg?.id) return;
    setError(null);
    try {
      const res = await apiFetch<{ authorizationUrl: string }>(
        '/integrations/github/oauth/start?redirectPath=/app/integrations',
        { organizationId: activeOrg.id }
      );
      const popup = window.open(res.authorizationUrl, 'reliant_github_oauth', 'width=640,height=720');
      if (!popup) {
        window.location.href = res.authorizationUrl;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initiate GitHub OAuth');
    }
  };

  const handleSaveGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id) return;
    setSavingGh(true);
    setError(null);
    try {
      await apiFetch('/integrations', {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          provider: 'github',
          name: 'GitHub Repository',
          configPublic: {
            owner: ghOwner.trim(),
            repo: ghRepo.trim(),
            defaultBranch: ghBranch.trim() || 'main',
            baseBranch: ghBranch.trim() || 'main',
          },
          ...(ghToken.trim() ? { credentials: { token: ghToken.trim() } } : {}),
        }),
      });
      setGhToken('');
      setNotice('Saved GitHub repository integration.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save GitHub integration');
    } finally {
      setSavingGh(false);
    }
  };

  const handleSaveOutboundWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id) return;
    setSavingWh(true);
    setError(null);
    try {
      await apiFetch('/integrations', {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          provider: 'webhook_outbound',
          name: whName.trim() || 'Outbound Alert Webhook',
          configPublic: { url: whUrl.trim() },
          ...(whSecret.trim() ? { credentials: { secret: whSecret.trim() } } : {}),
        }),
      });
      setWhSecret('');
      setNotice('Saved outbound webhook notification target.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save outbound webhook');
    } finally {
      setSavingWh(false);
    }
  };

  const handleTestIntegration = async (id: string) => {
    if (!activeOrg?.id) return;
    setError(null);
    try {
      const res = await apiFetch<{ connected: boolean; error?: string }>(`/integrations/${id}/test`, {
        method: 'POST',
        organizationId: activeOrg.id,
      });
      if (res.connected) {
        setNotice('Integration connectivity verified.');
      } else {
        setError(res.error || 'Integration connectivity test failed');
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Integration test failed');
    }
  };

  const handleDisconnectIntegration = async (id: string) => {
    if (!activeOrg?.id) return;
    try {
      await apiFetch(`/integrations/${id}`, {
        method: 'DELETE',
        organizationId: activeOrg.id,
      });
      setNotice('Disconnected integration.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect integration');
    }
  };

  const handleCreateInboundEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id) return;
    setCreatingEndpoint(true);
    setError(null);
    try {
      const res = await apiFetch<{
        endpoint: WebhookEndpoint;
        ingestUrl: string;
        signingSecret: string;
      }>('/webhooks/endpoints', {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          name: inName.trim(),
          providerType: inProvider,
          targetId: inTargetId || null,
        }),
      });
      setCreatedEndpoint(res);
      setInName('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create webhook endpoint');
    } finally {
      setCreatingEndpoint(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Integrations & Webhooks
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Live server integration readiness, GitHub OAuth & PR configuration, outbound alerts, and HMAC-verified inbound webhooks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {loading && !readiness ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          {/* Platform Server Integrations */}
          {readiness && (
            <SectionCard title="Server-Side AI & Infrastructure Integrations">
              <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-slate-200 p-3.5 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Google Gemini API</span>
                    <StatusIndicator status={readiness.gemini.configured ? 'connected' : 'not_configured'} label={readiness.gemini.configured ? 'Configured' : 'Not connected'} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-500">{readiness.gemini.model}</p>
                  <button
                    type="button"
                    disabled={testingGemini}
                    onClick={() => void handleTestGemini()}
                    className="mt-3 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    {testingGemini ? 'Testing…' : 'Test Gemini Live'}
                  </button>
                  {geminiTestRes && (
                    <p className={`mt-2 text-[11px] ${geminiTestRes.connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {geminiTestRes.connected ? `Connected (${geminiTestRes.latencyMs}ms)` : geminiTestRes.error}
                    </p>
                  )}
                </div>

                <div className="rounded-md border border-slate-200 p-3.5 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Hindsight Cloud</span>
                    <StatusIndicator status={readiness.hindsight.configured ? 'connected' : 'not_configured'} label={readiness.hindsight.configured ? 'Configured' : 'Not connected'} />
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-slate-500">{readiness.hindsight.baseUrl}</p>
                  <Link to="/app/memory" className="mt-3 inline-block text-[11px] font-medium text-sky-600 hover:underline">
                    Open Memory Center →
                  </Link>
                </div>

                <div className="rounded-md border border-slate-200 p-3.5 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Redis Queue</span>
                    <StatusIndicator status={readiness.redis.configured ? 'connected' : 'configured'} label={readiness.redis.configured ? 'Configured' : 'PostgreSQL Fallback'} />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {readiness.redis.configured ? 'REDIS_URL active' : readiness.redis.fallback}
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 p-3.5 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">SMTP Email</span>
                    <StatusIndicator status={readiness.email.configured ? 'connected' : 'not_configured'} label={readiness.email.configured ? 'Configured' : 'Not configured'} />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {readiness.email.configured ? 'Email alerts & verification active' : 'Set SMTP_HOST/USER/PASS/FROM to enable'}
                  </p>
                </div>
              </div>
            </SectionCard>
          )}

          {!isAdmin ? (
            <SectionCard title="Organization Integrations">
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Organization role <strong>{activeOrg?.role}</strong> is read-only for credentials. Ask an organization{' '}
                <strong>admin</strong> or <strong>owner</strong> to configure GitHub, outbound alerts, or webhook ingestion endpoints.
              </p>
            </SectionCard>
          ) : (
            <>
              {/* Configured Org Integrations List */}
              {integrations.length > 0 && (
                <SectionCard title="Configured Organization Integrations">
                  <div className="space-y-3 text-xs">
                    {integrations.map((intItem) => (
                      <div
                        key={intItem.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 p-3 dark:border-zinc-800"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-zinc-100">{intItem.name}</span>
                            <StatusIndicator status={intItem.status} />
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {intItem.provider} · {JSON.stringify(intItem.config_public)}
                          </p>
                          {intItem.last_error && (
                            <p className="mt-1 text-rose-600 dark:text-rose-400">{intItem.last_error}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleTestIntegration(intItem.id)}
                            className="rounded border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                          >
                            Test Connection
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDisconnectIntegration(intItem.id)}
                            className="inline-flex items-center gap-1 rounded border border-rose-300 px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                            Disconnect
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              )}

              {/* GitHub & Outbound Webhook forms */}
              <div className="grid gap-6 lg:grid-cols-2">
                <SectionCard
                  title="GitHub Pull Request Remediation"
                  subtitle="Connect via GitHub OAuth or encrypted Personal Access Token for isolated fix PRs."
                  action={
                    readiness?.githubOAuth?.configured ? (
                      <button
                        type="button"
                        onClick={() => void handleStartGitHubOAuth()}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Connect with GitHub OAuth
                      </button>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-500">OAuth env not set; PAT ready</span>
                    )
                  }
                >
                  <form onSubmit={(e) => void handleSaveGitHub(e)} className="space-y-3 text-xs">
                    {githubRepos.length > 0 && (
                      <label className="block">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Select Accessible Repository</span>
                        <select
                          value={ghOwner && ghRepo ? `${ghOwner}/${ghRepo}` : ''}
                          onChange={(e) => {
                            const found = githubRepos.find((r) => r.fullName === e.target.value);
                            if (found) {
                              setGhOwner(found.owner);
                              setGhRepo(found.repo);
                              setGhBranch(found.defaultBranch || 'main');
                            }
                          }}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        >
                          <option value="">Choose repository…</option>
                          {githubRepos.map((r) => (
                            <option key={r.fullName} value={r.fullName}>
                              {r.fullName} ({r.defaultBranch})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="block">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Owner / Org *</span>
                        <input
                          type="text"
                          required
                          value={ghOwner}
                          onChange={(e) => setGhOwner(e.target.value)}
                          placeholder="acme-corp"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </label>
                      <label className="block">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Repository *</span>
                        <input
                          type="text"
                          required
                          value={ghRepo}
                          onChange={(e) => setGhRepo(e.target.value)}
                          placeholder="checkout-api"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </label>
                      <label className="block">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Base Branch</span>
                        <input
                          type="text"
                          value={ghBranch}
                          onChange={(e) => setGhBranch(e.target.value)}
                          placeholder="main"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="font-medium text-slate-700 dark:text-zinc-300">
                        GitHub Personal Access Token (leave blank if connected via OAuth)
                      </span>
                      <input
                        type="password"
                        value={ghToken}
                        onChange={(e) => setGhToken(e.target.value)}
                        placeholder="ghp_... (encrypted at rest)"
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={savingGh}
                      className="rounded-md bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
                    >
                      {savingGh ? 'Saving…' : 'Save GitHub Configuration'}
                    </button>
                  </form>
                </SectionCard>

                <SectionCard
                  title="Outbound Alert Webhook"
                  subtitle="Receive SSRF-validated HMAC-SHA256 signed POST notifications on incidents."
                >
                  <form onSubmit={(e) => void handleSaveOutboundWebhook(e)} className="space-y-3 text-xs">
                    <label className="block">
                      <span className="font-medium text-slate-700 dark:text-zinc-300">Integration Name</span>
                      <input
                        type="text"
                        required
                        value={whName}
                        onChange={(e) => setWhName(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="font-medium text-slate-700 dark:text-zinc-300">Destination Webhook URL *</span>
                      <input
                        type="url"
                        required
                        value={whUrl}
                        onChange={(e) => setWhUrl(e.target.value)}
                        placeholder="https://hooks.example.com/reliant"
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </label>
                    <label className="block">
                      <span className="font-medium text-slate-700 dark:text-zinc-300">Signing Secret (Optional)</span>
                      <input
                        type="password"
                        value={whSecret}
                        onChange={(e) => setWhSecret(e.target.value)}
                        placeholder="HMAC-SHA256 X-Reliant-Signature secret"
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingWh}
                      className="rounded-md bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
                    >
                      {savingWh ? 'Saving…' : 'Save Outbound Webhook'}
                    </button>
                  </form>
                </SectionCard>
              </div>

              {/* Inbound Webhook Endpoints & Deliveries */}
              <div className="grid gap-6 lg:grid-cols-2">
                <SectionCard
                  title="Inbound Incident Webhook Endpoints"
                  subtitle="Generate HMAC-verified ingest URLs with timestamp replay protection."
                >
                  <form onSubmit={(e) => void handleCreateInboundEndpoint(e)} className="space-y-3 text-xs">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="block">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Endpoint Name *</span>
                        <input
                          type="text"
                          required
                          value={inName}
                          onChange={(e) => setInName(e.target.value)}
                          placeholder="Datadog Prod"
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </label>
                      <label className="block">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Provider</span>
                        <select
                          value={inProvider}
                          onChange={(e) => setInProvider(e.target.value as typeof inProvider)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        >
                          <option value="generic">Generic JSON</option>
                          <option value="prometheus">Prometheus Alertmanager</option>
                          <option value="datadog">Datadog</option>
                          <option value="github">GitHub Actions</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Default Target</span>
                        <select
                          value={inTargetId}
                          onChange={(e) => setInTargetId(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        >
                          <option value="">Any / Org-wide</option>
                          {targets.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={creatingEndpoint}
                      className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
                    >
                      <Webhook className="h-3.5 w-3.5" />
                      {creatingEndpoint ? 'Creating…' : 'Create Webhook Endpoint'}
                    </button>
                  </form>

                  {createdEndpoint && (
                    <div className="mt-4 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                      <p className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="h-4 w-4" />
                        Save Signing Secret Now (Shown Once)
                      </p>
                      <p className="mt-1 font-mono text-[11px]">URL: {createdEndpoint.ingestUrl}</p>
                      <p className="mt-1 font-mono text-[11px] break-all">
                        Secret: {createdEndpoint.signingSecret}
                      </p>
                    </div>
                  )}

                  <div className="mt-4 space-y-2 text-xs">
                    {endpoints.map((ep) => (
                      <div key={ep.id} className="flex items-center justify-between rounded border border-slate-200 p-2.5 dark:border-zinc-800">
                        <div>
                          <span className="font-semibold">{ep.name}</span>
                          <span className="ml-2 font-mono text-[10px] text-slate-500">
                            {ep.provider_type} · {ep.secret_prefix}…
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">/api/v1/webhooks/ingest/{ep.id}</span>
                      </div>
                    ))}
                  </div>
                </SectionCard>

                <SectionCard title="Inbound Webhook Delivery & Signature Log">
                  {deliveries.length === 0 ? (
                    <EmptyState
                      icon={Plug}
                      title="No inbound webhook deliveries recorded"
                      description="Signed webhook deliveries and signature/replay audit rejections appear here."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                            <th className="pb-2 font-medium">Endpoint</th>
                            <th className="pb-2 font-medium">Signature</th>
                            <th className="pb-2 font-medium">HTTP</th>
                            <th className="pb-2 font-medium">Details</th>
                            <th className="pb-2 font-medium">Received</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                          {deliveries.map((d) => (
                            <tr key={d.id}>
                              <td className="py-2 pr-2 font-medium">{d.endpoint_name}</td>
                              <td className="py-2 pr-2">
                                <StatusIndicator
                                  status={d.signature_valid ? 'verified' : 'failed'}
                                  label={d.signature_valid ? 'Valid' : d.replay_rejected ? 'Replay Rejected' : 'Invalid'}
                                />
                              </td>
                              <td className="py-2 pr-2 font-mono">{d.status_code}</td>
                              <td className="py-2 pr-2 text-slate-600 dark:text-zinc-400">
                                {d.incident_id ? (
                                  <Link to={`/app/incidents/${d.incident_id}`} className="text-sky-600 hover:underline">
                                    Incident
                                  </Link>
                                ) : (
                                  d.error_message || '—'
                                )}
                              </td>
                              <td className="py-2 text-slate-500">{formatDateTime(d.received_at)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </SectionCard>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

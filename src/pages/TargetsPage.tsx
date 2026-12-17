import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Edit3,
  Globe,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Link, useRouter } from '../components/Router.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  Modal,
  PaginationBar,
  SectionCard,
  StatusIndicator,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { ApiError, apiFetch } from '../services/api.ts';
import type {
  MonitoredTarget,
  MonitoringCheck,
  OwnershipVerification,
  PaginatedResponse,
} from '../types/reliant.ts';
import { formatDateTime, formatLabel, formatRelativeTime } from '../utils/format.ts';

interface TargetFormState {
  name: string;
  targetType: 'http' | 'https' | 'service';
  url: string;
  environment: 'production' | 'staging' | 'development';
  description: string;
  frequencySeconds: number;
  timeoutMs: number;
  expectedStatusCode: number;
  expectedBodySubstring: string;
  consecutiveFailureThreshold: number;
  recoverySuccessThreshold: number;
  tagsInput: string;
  enabled: boolean;
}

const DEFAULT_FORM: TargetFormState = {
  name: '',
  targetType: 'https',
  url: 'https://',
  environment: 'production',
  description: '',
  frequencySeconds: 60,
  timeoutMs: 10000,
  expectedStatusCode: 200,
  expectedBodySubstring: '',
  consecutiveFailureThreshold: 3,
  recoverySuccessThreshold: 2,
  tagsInput: '',
  enabled: true,
};

export function TargetsPage({ targetId }: { targetId?: string }) {
  if (targetId) {
    return <TargetDetailView targetId={targetId} />;
  }
  return <TargetListView />;
}

function TargetListView() {
  const { activeOrg } = useAuth();
  const { navigate } = useRouter();
  const canEdit = activeOrg ? ['owner', 'admin', 'engineer'].includes(activeOrg.role) : false;

  const [targets, setTargets] = useState<MonitoredTarget[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const [envFilter, setEnvFilter] = useState('');
  const [healthFilter, setHealthFilter] = useState('');
  const [enabledFilter, setEnabledFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<MonitoredTarget | null>(null);
  const [form, setForm] = useState<TargetFormState>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<MonitoredTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const loadTargets = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (envFilter) qs.set('environment', envFilter);
      if (healthFilter) qs.set('healthState', healthFilter);
      if (enabledFilter) qs.set('enabled', enabledFilter);

      const res = await apiFetch<PaginatedResponse<MonitoredTarget>>(`/targets?${qs.toString()}`, {
        organizationId: activeOrg.id,
      });
      setTargets(res.items);
      setTotal(res.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monitored targets');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, offset, envFilter, healthFilter, enabledFilter]);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  const openCreateModal = () => {
    setEditingTarget(null);
    setForm(DEFAULT_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: MonitoredTarget) => {
    setEditingTarget(t);
    setForm({
      name: t.name,
      targetType: t.target_type,
      url: t.url,
      environment: t.environment,
      description: t.description || '',
      frequencySeconds: t.frequency_seconds,
      timeoutMs: t.timeout_ms,
      expectedStatusCode: t.expected_status_code,
      expectedBodySubstring: t.expected_body_substring || '',
      consecutiveFailureThreshold: t.consecutive_failure_threshold,
      recoverySuccessThreshold: t.recovery_success_threshold,
      tagsInput: (t.tags || []).join(', '),
      enabled: t.enabled,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id) return;
    setSaving(true);
    setFormError(null);

    const payload = {
      name: form.name.trim(),
      targetType: form.targetType,
      url: form.url.trim(),
      environment: form.environment,
      description: form.description.trim(),
      frequencySeconds: Number(form.frequencySeconds),
      timeoutMs: Number(form.timeoutMs),
      expectedStatusCode: Number(form.expectedStatusCode),
      expectedBodySubstring: form.expectedBodySubstring.trim() || null,
      consecutiveFailureThreshold: Number(form.consecutiveFailureThreshold),
      recoverySuccessThreshold: Number(form.recoverySuccessThreshold),
      tags: form.tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      enabled: form.enabled,
    };

    try {
      if (editingTarget) {
        await apiFetch(`/targets/${editingTarget.id}`, {
          method: 'PATCH',
          organizationId: activeOrg.id,
          body: JSON.stringify(payload),
        });
        setActionNotice(`Updated target "${payload.name}".`);
      } else {
        const created = await apiFetch<MonitoredTarget>('/targets', {
          method: 'POST',
          organizationId: activeOrg.id,
          body: JSON.stringify(payload),
        });
        setActionNotice(`Created target "${created.name}".`);
      }
      setModalOpen(false);
      await loadTargets();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save target');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (t: MonitoredTarget) => {
    if (!activeOrg?.id) return;
    try {
      await apiFetch(`/targets/${t.id}`, {
        method: 'PATCH',
        organizationId: activeOrg.id,
        body: JSON.stringify({ enabled: !t.enabled }),
      });
      setActionNotice(`${!t.enabled ? 'Enabled' : 'Paused'} monitoring for "${t.name}".`);
      await loadTargets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update target status');
    }
  };

  const handleQuickTest = async (t: MonitoredTarget) => {
    if (!activeOrg?.id) return;
    setTestingId(t.id);
    setError(null);
    setActionNotice(null);
    try {
      const res = await apiFetch<{ check: MonitoringCheck; healthState: string }>(
        `/targets/${t.id}/test-connection`,
        {
          method: 'POST',
          organizationId: activeOrg.id,
        }
      );
      setActionNotice(
        `Probe for "${t.name}": ${res.check.status.toUpperCase()} (HTTP ${res.check.http_status_code ?? '—'}, ${
          res.check.response_time_ms ?? '—'
        }ms).`
      );
      await loadTargets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed');
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async () => {
    if (!activeOrg?.id || !deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/targets/${deleteTarget.id}`, {
        method: 'DELETE',
        organizationId: activeOrg.id,
      });
      setActionNotice(`Deleted target "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadTargets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete target');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Monitoring Targets
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Configure SSRF-validated HTTP/HTTPS endpoints, check frequencies, failure thresholds, and domain ownership verification.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTargets()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Target
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadTargets()} onDismiss={() => setError(null)} />}

      {actionNotice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="font-medium underline">
            Dismiss
          </button>
        </div>
      )}

      <SectionCard
        title="Monitored Endpoints"
        subtitle={`${total} target${total === 1 ? '' : 's'} registered in ${activeOrg?.name || 'organization'}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by environment"
              value={envFilter}
              onChange={(e) => {
                setOffset(0);
                setEnvFilter(e.target.value);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="">All Environments</option>
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </select>
            <select
              aria-label="Filter by health state"
              value={healthFilter}
              onChange={(e) => {
                setOffset(0);
                setHealthFilter(e.target.value);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="">All Health States</option>
              <option value="healthy">Healthy</option>
              <option value="degraded">Degraded</option>
              <option value="down">Down</option>
              <option value="recovering">Recovering</option>
              <option value="unknown">Unknown</option>
            </select>
            <select
              aria-label="Filter by enabled status"
              value={enabledFilter}
              onChange={(e) => {
                setOffset(0);
                setEnabledFilter(e.target.value);
              }}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="">Active & Paused</option>
              <option value="true">Enabled only</option>
              <option value="false">Paused only</option>
            </select>
          </div>
        }
      >
        {loading ? (
          <LoadingSkeleton rows={5} />
        ) : targets.length === 0 ? (
          <EmptyState
            icon={Globe}
            title="No monitoring targets configured"
            description="Add a public HTTPS/HTTP service endpoint to begin scheduled availability checks and automated incident detection."
            action={
              canEdit ? (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-sky-500 dark:text-zinc-950"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add First Target
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="pb-2.5 font-medium">Target</th>
                    <th className="pb-2.5 font-medium">Environment</th>
                    <th className="pb-2.5 font-medium">Health</th>
                    <th className="pb-2.5 font-medium">Latency</th>
                    <th className="pb-2.5 font-medium">Interval</th>
                    <th className="pb-2.5 font-medium">Ownership</th>
                    <th className="pb-2.5 font-medium">Last Check</th>
                    <th className="pb-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {targets.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/40">
                      <td className="py-3 pr-3">
                        <Link
                          to={`/app/targets/${t.id}`}
                          className="font-semibold text-slate-900 hover:text-sky-600 dark:text-zinc-100 dark:hover:text-sky-400"
                        >
                          {t.name}
                        </Link>
                        <div className="mt-0.5 max-w-xs truncate font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                          {t.url}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="font-mono text-[11px] uppercase text-slate-700 dark:text-zinc-300">
                          {t.environment}
                        </span>
                        {!t.enabled && (
                          <div className="text-[10px] font-medium text-amber-600 dark:text-amber-400">Paused</div>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <StatusIndicator status={t.health_state} />
                      </td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-700 dark:text-zinc-300">
                        {t.last_response_time_ms !== null ? `${t.last_response_time_ms}ms` : '—'}
                      </td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-600 dark:text-zinc-400">
                        {t.frequency_seconds}s
                      </td>
                      <td className="py-3 pr-3">
                        {t.ownership_verified ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified
                          </span>
                        ) : (
                          <Link
                            to={`/app/targets/${t.id}`}
                            className="text-slate-500 underline hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                          >
                            Unverified
                          </Link>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-slate-500 dark:text-zinc-400">
                        {formatRelativeTime(t.last_checked_at)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                disabled={testingId === t.id}
                                onClick={() => void handleQuickTest(t)}
                                title="Test connection now"
                                className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              >
                                {testingId === t.id ? 'Testing…' : 'Test'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleEnabled(t)}
                                title={t.enabled ? 'Pause monitoring' : 'Enable monitoring'}
                                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              >
                                {t.enabled ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(t)}
                                title="Edit target"
                                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(t)}
                                title="Delete target"
                                className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/app/targets/${t.id}`)}
                            className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar total={total} limit={limit} offset={offset} onPageChange={setOffset} />
          </>
        )}
      </SectionCard>

      {/* Create / Edit Target Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTarget ? `Edit Target: ${editingTarget.name}` : 'Add Monitoring Target'}
        subtitle="Targets must use public HTTP/HTTPS hosts; private, loopback, and metadata IPs are blocked by SSRF protections."
      >
        <form onSubmit={(e) => void handleSaveTarget(e)} className="space-y-4 text-xs">
          {formError && <ErrorBanner message={formError} />}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Target Name *</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Checkout API Production"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Environment</span>
              <select
                value={form.environment}
                onChange={(e) =>
                  setForm({ ...form, environment: e.target.value as 'production' | 'staging' | 'development' })
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="development">Development</option>
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block sm:col-span-2">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Endpoint URL *</span>
              <input
                type="url"
                required
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://api.yourdomain.com/health"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Type</span>
              <select
                value={form.targetType}
                onChange={(e) => setForm({ ...form, targetType: e.target.value as 'http' | 'https' | 'service' })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="https">HTTPS</option>
                <option value="http">HTTP</option>
                <option value="service">Service</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="font-medium text-slate-700 dark:text-zinc-300">Description</span>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Primary customer checkout gateway"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Check Interval (sec)</span>
              <input
                type="number"
                min={30}
                max={86400}
                required
                value={form.frequencySeconds}
                onChange={(e) => setForm({ ...form, frequencySeconds: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Timeout (ms)</span>
              <input
                type="number"
                min={1000}
                max={30000}
                required
                value={form.timeoutMs}
                onChange={(e) => setForm({ ...form, timeoutMs: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Expected HTTP Status</span>
              <input
                type="number"
                min={100}
                max={599}
                required
                value={form.expectedStatusCode}
                onChange={(e) => setForm({ ...form, expectedStatusCode: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Failure Threshold</span>
              <input
                type="number"
                min={1}
                max={20}
                value={form.consecutiveFailureThreshold}
                onChange={(e) => setForm({ ...form, consecutiveFailureThreshold: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Recovery Threshold</span>
              <input
                type="number"
                min={1}
                max={20}
                value={form.recoverySuccessThreshold}
                onChange={(e) => setForm({ ...form, recoverySuccessThreshold: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Expected Body Match</span>
              <input
                type="text"
                value={form.expectedBodySubstring}
                onChange={(e) => setForm({ ...form, expectedBodySubstring: e.target.value })}
                placeholder="Optional substring"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="font-medium text-slate-700 dark:text-zinc-300">Tags (comma separated)</span>
            <input
              type="text"
              value={form.tagsInput}
              onChange={(e) => setForm({ ...form, tagsInput: e.target.value })}
              placeholder="checkout, payments, tier-1"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              className="rounded border-slate-300"
            />
            <span className="text-slate-700 dark:text-zinc-300">Enable scheduled monitoring checks immediately</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
            >
              {saving ? 'Saving…' : editingTarget ? 'Save Changes' : 'Create Target'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Monitoring Target"
        subtitle="This archives the target and stops future scheduled checks."
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-700 dark:text-zinc-300">
            Are you sure you want to delete <strong>{deleteTarget?.name}</strong> ({deleteTarget?.url})?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-md border border-slate-200 px-3 py-1.5 font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDelete()}
              className="rounded-md bg-rose-600 px-4 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete Target'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function TargetDetailView({ targetId }: { targetId: string }) {
  const { activeOrg } = useAuth();
  const canEdit = activeOrg ? ['owner', 'admin', 'engineer'].includes(activeOrg.role) : false;

  const [target, setTarget] = useState<MonitoredTarget | null>(null);
  const [checks, setChecks] = useState<MonitoringCheck[]>([]);
  const [checksTotal, setChecksTotal] = useState(0);
  const [checksOffset, setChecksOffset] = useState(0);
  const [verifications, setVerifications] = useState<OwnershipVerification[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ check: MonitoringCheck; healthState: string } | null>(null);
  const [testing, setTesting] = useState(false);

  // Ownership Verification state
  const [verifyMethod, setVerifyMethod] = useState<'dns_txt' | 'html_file' | 'html_meta'>('dns_txt');
  const [initiatingVerify, setInitiatingVerify] = useState(false);
  const [newChallenge, setNewChallenge] = useState<{
    verification: OwnershipVerification;
    token: string;
    instructions: string;
  } | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<{ verified: boolean; message: string } | null>(null);

  const loadAll = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [tRes, cRes, vRes] = await Promise.all([
        apiFetch<MonitoredTarget>(`/targets/${targetId}`, { organizationId: activeOrg.id }),
        apiFetch<PaginatedResponse<MonitoringCheck>>(
          `/targets/${targetId}/checks?limit=15&offset=${checksOffset}`,
          { organizationId: activeOrg.id }
        ),
        apiFetch<{ items: OwnershipVerification[] }>(`/targets/${targetId}/verifications`, {
          organizationId: activeOrg.id,
        }),
      ]);
      setTarget(tRes);
      setChecks(cRes.items);
      setChecksTotal(cRes.pagination.total);
      setVerifications(vRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load target details');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, targetId, checksOffset]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRunTest = async () => {
    if (!activeOrg?.id) return;
    setTesting(true);
    setError(null);
    try {
      const res = await apiFetch<{ check: MonitoringCheck; healthState: string }>(
        `/targets/${targetId}/test-connection`,
        {
          method: 'POST',
          organizationId: activeOrg.id,
        }
      );
      setTestResult(res);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live connection test failed');
    } finally {
      setTesting(false);
    }
  };

  const handleToggleEnabled = async () => {
    if (!activeOrg?.id || !target) return;
    try {
      await apiFetch(`/targets/${target.id}`, {
        method: 'PATCH',
        organizationId: activeOrg.id,
        body: JSON.stringify({ enabled: !target.enabled }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update target');
    }
  };

  const handleInitiateVerification = async () => {
    if (!activeOrg?.id) return;
    setInitiatingVerify(true);
    setError(null);
    setVerifyFeedback(null);
    try {
      const res = await apiFetch<{
        verification: OwnershipVerification;
        token: string;
        instructions: string;
      }>(`/targets/${targetId}/verifications`, {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({ method: verifyMethod }),
      });
      setNewChallenge(res);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initiate ownership verification');
    } finally {
      setInitiatingVerify(false);
    }
  };

  const handleVerifyChallenge = async (verificationId: string) => {
    if (!activeOrg?.id) return;
    setVerifyingId(verificationId);
    setVerifyFeedback(null);
    setError(null);
    try {
      const res = await apiFetch<{ verified: boolean; status: string; failureReason?: string; message?: string }>(
        `/targets/${targetId}/verifications/${verificationId}/verify`,
        {
          method: 'POST',
          organizationId: activeOrg.id,
        }
      );
      setVerifyFeedback({
        verified: res.verified,
        message: res.verified
          ? res.message || 'Domain ownership verified successfully.'
          : res.failureReason || 'Verification token could not be confirmed.',
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification request failed');
    } finally {
      setVerifyingId(null);
    }
  };

  if (loading && !target) {
    return <LoadingSkeleton rows={6} />;
  }

  if (!target) {
    return (
      <div className="space-y-4">
        {error && <ErrorBanner message={error} onRetry={() => void loadAll()} />}
        <Link to="/app/targets" className="text-xs font-medium text-sky-600 hover:underline">
          ← Back to Monitoring Targets
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/app/targets" className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
            ← Monitoring Targets
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
              {target.name}
            </h1>
            <StatusIndicator status={target.health_state} />
            {target.ownership_verified && (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Domain Verified
              </span>
            )}
          </div>
          <p className="mt-1 font-mono text-xs text-slate-500 dark:text-zinc-400">{target.url}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => void handleToggleEnabled()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              >
                {target.enabled ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {target.enabled ? 'Pause Checks' : 'Resume Checks'}
              </button>
              <button
                type="button"
                disabled={testing}
                onClick={() => void handleRunTest()}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
              >
                <Activity className="h-3.5 w-3.5" />
                {testing ? 'Probing Endpoint…' : 'Test Connection Now'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadAll()} onDismiss={() => setError(null)} />}

      {testResult && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            testResult.check.status === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
          }`}
        >
          <p className="font-semibold">
            Live Probe Result: {formatLabel(testResult.check.status)} · HTTP {testResult.check.http_status_code ?? '—'} ·{' '}
            {testResult.check.response_time_ms ?? '—'}ms · Resolved IP: {testResult.check.resolved_ip || '—'}
          </p>
          {testResult.check.error_details && <p className="mt-1">{testResult.check.error_details}</p>}
        </div>
      )}

      {/* Telemetry Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs text-slate-500 dark:text-zinc-400">Current Health</p>
          <div className="mt-2">
            <StatusIndicator status={target.health_state} />
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
            Consecutive failures: {target.consecutive_failures} / {target.consecutive_failure_threshold}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs text-slate-500 dark:text-zinc-400">Last Response Time</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
            {target.last_response_time_ms !== null ? `${target.last_response_time_ms}ms` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
            Expected HTTP {target.expected_status_code} within {target.timeout_ms}ms
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs text-slate-500 dark:text-zinc-400">Check Schedule</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
            Every {target.frequency_seconds}s
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
            Last checked: {formatRelativeTime(target.last_checked_at)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs text-slate-500 dark:text-zinc-400">TLS Certificate</p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-zinc-100">
            {target.tls_valid === null ? 'Not inspected' : target.tls_valid ? 'Valid TLS' : 'Invalid / Expired'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
            Expires: {target.tls_expires_at ? formatDateTime(target.tls_expires_at) : '—'}
          </p>
        </div>
      </div>

      {/* Ownership Verification Section */}
      <SectionCard
        title="Domain Ownership Verification"
        subtitle={`Verify administrative control of ${target.hostname} before automated remediation workflows.`}
      >
        <div className="space-y-4 text-xs">
          {verifyFeedback && (
            <div
              className={`rounded-md border px-3 py-2.5 ${
                verifyFeedback.verified
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              }`}
            >
              {verifyFeedback.message}
            </div>
          )}

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={verifyMethod}
                onChange={(e) => setVerifyMethod(e.target.value as 'dns_txt' | 'html_file' | 'html_meta')}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <option value="dns_txt">DNS TXT Record (_reliant-verify)</option>
                <option value="html_file">Well-Known Text File (/.well-known/reliant-verify.txt)</option>
                <option value="html_meta">HTML Meta Tag (&lt;meta name=&quot;reliant-verify&quot;&gt;)</option>
              </select>
              <button
                type="button"
                disabled={initiatingVerify}
                onClick={() => void handleInitiateVerification()}
                className="rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
              >
                {initiatingVerify ? 'Generating Token…' : 'Generate Verification Challenge'}
              </button>
            </div>
          )}

          {newChallenge && (
            <div className="rounded-md border border-sky-300 bg-sky-50 p-4 dark:border-sky-900/70 dark:bg-sky-950/40">
              <p className="font-semibold text-sky-900 dark:text-sky-200">Verification Instructions (24h expiry)</p>
              <p className="mt-1 text-sky-800 dark:text-sky-300">{newChallenge.instructions}</p>
              <div className="mt-2 rounded bg-white p-2 font-mono text-[11px] text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
                {newChallenge.token}
              </div>
              <div className="mt-3">
                <button
                  type="button"
                  disabled={verifyingId === newChallenge.verification.id}
                  onClick={() => void handleVerifyChallenge(newChallenge.verification.id)}
                  className="inline-flex items-center gap-1.5 rounded bg-sky-700 px-3 py-1.5 font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {verifyingId === newChallenge.verification.id ? 'Checking DNS/HTTP…' : 'Verify Challenge Now'}
                </button>
              </div>
            </div>
          )}

          {verifications.length === 0 ? (
            <p className="text-slate-500 dark:text-zinc-400">
              No ownership verification challenges initiated for this target yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="pb-2 font-medium">Method</th>
                    <th className="pb-2 font-medium">Location</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Details</th>
                    <th className="pb-2 font-medium">Created</th>
                    <th className="pb-2 text-right font-medium">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {verifications.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2 pr-3 font-mono">{v.method}</td>
                      <td className="py-2 pr-3 font-mono text-[11px]">{v.verification_location}</td>
                      <td className="py-2 pr-3">
                        <StatusIndicator status={v.status} />
                      </td>
                      <td className="py-2 pr-3 text-slate-500 dark:text-zinc-400">
                        {v.failure_reason || (v.verified_at ? `Verified ${formatDateTime(v.verified_at)}` : 'Awaiting verification')}
                      </td>
                      <td className="py-2 pr-3 text-slate-500 dark:text-zinc-400">{formatRelativeTime(v.created_at)}</td>
                      <td className="py-2 text-right">
                        {canEdit && v.status !== 'verified' && v.status !== 'expired' && (
                          <button
                            type="button"
                            disabled={verifyingId === v.id}
                            onClick={() => void handleVerifyChallenge(v.id)}
                            className="rounded border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200"
                          >
                            {verifyingId === v.id ? 'Checking…' : 'Verify Now'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Check History */}
      <SectionCard title="Monitoring Check History" subtitle={`${checksTotal} recorded probe results`}>
        {checks.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No checks recorded yet"
            description="Run 'Test Connection Now' or wait for the background worker cycle if monitoring is enabled."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="pb-2 font-medium">Checked At</th>
                    <th className="pb-2 font-medium">Result</th>
                    <th className="pb-2 font-medium">HTTP Code</th>
                    <th className="pb-2 font-medium">Response Time</th>
                    <th className="pb-2 font-medium">Resolved IP</th>
                    <th className="pb-2 font-medium">Error Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {checks.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-zinc-300">{formatDateTime(c.checked_at)}</td>
                      <td className="py-2.5 pr-3">
                        <StatusIndicator status={c.status} />
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">{c.http_status_code ?? '—'}</td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {c.response_time_ms !== null ? `${c.response_time_ms}ms` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                        {c.resolved_ip || '—'}
                      </td>
                      <td className="py-2.5 text-slate-500 dark:text-zinc-400">{c.error_details || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar total={checksTotal} limit={15} offset={checksOffset} onPageChange={setChecksOffset} />
          </>
        )}
      </SectionCard>
    </div>
  );
}

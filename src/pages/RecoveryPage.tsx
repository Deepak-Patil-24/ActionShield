import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  GitPullRequest,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Link } from '../components/Router.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  Modal,
  SectionCard,
  SeverityText,
  StatusIndicator,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../services/api.ts';
import type {
  Incident,
  PaginatedResponse,
  RecommendedAction,
  RecoveryVerification,
  RemediationExecution,
} from '../types/reliant.ts';
import { formatDateTime } from '../utils/format.ts';

interface CatalogAction {
  catalogKey: string;
  name: string;
  description: string;
  riskLevel: string;
  actionMode: 'diagnostic' | 'simulation' | 'external_adapter';
  preconditions: string[];
  requiredPermissions: string[];
  approvalRequired: boolean;
  executionAdapter: string;
  rollbackGuidance: string;
  verificationProcedure: string;
}

interface IncidentRemediationBundle {
  incident: Incident;
  recommendedActions: RecommendedAction[];
  remediationExecutions: RemediationExecution[];
  recoveryVerifications: RecoveryVerification[];
}

export function RecoveryPage() {
  const { activeOrg } = useAuth();
  const canEdit = activeOrg ? ['owner', 'admin', 'engineer'].includes(activeOrg.role) : false;

  const [catalog, setCatalog] = useState<CatalogAction[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState('');
  const [bundle, setBundle] = useState<IncidentRemediationBundle | null>(null);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyMethod, setVerifyMethod] = useState<'automated_target_check' | 'manual_confirmation' | 'metric_recovery'>(
    'automated_target_check'
  );
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifyResolution, setVerifyResolution] = useState('');
  const [verifying, setVerifying] = useState(false);

  const loadBase = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [catRes, incRes] = await Promise.all([
        apiFetch<{ items: CatalogAction[] }>('/remediation/catalog', { organizationId: activeOrg.id }),
        apiFetch<PaginatedResponse<Incident>>('/incidents?limit=30', { organizationId: activeOrg.id }),
      ]);
      setCatalog(catRes.items);
      setIncidents(incRes.items);
      if (!selectedIncidentId && incRes.items.length > 0) {
        setSelectedIncidentId(incRes.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Recovery Center');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, selectedIncidentId]);

  const loadBundle = useCallback(async () => {
    if (!activeOrg?.id || !selectedIncidentId) {
      setBundle(null);
      return;
    }
    try {
      const detail = await apiFetch<IncidentRemediationBundle>(`/incidents/${selectedIncidentId}`, {
        organizationId: activeOrg.id,
      });
      setBundle(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incident remediation details');
    }
  }, [activeOrg?.id, selectedIncidentId]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const handlePropose = async (catalogKey: string) => {
    if (!activeOrg?.id || !selectedIncidentId) return;
    setBusyId(catalogKey);
    setError(null);
    try {
      await apiFetch(`/incidents/${selectedIncidentId}/actions`, {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({ catalogKey }),
      });
      setNotice(`Proposed action "${catalogKey}" for selected incident.`);
      await loadBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to propose action');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (actionId: string, decision: 'approved' | 'rejected') => {
    if (!activeOrg?.id || !selectedIncidentId) return;
    setBusyId(actionId);
    setError(null);
    try {
      await apiFetch(`/incidents/${selectedIncidentId}/actions/${actionId}/approve`, {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({ decision, comment: `${decision} in Recovery Center` }),
      });
      setNotice(`Action marked ${decision}.`);
      await loadBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleExecute = async (actionId: string) => {
    if (!activeOrg?.id || !selectedIncidentId) return;
    setBusyId(actionId);
    setError(null);
    try {
      await apiFetch(`/incidents/${selectedIncidentId}/actions/${actionId}/execute`, {
        method: 'POST',
        organizationId: activeOrg.id,
      });
      setNotice('Action execution completed.');
      await loadBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefreshPr = async (execId: string) => {
    if (!activeOrg?.id || !selectedIncidentId) return;
    try {
      await apiFetch(`/incidents/${selectedIncidentId}/executions/${execId}/refresh-pr`, {
        method: 'POST',
        organizationId: activeOrg.id,
      });
      setNotice('Refreshed GitHub Pull Request status.');
      await loadBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh PR status');
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id || !selectedIncidentId) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await apiFetch<{ verified: boolean }>(`/incidents/${selectedIncidentId}/verify-recovery`, {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          method: verifyMethod,
          notes: verifyNotes.trim() || undefined,
          resolutionSummary: verifyResolution.trim() || undefined,
        }),
      });
      setVerifyOpen(false);
      setNotice(res.verified ? 'Recovery verified and incident resolved.' : 'Recovery check did NOT pass.');
      await loadBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery verification failed');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Recovery & Remediation Center
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Approve, execute, audit, and verify recovery actions with explicit SIMULATED vs real adapter boundaries.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadBundle()}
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

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          {/* Incident Selector */}
          <SectionCard
            title="Active Incident Remediation Queue"
            action={
              bundle &&
              canEdit && (
                <button
                  type="button"
                  onClick={() => setVerifyOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verify Recovery
                </button>
              )
            }
          >
            {incidents.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="No incidents in organization"
                description="Remediation workflows attach to active or historical incidents."
              />
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={selectedIncidentId}
                    onChange={(e) => setSelectedIncidentId(e.target.value)}
                    className="flex-1 min-w-[260px] rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {incidents.map((inc) => (
                      <option key={inc.id} value={inc.id}>
                        [{inc.severity.toUpperCase()}] {inc.title} ({inc.status})
                      </option>
                    ))}
                  </select>
                  {bundle && (
                    <div className="flex items-center gap-3">
                      <SeverityText severity={bundle.incident.severity} />
                      <StatusIndicator status={bundle.incident.status} />
                      <Link
                        to={`/app/incidents/${bundle.incident.id}`}
                        className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Open Incident →
                      </Link>
                    </div>
                  )}
                </div>

                {bundle && (
                  <div className="grid gap-6 lg:grid-cols-2">
                    <div className="space-y-3">
                      <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
                        Proposed & Approved Actions ({bundle.recommendedActions.length})
                      </h3>
                      {bundle.recommendedActions.length === 0 ? (
                        <p className="text-slate-500 dark:text-zinc-400">
                          No actions proposed for this incident yet. Propose one from the Action Catalog below.
                        </p>
                      ) : (
                        bundle.recommendedActions.map((act) => (
                          <div key={act.id} className="rounded-md border border-slate-200 p-3 dark:border-zinc-800">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-zinc-100">
                                {act.name}
                                {act.action_mode === 'simulation' && (
                                  <span className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                    SIMULATED
                                  </span>
                                )}
                              </span>
                              <StatusIndicator status={act.status} />
                            </div>
                            <p className="mt-1 text-slate-600 dark:text-zinc-400">{act.description}</p>
                            <p className="mt-1 font-mono text-[10px] text-slate-500">
                              Rollback: {act.rollback_guidance}
                            </p>
                            {canEdit && (
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                {act.status === 'proposed' && act.approval_required && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyId === act.id}
                                      onClick={() => void handleDecision(act.id, 'approved')}
                                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-500"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyId === act.id}
                                      onClick={() => void handleDecision(act.id, 'rejected')}
                                      className="inline-flex items-center gap-1 rounded border border-rose-300 px-2.5 py-1 font-medium text-rose-700 dark:border-rose-800 dark:text-rose-300"
                                    >
                                      <XCircle className="h-3 w-3" />
                                      Reject
                                    </button>
                                  </>
                                )}
                                {(act.status === 'approved' || (!act.approval_required && act.status === 'proposed')) && (
                                  <button
                                    type="button"
                                    disabled={busyId === act.id}
                                    onClick={() => void handleExecute(act.id)}
                                    className="inline-flex items-center gap-1 rounded bg-slate-900 px-3 py-1 font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
                                  >
                                    <Play className="h-3 w-3" />
                                    {busyId === act.id ? 'Running…' : 'Execute'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="space-y-3">
                      <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
                        Executions & Verifications
                      </h3>
                      {bundle.remediationExecutions.map((exec) => {
                        const rawPrUrl =
                          typeof exec.result_payload?.prUrl === 'string' ? exec.result_payload.prUrl : null;
                        const prUrl = rawPrUrl && rawPrUrl.startsWith('https://') ? rawPrUrl : null;
                        return (
                          <div key={exec.id} className="rounded-md border border-slate-200 p-3 dark:border-zinc-800">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold">
                                {exec.action_name || exec.adapter_name}
                                {exec.is_simulated ? ' [SIMULATED]' : ''}
                              </span>
                              <StatusIndicator status={exec.status} />
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500">{formatDateTime(exec.started_at)}</p>
                            {prUrl && (
                              <div className="mt-2 flex items-center gap-3">
                                <a
                                  href={prUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline"
                                >
                                  <GitPullRequest className="h-3.5 w-3.5" />
                                  Open GitHub PR
                                </a>
                                <button
                                  type="button"
                                  onClick={() => void handleRefreshPr(exec.id)}
                                  className="rounded border border-slate-200 px-2 py-0.5 text-[11px] dark:border-zinc-700"
                                >
                                  Refresh PR
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {bundle.recoveryVerifications.map((v) => (
                        <div
                          key={v.id}
                          className="rounded-md border border-emerald-300 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30"
                        >
                          <div className="flex items-center justify-between font-semibold">
                            <span>Recovery Verification ({v.verification_method})</span>
                            <StatusIndicator status={v.verified ? 'verified' : 'failed'} />
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-zinc-400">
                            {formatDateTime(v.verified_at)}
                            {v.verified_by_name ? ` · by ${v.verified_by_name}` : ''}
                          </p>
                        </div>
                      ))}

                      {bundle.remediationExecutions.length === 0 && bundle.recoveryVerifications.length === 0 && (
                        <p className="text-slate-500 dark:text-zinc-400">No executions or verifications recorded yet.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </SectionCard>

          {/* Action Catalog */}
          <SectionCard
            title="Controlled Action Catalog"
            subtitle="All actions carry explicit risk tiers, RBAC permissions, preconditions, and rollback plans."
          >
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {catalog.map((item) => (
                <div
                  key={item.catalogKey}
                  className="flex flex-col justify-between rounded-md border border-slate-200 p-4 text-xs dark:border-zinc-800"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-zinc-100">{item.name}</h3>
                      {item.actionMode === 'simulation' && (
                        <span className="shrink-0 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                          SIMULATED
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-slate-600 dark:text-zinc-400">{item.description}</p>
                    <p className="mt-2 font-mono text-[10px] text-slate-500">
                      Risk: {item.riskLevel.toUpperCase()} · Roles: {item.requiredPermissions.join(', ')}
                    </p>
                  </div>
                  {canEdit && selectedIncidentId && (
                    <button
                      type="button"
                      disabled={busyId === item.catalogKey}
                      onClick={() => void handlePropose(item.catalogKey)}
                      className="mt-4 w-full rounded-md border border-slate-300 py-1.5 font-medium text-slate-800 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      {busyId === item.catalogKey ? 'Proposing…' : 'Propose for Selected Incident'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </SectionCard>
        </>
      )}

      <Modal open={verifyOpen} onClose={() => setVerifyOpen(false)} title="Independent Recovery Verification">
        <form onSubmit={(e) => void handleVerifySubmit(e)} className="space-y-3 text-xs">
          <label className="block">
            <span className="font-medium text-slate-700 dark:text-zinc-300">Method</span>
            <select
              value={verifyMethod}
              onChange={(e) => setVerifyMethod(e.target.value as typeof verifyMethod)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="automated_target_check">Automated Target Probe</option>
              <option value="manual_confirmation">Manual Confirmation</option>
              <option value="metric_recovery">Metric Recovery Confirmation</option>
            </select>
          </label>
          <label className="block">
            <span className="font-medium text-slate-700 dark:text-zinc-300">Resolution Summary</span>
            <input
              type="text"
              value={verifyResolution}
              onChange={(e) => setVerifyResolution(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>
          <label className="block">
            <span className="font-medium text-slate-700 dark:text-zinc-300">Notes</span>
            <textarea
              rows={2}
              value={verifyNotes}
              onChange={(e) => setVerifyNotes(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setVerifyOpen(false)} className="rounded border px-3 py-1.5">
              Cancel
            </button>
            <button
              type="submit"
              disabled={verifying}
              className="rounded bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-500"
            >
              {verifying ? 'Verifying…' : 'Confirm Recovery'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

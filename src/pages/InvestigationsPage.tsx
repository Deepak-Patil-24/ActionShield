import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Brain, GitCompare, RefreshCw, Sparkles } from 'lucide-react';
import { Link, useRouter } from '../components/Router.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  SectionCard,
  SeverityText,
  StatusIndicator,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { ApiError, apiFetch } from '../services/api.ts';
import type {
  Incident,
  IncidentInvestigation,
  PaginatedResponse,
} from '../types/reliant.ts';
import { formatDateTime } from '../utils/format.ts';

interface ComparisonResult {
  versionA: IncidentInvestigation;
  versionB: IncidentInvestigation;
  differences: {
    probableRootCauseChanged: boolean;
    confidenceChanged: boolean;
    hindsightUsedChanged: boolean;
    modelChanged: boolean;
  };
}

export function InvestigationsPage() {
  const { activeOrg } = useAuth();
  const { search } = useRouter();
  const canEdit = activeOrg ? ['owner', 'admin', 'engineer'].includes(activeOrg.role) : false;

  const initialIncidentId = new URLSearchParams(search).get('incidentId') || '';

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState(initialIncidentId);
  const [investigations, setInvestigations] = useState<IncidentInvestigation[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);

  const [compareVA, setCompareVA] = useState<number | ''>('');
  const [compareVB, setCompareVB] = useState<number | ''>('');
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);

  const [additionalContext, setAdditionalContext] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingInvs, setLoadingInvs] = useState(false);
  const [running, setRunning] = useState(false);
  const [memoryPrompt, setMemoryPrompt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadIncidents = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoadingList(true);
    try {
      const res = await apiFetch<PaginatedResponse<Incident>>('/incidents?limit=50', {
        organizationId: activeOrg.id,
      });
      setIncidents(res.items);
      if (!selectedIncidentId && res.items.length > 0) {
        setSelectedIncidentId(res.items[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incidents');
    } finally {
      setLoadingList(false);
    }
  }, [activeOrg?.id, selectedIncidentId]);

  const loadInvestigations = useCallback(async () => {
    if (!activeOrg?.id || !selectedIncidentId) {
      setInvestigations([]);
      return;
    }
    setLoadingInvs(true);
    setError(null);
    setComparison(null);
    try {
      const res = await apiFetch<{ items: IncidentInvestigation[] }>(
        `/incidents/${selectedIncidentId}/investigations`,
        { organizationId: activeOrg.id }
      );
      setInvestigations(res.items);
      setSelectedVersion(res.items[0]?.version ?? null);
      if (res.items.length >= 2) {
        setCompareVA(res.items[res.items.length - 1].version);
        setCompareVB(res.items[0].version);
      } else {
        setCompareVA('');
        setCompareVB('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load investigations');
    } finally {
      setLoadingInvs(false);
    }
  }, [activeOrg?.id, selectedIncidentId]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

  useEffect(() => {
    void loadInvestigations();
  }, [loadInvestigations]);

  const handleRun = async (allowWithoutMemory = false) => {
    if (!activeOrg?.id || !selectedIncidentId) return;
    setRunning(true);
    setError(null);
    setMemoryPrompt(null);
    try {
      await apiFetch(`/incidents/${selectedIncidentId}/investigations`, {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          allowWithoutMemory,
          additionalContext: additionalContext.trim() || undefined,
        }),
      });
      setAdditionalContext('');
      await loadInvestigations();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'HINDSIGHT_NOT_CONFIGURED' || err.code === 'HINDSIGHT_RECALL_FAILED')
      ) {
        setMemoryPrompt(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Investigation failed');
      }
    } finally {
      setRunning(false);
    }
  };

  const handleCompare = async () => {
    if (!activeOrg?.id || !selectedIncidentId || compareVA === '' || compareVB === '') return;
    setError(null);
    try {
      const res = await apiFetch<ComparisonResult>(
        `/incidents/${selectedIncidentId}/investigations/compare?vA=${compareVA}&vB=${compareVB}`,
        { organizationId: activeOrg.id }
      );
      setComparison(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compare versions');
    }
  };

  const activeInv = investigations.find((i) => i.version === selectedVersion) || investigations[0] || null;
  const activeIncident = incidents.find((i) => i.id === selectedIncidentId) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            AI Investigation Center
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Evidence-grounded Gemini investigation runs separating verified facts, inferences, hypotheses, and Hindsight memory context.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadInvestigations()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {memoryPrompt && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Hindsight Memory Recall Required or Explicit Consent Needed</p>
          <p className="mt-1">{memoryPrompt}</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={running}
              onClick={() => void handleRun(true)}
              className="rounded-md bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-600"
            >
              Confirm: Run Gemini Without Memory
            </button>
            <button
              type="button"
              onClick={() => setMemoryPrompt(null)}
              className="rounded-md border border-amber-400 px-3 py-1.5"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Incident Selector + Trigger */}
      <SectionCard title="Select Incident to Investigate">
        {loadingList ? (
          <LoadingSkeleton rows={2} />
        ) : incidents.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="No incidents available"
            description="Declare or monitor an incident first, then run a Gemini + Hindsight investigation here."
            action={
              <Link
                to="/app/incidents"
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-sky-500 dark:text-zinc-950"
              >
                Go to Incidents
              </Link>
            }
          />
        ) : (
          <div className="space-y-3 text-xs">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block">
                <span className="font-medium text-slate-700 dark:text-zinc-300">Incident</span>
                <select
                  value={selectedIncidentId}
                  onChange={(e) => setSelectedIncidentId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      [{inc.severity.toUpperCase()}] {inc.title} ({inc.status})
                    </option>
                  ))}
                </select>
              </label>

              {canEdit && (
                <label className="block">
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    Additional Investigator Context (Optional)
                  </span>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      value={additionalContext}
                      onChange={(e) => setAdditionalContext(e.target.value)}
                      placeholder="Optional operator context or hypotheses to test…"
                      className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      disabled={running || !selectedIncidentId}
                      onClick={() => void handleRun(false)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {running ? 'Running…' : 'Run Investigation'}
                    </button>
                  </div>
                </label>
              )}
            </div>

            {activeIncident && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex items-center gap-3">
                  <SeverityText severity={activeIncident.severity} />
                  <StatusIndicator status={activeIncident.status} />
                  <span className="text-slate-600 dark:text-zinc-400">{activeIncident.target_name || 'Org-wide'}</span>
                </div>
                <Link
                  to={`/app/incidents/${activeIncident.id}`}
                  className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Open Incident Workspace →
                </Link>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      {selectedIncidentId && (
        <>
          {loadingInvs ? (
            <LoadingSkeleton rows={6} />
          ) : investigations.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No investigations recorded for this incident"
              description="Click 'Run Investigation' above to query Hindsight Memory and generate a structured Gemini analysis."
            />
          ) : (
            <div className="grid gap-6 lg:grid-cols-4">
              {/* Version Sidebar */}
              <div className="space-y-4">
                <SectionCard title="Investigation Versions">
                  <div className="space-y-2">
                    {investigations.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setSelectedVersion(inv.version)}
                        className={`w-full rounded-md border p-2.5 text-left text-xs transition-colors ${
                          activeInv?.version === inv.version
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-sky-500 dark:bg-zinc-800'
                            : 'border-slate-200 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-950'
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>Version {inv.version}</span>
                          <span className="font-mono text-[10px] uppercase">{inv.confidence_level || inv.status}</span>
                        </div>
                        <p className="mt-1 text-[11px] opacity-80">
                          {inv.hindsight_recall_used ? 'Hindsight Recall Used' : 'No Memory Recall'}
                        </p>
                        <p className="mt-0.5 text-[10px] opacity-70">{formatDateTime(inv.created_at)}</p>
                      </button>
                    ))}
                  </div>
                </SectionCard>

                {investigations.length >= 2 && (
                  <SectionCard title="Compare Versions">
                    <div className="space-y-2 text-xs">
                      <select
                        value={compareVA}
                        onChange={(e) => setCompareVA(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        {investigations.map((i) => (
                          <option key={i.id} value={i.version}>
                            Version {i.version} ({i.hindsight_recall_used ? 'With Memory' : 'No Memory'})
                          </option>
                        ))}
                      </select>
                      <select
                        value={compareVB}
                        onChange={(e) => setCompareVB(Number(e.target.value))}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-950"
                      >
                        {investigations.map((i) => (
                          <option key={i.id} value={i.version}>
                            Version {i.version} ({i.hindsight_recall_used ? 'With Memory' : 'No Memory'})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleCompare()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <GitCompare className="h-3.5 w-3.5" />
                        Compare v{compareVA} vs v{compareVB}
                      </button>
                    </div>
                  </SectionCard>
                )}
              </div>

              {/* Main Investigation Inspector */}
              <div className="space-y-6 lg:col-span-3">
                {comparison && (
                  <SectionCard
                    title={`Version Comparison: v${comparison.versionA.version} vs v${comparison.versionB.version}`}
                  >
                    <div className="grid gap-4 sm:grid-cols-2 text-xs">
                      <div className="rounded border border-slate-200 p-3 dark:border-zinc-800">
                        <p className="font-semibold">
                          v{comparison.versionA.version} ·{' '}
                          {comparison.versionA.hindsight_recall_used ? 'With Hindsight Memory' : 'Without Memory'}
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-zinc-400">
                          Confidence: {comparison.versionA.confidence_level || '—'} · Latency:{' '}
                          {comparison.versionA.latency_ms ?? '—'}ms
                        </p>
                        <p className="mt-2 font-medium text-slate-800 dark:text-zinc-200">
                          {comparison.versionA.probable_root_cause}
                        </p>
                      </div>
                      <div className="rounded border border-slate-200 p-3 dark:border-zinc-800">
                        <p className="font-semibold">
                          v{comparison.versionB.version} ·{' '}
                          {comparison.versionB.hindsight_recall_used ? 'With Hindsight Memory' : 'Without Memory'}
                        </p>
                        <p className="mt-1 text-slate-600 dark:text-zinc-400">
                          Confidence: {comparison.versionB.confidence_level || '—'} · Latency:{' '}
                          {comparison.versionB.latency_ms ?? '—'}ms
                        </p>
                        <p className="mt-2 font-medium text-slate-800 dark:text-zinc-200">
                          {comparison.versionB.probable_root_cause}
                        </p>
                      </div>
                    </div>
                  </SectionCard>
                )}

                {activeInv && (
                  <SectionCard
                    title={`Investigation v${activeInv.version}`}
                    subtitle={`Provider: ${activeInv.provider} (${activeInv.model_name}) · Latency: ${
                      activeInv.latency_ms ?? '—'
                    }ms`}
                    action={
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-600 dark:text-zinc-300">
                        <Brain className="h-3.5 w-3.5" />
                        {activeInv.hindsight_recall_used ? 'Hindsight Recall Active' : 'Memory Recall Skipped'}
                      </span>
                    }
                  >
                    {activeInv.status === 'failed' ? (
                      <ErrorBanner message={activeInv.error_message || 'Investigation failed'} />
                    ) : (
                      <div className="space-y-5 text-xs">
                        {!activeInv.hindsight_recall_used && activeInv.hindsight_skipped_reason && (
                          <div className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{activeInv.hindsight_skipped_reason}</span>
                          </div>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="rounded-md border border-slate-200 p-3.5 dark:border-zinc-800">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                              Probable Root Cause
                            </p>
                            <p className="mt-1.5 font-medium text-slate-900 dark:text-zinc-100">
                              {activeInv.probable_root_cause || '—'}
                            </p>
                          </div>
                          <div className="rounded-md border border-slate-200 p-3.5 dark:border-zinc-800">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                              Confidence: {activeInv.confidence_level?.toUpperCase() || '—'}
                            </p>
                            <p className="mt-1.5 text-slate-700 dark:text-zinc-300">
                              {activeInv.confidence_explanation || '—'}
                            </p>
                          </div>
                        </div>

                        <div>
                          <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
                            Supporting Evidence (Observed Facts vs Inferences vs Hypotheses)
                          </h3>
                          <div className="mt-2 space-y-2">
                            {(activeInv.supporting_evidence || []).map((ev, idx) => (
                              <div
                                key={idx}
                                className="flex items-start justify-between gap-3 rounded border border-slate-200 p-2.5 dark:border-zinc-800"
                              >
                                <div>
                                  <span className="font-mono text-[10px] font-semibold uppercase text-sky-700 dark:text-sky-400">
                                    {ev.category.replace(/_/g, ' ')}
                                  </span>
                                  <p className="mt-0.5 text-slate-800 dark:text-zinc-200">{ev.fact}</p>
                                </div>
                                <span className="shrink-0 font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                                  {ev.source}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <h3 className="font-semibold text-slate-900 dark:text-zinc-100">Alternative Hypotheses</h3>
                            <ul className="mt-2 space-y-2">
                              {(activeInv.alternative_hypotheses || []).map((h, i) => (
                                <li key={i} className="rounded border border-slate-200 p-2.5 dark:border-zinc-800">
                                  <span className="font-medium text-slate-900 dark:text-zinc-100">
                                    [{h.likelihood}] {h.hypothesis}
                                  </span>
                                  <p className="mt-1 text-slate-600 dark:text-zinc-400">{h.reasoning}</p>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div>
                            <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
                              Missing Evidence & Unknowns
                            </h3>
                            <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-700 dark:text-zinc-300">
                              {(activeInv.missing_evidence || []).map((m, i) => (
                                <li key={i}>{m}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        {activeInv.memory_comparison && (
                          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
                            <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
                              Hindsight Memory Comparison ({activeInv.memory_comparison.memoriesEvaluated} evaluated ·{' '}
                              {activeInv.memory_comparison.isComparable ? 'Comparable' : 'Limited comparability'})
                            </h3>
                            <p className="mt-1 text-slate-700 dark:text-zinc-300">
                              {activeInv.memory_comparison.similarIncidentsSummary}
                            </p>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <div>
                                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  What Worked Previously
                                </p>
                                <ul className="mt-1 list-disc pl-4 text-slate-600 dark:text-zinc-400">
                                  {activeInv.memory_comparison.whatWorkedPreviously.map((w, i) => (
                                    <li key={i}>{w}</li>
                                  ))}
                                </ul>
                              </div>
                              <div>
                                <p className="font-semibold text-rose-700 dark:text-rose-400">What Failed Previously</p>
                                <ul className="mt-1 list-disc pl-4 text-slate-600 dark:text-zinc-400">
                                  {activeInv.memory_comparison.whatFailedPreviously.map((w, i) => (
                                    <li key={i}>{w}</li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
                              Recommended Diagnostic Checks
                            </h3>
                            <ul className="mt-2 space-y-2">
                              {(activeInv.diagnostic_checks || []).map((d, i) => (
                                <li key={i} className="rounded border border-slate-200 p-2.5 dark:border-zinc-800">
                                  <span className="font-medium">{d.title}</span>{' '}
                                  <span className="font-mono text-[10px] text-slate-500">({d.catalogKey})</span>
                                  <p className="mt-1 text-slate-600 dark:text-zinc-400">{d.reason}</p>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div>
                            <h3 className="font-semibold text-slate-900 dark:text-zinc-100">
                              Recommended Mitigation Steps
                            </h3>
                            <ul className="mt-2 space-y-2">
                              {(activeInv.mitigation_steps || []).map((m, i) => (
                                <li key={i} className="rounded border border-slate-200 p-2.5 dark:border-zinc-800">
                                  <div className="flex items-center justify-between">
                                    <span className="font-medium">{m.title}</span>
                                    <span className="font-mono text-[10px] uppercase text-slate-500">
                                      {m.riskLevel} risk
                                    </span>
                                  </div>
                                  <p className="mt-1 text-slate-600 dark:text-zinc-400">{m.description}</p>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-zinc-800">
                          <div>
                            <h3 className="font-semibold text-slate-900 dark:text-zinc-100">Rollback Guidance</h3>
                            <p className="mt-1 text-slate-700 dark:text-zinc-300">
                              {activeInv.rollback_guidance || '—'}
                            </p>
                          </div>
                          <div>
                            <h3 className="font-semibold text-slate-900 dark:text-zinc-100">Verification Steps</h3>
                            <ul className="mt-1 list-disc pl-4 text-slate-700 dark:text-zinc-300">
                              {(activeInv.verification_steps || []).map((v, i) => (
                                <li key={i}>{v}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    )}
                  </SectionCard>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

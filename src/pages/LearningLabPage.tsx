import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { Link } from '../components/Router.tsx';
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

interface LearningLabCompareResult {
  baseline: {
    investigation: IncidentInvestigation;
    recalledMemories: unknown[];
  };
  memoryAssisted: {
    investigation: IncidentInvestigation;
    recalledMemories: Array<{ id: string; text: string; score?: number | null }>;
  };
  comparison: {
    baselineRecallUsed: boolean;
    memoryAssistedRecallUsed: boolean;
    recalledMemoryCount: number;
    baselineConfidence: string | null;
    memoryAssistedConfidence: string | null;
    baselineLatencyMs: number | null;
    memoryAssistedLatencyMs: number | null;
  };
}

export function LearningLabPage() {
  const { activeOrg, organizations, switchOrganization, refreshProfile } = useAuth();

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inv1Result, setInv1Result] = useState<IncidentInvestigation | null>(null);
  const [compareResult, setCompareResult] = useState<LearningLabCompareResult | null>(null);
  const [confirmRetain, setConfirmRetain] = useState(true);

  const demoOrg = organizations.find((o) => o.isDemo) || null;
  const inDemoOrg = Boolean(activeOrg?.isDemo);

  const loadSandboxIncidents = useCallback(async () => {
    if (!activeOrg?.id || !activeOrg.isDemo) {
      setIncidents([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PaginatedResponse<Incident>>('/incidents?limit=20&sortBy=first_detected_at&sortOrder=asc', {
        organizationId: activeOrg.id,
      });
      setIncidents(res.items);

      if (res.items[0]) {
        const invRes = await apiFetch<{ items: IncidentInvestigation[] }>(
          `/incidents/${res.items[0].id}/investigations`,
          { organizationId: activeOrg.id }
        ).catch(() => ({ items: [] }));
        setInv1Result(invRes.items[0] || null);
      } else {
        setInv1Result(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Learning Lab incidents');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, activeOrg?.isDemo]);

  useEffect(() => {
    void loadSandboxIncidents();
  }, [loadSandboxIncidents]);

  const handleInitializeDemo = async () => {
    setBusyStep('init');
    setError(null);
    try {
      const res = await apiFetch<{ organization: { id: string; name: string } }>('/learning-lab/initialize', {
        method: 'POST',
      });
      await refreshProfile();
      await switchOrganization(res.organization.id);
      setNotice(`Switched to isolated sandbox "${res.organization.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize Learning Lab sandbox');
    } finally {
      setBusyStep(null);
    }
  };

  const handleCreateScenario = async (scenarioKey: 'shopflow_incident_1' | 'shopflow_incident_2', relatedId?: string) => {
    if (!activeOrg?.id) return;
    setBusyStep(scenarioKey);
    setError(null);
    try {
      await apiFetch('/learning-lab/scenarios', {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          scenarioKey,
          relatedIncidentId: relatedId || null,
        }),
      });
      setNotice(`Created ${scenarioKey === 'shopflow_incident_1' ? 'ShopFlow Incident 1' : 'ShopFlow Incident 2'}.`);
      await loadSandboxIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Learning Lab scenario');
    } finally {
      setBusyStep(null);
    }
  };

  const handleInvestigateIncident1 = async (allowWithoutMemory = false) => {
    if (!activeOrg?.id || !incident1) return;
    setBusyStep('inv1');
    setError(null);
    try {
      const res = await apiFetch<{ investigation: IncidentInvestigation }>(
        `/incidents/${incident1.id}/investigations`,
        {
          method: 'POST',
          organizationId: activeOrg.id,
          body: JSON.stringify({ allowWithoutMemory }),
        }
      );
      setInv1Result(res.investigation);
      setNotice('Completed real Gemini + Hindsight Recall investigation on Incident 1.');
      await loadSandboxIncidents();
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'HINDSIGHT_NOT_CONFIGURED' || err.code === 'HINDSIGHT_RECALL_FAILED')) {
        setError(`${err.message} (Learning Lab requires live Hindsight Cloud or explicit consent.)`);
      } else {
        setError(err instanceof Error ? err.message : 'Investigation failed');
      }
    } finally {
      setBusyStep(null);
    }
  };

  const handleVerifyAndRetainIncident1 = async () => {
    if (!activeOrg?.id || !incident1) return;
    setBusyStep('retain1');
    setError(null);
    try {
      await apiFetch(`/incidents/${incident1.id}/verify-recovery`, {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          method: 'manual_confirmation',
          rootCauseHypothesis: 'PgBouncer transaction pool exhausted by long-running idle-in-transaction checkout sessions.',
          resolutionSummary: 'Reduced idle_in_transaction_session_timeout to 15s and increased PgBouncer default_pool_size to 150.',
          notes: 'Verified p99 latency dropped from 5120ms to 85ms and HTTP 500 rate returned to 0%.',
        }),
      });

      await apiFetch(`/hindsight/incidents/${incident1.id}/retain`, {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          confirmedByUser: confirmRetain,
          rootCauseVerified: true,
          rootCauseSummary:
            'PgBouncer connection pool exhaustion (100/100 active) driven by idle-in-transaction sessions; resolved by tuning idle_in_transaction_session_timeout=15s and expanding pool capacity.',
          verificationMethod: 'Operator verification + post-change latency drop from 5120ms to 85ms',
          actualOutcome: 'resolved_verified',
          notes: 'Key diagnostic signature: pgbouncer_cl_waiting > 50 with high idle_in_transaction count.',
        }),
      });

      setNotice('Verified recovery for Incident 1 and retained verified lesson in Hindsight Cloud!');
      await loadSandboxIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify and retain Incident 1');
    } finally {
      setBusyStep(null);
    }
  };

  const handleRunComparison = async () => {
    if (!activeOrg?.id || !incident2) return;
    setBusyStep('compare');
    setError(null);
    try {
      const res = await apiFetch<LearningLabCompareResult>(
        `/learning-lab/incidents/${incident2.id}/compare`,
        {
          method: 'POST',
          organizationId: activeOrg.id,
        }
      );
      setCompareResult(res);
      setNotice('Completed real side-by-side Gemini comparison (Baseline No-Memory vs Hindsight-Assisted).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Side-by-side comparison failed');
    } finally {
      setBusyStep(null);
    }
  };

  const handleResetLab = async () => {
    if (!activeOrg?.id) return;
    setBusyStep('reset');
    setError(null);
    try {
      const res = await apiFetch<{ newHindsightBankId: string }>('/learning-lab/reset', {
        method: 'POST',
        organizationId: activeOrg.id,
      });
      setCompareResult(null);
      setInv1Result(null);
      await refreshProfile();
      setNotice(`Learning Lab sandbox reset. Rotated to fresh empty Hindsight Bank: ${res.newHindsightBankId}`);
      await loadSandboxIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusyStep(null);
    }
  };

  const incident1 = incidents.find((i) => i.title.includes('Checkout API')) || incidents[0] || null;
  const incident2 = incidents.find((i) => i.title.includes('Order Fulfillment')) || incidents[1] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Memory Learning Lab
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Repeatable, sandboxed workflow demonstrating real Gemini + Hindsight learning from Incident 1 to Incident 2.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {inDemoOrg && activeOrg?.role === 'owner' && (
            <button
              type="button"
              disabled={busyStep === 'reset'}
              onClick={() => void handleResetLab()}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:bg-zinc-900 dark:text-rose-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {busyStep === 'reset' ? 'Resetting…' : 'Reset Demo Lab & Rotate Bank'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSandboxIncidents()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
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

      {!inDemoOrg ? (
        <SectionCard
          title="Isolated Reliant Demo Sandbox Required"
          subtitle="Demo scenarios and bank resets are strictly isolated from production organizations."
        >
          <EmptyState
            icon={FlaskConical}
            title={demoOrg ? 'Switch to your Reliant Demo Sandbox' : 'Initialize Reliant Demo Sandbox'}
            description="Your active workspace is a standard organization. Initialize or switch to the labeled 'Reliant Demo' sandbox to run the ShopFlow Incident 1 -> Retain -> Incident 2 comparison workflow safely."
            action={
              <button
                type="button"
                disabled={busyStep === 'init'}
                onClick={() =>
                  demoOrg ? void switchOrganization(demoOrg.id) : void handleInitializeDemo()
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
              >
                <FlaskConical className="h-4 w-4" />
                {busyStep === 'init'
                  ? 'Initializing…'
                  : demoOrg
                    ? `Switch to ${demoOrg.name}`
                    : 'Initialize Reliant Demo Sandbox'}
              </button>
            }
          />
        </SectionCard>
      ) : loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <strong>Active Sandbox:</strong> {activeOrg?.name} · Dedicated Hindsight Bank:{' '}
            <span className="font-mono">{activeOrg?.hindsightBankId}</span>. Every step executes real database writes,
            real Hindsight Cloud operations, and real Gemini API calls.
          </div>

          {/* Guided 5-Step Workflow */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {/* Step 1 */}
            <SectionCard title="1. Create Incident 1 (Baseline)" subtitle="ShopFlow Checkout PgBouncer Saturation">
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-zinc-400">
                  Creates a realistic HTTP 500 saturation incident with PgBouncer telemetry while the demo Hindsight bank is empty.
                </p>
                {incident1 ? (
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex items-center justify-between">
                      <SeverityText severity={incident1.severity} />
                      <StatusIndicator status={incident1.status} />
                    </div>
                    <Link to={`/app/incidents/${incident1.id}`} className="mt-1 block font-semibold hover:underline">
                      {incident1.title}
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyStep === 'shopflow_incident_1'}
                    onClick={() => void handleCreateScenario('shopflow_incident_1')}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
                  >
                    {busyStep === 'shopflow_incident_1' ? 'Creating…' : 'Create ShopFlow Incident 1'}
                  </button>
                )}
              </div>
            </SectionCard>

            {/* Step 2 */}
            <SectionCard title="2. Investigate Incident 1" subtitle="Recall (Empty Bank) + Gemini Analysis">
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-zinc-400">
                  Runs real Hindsight Recall (returns 0 memories) followed by structured Gemini root-cause analysis.
                </p>
                {inv1Result && (
                  <div className="rounded border border-slate-200 p-2.5 dark:border-zinc-800">
                    <p className="font-semibold">
                      v{inv1Result.version} · Confidence: {inv1Result.confidence_level || '—'}
                    </p>
                    <p className="mt-1 line-clamp-2 text-slate-600 dark:text-zinc-400">
                      {inv1Result.probable_root_cause}
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  disabled={!incident1 || busyStep === 'inv1'}
                  onClick={() => void handleInvestigateIncident1(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white py-2 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {busyStep === 'inv1' ? 'Investigating…' : inv1Result ? 'Re-run Investigation 1' : 'Run Investigation 1'}
                </button>
              </div>
            </SectionCard>

            {/* Step 3 */}
            <SectionCard title="3. Verify & Retain Outcome" subtitle="Persist Verified Fix to Hindsight Cloud">
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-zinc-400">
                  Verifies recovery for Incident 1 and retains the verified root cause + PgBouncer pool tuning fix in Hindsight.
                </p>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={confirmRetain}
                    onChange={(e) => setConfirmRetain(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span className="text-[11px] text-slate-700 dark:text-zinc-300">
                    Confirm human approval to retain verified Incident 1 outcome
                  </span>
                </label>
                <button
                  type="button"
                  disabled={!incident1 || !confirmRetain || busyStep === 'retain1'}
                  onClick={() => void handleVerifyAndRetainIncident1()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {busyStep === 'retain1' ? 'Verifying & Retaining…' : 'Verify & Retain to Hindsight'}
                </button>
              </div>
            </SectionCard>

            {/* Step 4 */}
            <SectionCard title="4. Create Incident 2 (Follow-Up)" subtitle="ShopFlow Orders API Timeout">
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-zinc-400">
                  Creates a subsequent related outage exhibiting similar PgBouncer exhaustion + webhook retry storm symptoms.
                </p>
                {incident2 ? (
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex items-center justify-between">
                      <SeverityText severity={incident2.severity} />
                      <StatusIndicator status={incident2.status} />
                    </div>
                    <Link to={`/app/incidents/${incident2.id}`} className="mt-1 block font-semibold hover:underline">
                      {incident2.title}
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyStep === 'shopflow_incident_2'}
                    onClick={() => void handleCreateScenario('shopflow_incident_2', incident1?.id)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
                  >
                    {busyStep === 'shopflow_incident_2' ? 'Creating…' : 'Create ShopFlow Incident 2'}
                  </button>
                )}
              </div>
            </SectionCard>

            {/* Step 5 */}
            <SectionCard
              title="5. Compare Without Memory vs With Hindsight"
              subtitle="Executes two real Gemini runs on Incident 2"
              className="md:col-span-2"
            >
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-zinc-400">
                  Run A queries Gemini with Hindsight Recall explicitly skipped. Run B recalls retained lessons from Incident 1 first and provides Hindsight memory context to Gemini.
                </p>
                <button
                  type="button"
                  disabled={!incident2 || busyStep === 'compare'}
                  onClick={() => void handleRunComparison()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-sky-500 dark:text-zinc-950"
                >
                  <Brain className="h-3.5 w-3.5" />
                  {busyStep === 'compare'
                    ? 'Running Both Gemini Investigations…'
                    : 'Run Real Side-by-Side Comparison'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </SectionCard>
          </div>

          {/* Side-by-Side Real Comparison Output */}
          {compareResult && (
            <SectionCard
              title="Real Side-by-Side Comparison Results (Incident 2)"
              subtitle={`Baseline recall: ${compareResult.comparison.baselineRecallUsed ? 'Yes' : 'No'} · Hindsight-assisted memories recalled: ${compareResult.comparison.recalledMemoryCount}`}
            >
              <div className="grid gap-6 lg:grid-cols-2 text-xs">
                <div className="rounded-lg border border-slate-200 p-4 dark:border-zinc-800">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-zinc-800">
                    <span className="font-bold text-slate-900 dark:text-zinc-100">
                      Run A: Baseline (Without Hindsight Memory)
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      Confidence: {compareResult.baseline.investigation.confidence_level || '—'} ·{' '}
                      {compareResult.baseline.investigation.latency_ms ?? '—'}ms
                    </span>
                  </div>
                  <p className="mt-3 font-semibold text-slate-800 dark:text-zinc-200">Probable Root Cause</p>
                  <p className="mt-1 text-slate-600 dark:text-zinc-400">
                    {compareResult.baseline.investigation.probable_root_cause}
                  </p>
                  <p className="mt-3 font-semibold text-slate-800 dark:text-zinc-200">Summary</p>
                  <p className="mt-1 text-slate-600 dark:text-zinc-400">
                    {compareResult.baseline.investigation.summary}
                  </p>
                </div>

                <div className="rounded-lg border border-sky-300 bg-sky-50/40 p-4 dark:border-sky-900/70 dark:bg-sky-950/20">
                  <div className="flex items-center justify-between border-b border-sky-200 pb-2 dark:border-sky-900/60">
                    <span className="font-bold text-sky-900 dark:text-sky-200">
                      Run B: Memory-Assisted ({compareResult.comparison.recalledMemoryCount} Memories Recalled)
                    </span>
                    <span className="font-mono text-[11px] text-sky-700 dark:text-sky-300">
                      Confidence: {compareResult.memoryAssisted.investigation.confidence_level || '—'} ·{' '}
                      {compareResult.memoryAssisted.investigation.latency_ms ?? '—'}ms
                    </span>
                  </div>
                  <p className="mt-3 font-semibold text-slate-800 dark:text-zinc-200">Probable Root Cause</p>
                  <p className="mt-1 text-slate-700 dark:text-zinc-300">
                    {compareResult.memoryAssisted.investigation.probable_root_cause}
                  </p>
                  <p className="mt-3 font-semibold text-slate-800 dark:text-zinc-200">Hindsight Memory Comparison</p>
                  <p className="mt-1 text-slate-700 dark:text-zinc-300">
                    {compareResult.memoryAssisted.investigation.memory_comparison?.similarIncidentsSummary || '—'}
                  </p>
                  {compareResult.memoryAssisted.recalledMemories.length > 0 && (
                    <div className="mt-3 rounded border border-sky-200 bg-white p-2.5 dark:border-sky-900/60 dark:bg-zinc-950">
                      <p className="font-semibold text-sky-800 dark:text-sky-300">Recalled Prior Memory Excerpt</p>
                      <p className="mt-1 line-clamp-4 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                        {compareResult.memoryAssisted.recalledMemories[0].text}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </SectionCard>
          )}
        </div>
      )}
    </div>
  );
}

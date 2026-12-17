import React, { useCallback, useEffect, useState } from 'react';
import { Brain, RefreshCw, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from '../components/Router.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  PaginationBar,
  SectionCard,
  StatusIndicator,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../services/api.ts';
import type { HindsightOperation, Incident, PaginatedResponse } from '../types/reliant.ts';
import { formatDateTime } from '../utils/format.ts';

interface HindsightStatusPayload {
  configured: boolean;
  connected: boolean;
  baseUrl: string;
  apiVersion?: string;
  error?: string;
  organizationBankId: string;
}

interface HindsightMemoryItem {
  id?: string;
  memory_id?: string;
  type?: string;
  fact_type?: string;
  text?: string;
  content?: string;
  context?: string;
  created_at?: string;
  occurred_start?: string;
  tags?: string[];
}

export function MemoryPage() {
  const { activeOrg } = useAuth();
  const canEdit = activeOrg ? ['owner', 'admin', 'engineer'].includes(activeOrg.role) : false;

  const [status, setStatus] = useState<HindsightStatusPayload | null>(null);
  const [memories, setMemories] = useState<HindsightMemoryItem[]>([]);
  const [memoriesError, setMemoriesError] = useState<string | null>(null);
  const [memQuery, setMemQuery] = useState('');
  const [memType, setMemType] = useState('');

  const [operations, setOperations] = useState<HindsightOperation[]>([]);
  const [opsTotal, setOpsTotal] = useState(0);
  const [opsOffset, setOpsOffset] = useState(0);

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [reflectQuery, setReflectQuery] = useState('');
  const [reflectBudget, setReflectBudget] = useState<'low' | 'mid' | 'high'>('mid');
  const [reflectIncidentId, setReflectIncidentId] = useState('');
  const [reflecting, setReflecting] = useState(false);
  const [reflectResult, setReflectResult] = useState<{
    text: string;
    durationMs: number;
    basedOn: unknown;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const memQs = new URLSearchParams({ limit: '25', offset: '0' });
      if (memQuery.trim()) memQs.set('q', memQuery.trim());
      if (memType) memQs.set('type', memType);

      const [stRes, memRes, opRes, incRes] = await Promise.all([
        apiFetch<HindsightStatusPayload>('/hindsight/status', { organizationId: activeOrg.id }),
        apiFetch<{
          configured: boolean;
          connected: boolean;
          items: HindsightMemoryItem[];
          error?: string;
        }>(`/hindsight/memories?${memQs.toString()}`, { organizationId: activeOrg.id }),
        apiFetch<PaginatedResponse<HindsightOperation>>(
          `/hindsight/operations?limit=15&offset=${opsOffset}`,
          { organizationId: activeOrg.id }
        ),
        apiFetch<PaginatedResponse<Incident>>('/incidents?limit=25', {
          organizationId: activeOrg.id,
        }).catch(() => ({ items: [], pagination: { total: 0, limit: 25, offset: 0, hasMore: false } })),
      ]);

      setStatus(stRes);
      setMemories(memRes.items || []);
      setMemoriesError(memRes.error || null);
      setOperations(opRes.items);
      setOpsTotal(opRes.pagination.total);
      setIncidents(incRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Hindsight Memory Center');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, memQuery, memType, opsOffset]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleReflect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id || !reflectQuery.trim()) return;
    setReflecting(true);
    setError(null);
    setReflectResult(null);
    try {
      const res = await apiFetch<{ text: string; durationMs: number; basedOn: unknown }>('/hindsight/reflect', {
        method: 'POST',
        organizationId: activeOrg.id,
        body: JSON.stringify({
          query: reflectQuery.trim(),
          budget: reflectBudget,
          incidentId: reflectIncidentId || undefined,
        }),
      });
      setReflectResult(res);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hindsight Reflect failed');
    } finally {
      setReflecting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Hindsight Memory Center
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Inspect tenant-isolated Hindsight Cloud memory banks, run Reflect queries, and audit Retain/Recall/Reflect operations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadData()} onDismiss={() => setError(null)} />}

      {/* Live Hindsight Connection Banner */}
      {loading && !status ? (
        <LoadingSkeleton rows={3} />
      ) : (
        status && (
          <SectionCard
            title="Hindsight Cloud Connection Status"
            subtitle={`Active Organization Memory Bank: ${status.organizationBankId}`}
            action={<StatusIndicator status={status.connected ? 'connected' : status.configured ? 'error' : 'not_configured'} label={status.connected ? 'Connected' : status.configured ? 'Connection Error' : 'Not Connected'} />}
          >
            <div className="grid gap-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-500 dark:text-zinc-400">Endpoint Base URL</p>
                <p className="mt-1 font-mono text-slate-900 dark:text-zinc-100">{status.baseUrl}</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-zinc-400">API Version</p>
                <p className="mt-1 font-mono text-slate-900 dark:text-zinc-100">{status.apiVersion || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-zinc-400">Configuration State</p>
                <p className="mt-1 text-slate-900 dark:text-zinc-100">
                  {status.connected
                    ? 'Live Hindsight API reachable and verified.'
                    : status.error || 'Set HINDSIGHT_API_KEY and HINDSIGHT_BASE_URL in server environment.'}
                </p>
              </div>
            </div>
          </SectionCard>
        )
      )}

      {/* Hindsight Reflect + Quality Rules */}
      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard
          title="Hindsight Reflect Synthesis"
          subtitle="Ask Hindsight to synthesize patterns across retained incidents in this organization bank."
          className="lg:col-span-2"
        >
          <form onSubmit={(e) => void handleReflect(e)} className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="font-medium text-slate-700 dark:text-zinc-300">Reflection Budget</span>
                <select
                  value={reflectBudget}
                  onChange={(e) => setReflectBudget(e.target.value as 'low' | 'mid' | 'high')}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="low">Low (Fast)</option>
                  <option value="mid">Mid (Balanced)</option>
                  <option value="high">High (Deep Multi-Incident)</option>
                </select>
              </label>
              <label className="block">
                <span className="font-medium text-slate-700 dark:text-zinc-300">Link to Incident (Optional)</span>
                <select
                  value={reflectIncidentId}
                  onChange={(e) => setReflectIncidentId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="">General Organization Query</option>
                  {incidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      {inc.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="font-medium text-slate-700 dark:text-zinc-300">Query *</span>
              <textarea
                required
                rows={2}
                value={reflectQuery}
                onChange={(e) => setReflectQuery(e.target.value)}
                placeholder="e.g., What database connection pool fixes worked during traffic spikes, and which mitigations failed?"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>

            <button
              type="submit"
              disabled={!canEdit || reflecting || !status?.connected}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-500 dark:text-zinc-950"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {reflecting ? 'Querying Hindsight Reflect…' : 'Run Hindsight Reflect'}
            </button>
          </form>

          {reflectResult && (
            <div className="mt-4 rounded-md border border-sky-200 bg-sky-50/70 p-4 text-xs dark:border-sky-900/60 dark:bg-sky-950/30">
              <div className="flex items-center justify-between font-semibold text-sky-900 dark:text-sky-200">
                <span>Reflect Response</span>
                <span className="font-mono text-[11px]">{reflectResult.durationMs}ms</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-zinc-200">
                {reflectResult.text}
              </p>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Memory Quality Guardrails" subtitle="How Reliant prevents false memory loops">
          <ul className="space-y-2.5 text-xs text-slate-600 dark:text-zinc-400">
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Unresolved incidents cannot be retained with the resolved_verified outcome tag.</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Every Retain write requires an independent passing recovery verification record and explicit user confirmation.</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Simulated remediation actions are tagged SIMULATED and never stored as real production fixes.</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Memories are isolated per organization via dedicated Hindsight Bank IDs and redacted before Retain.</span>
            </li>
          </ul>
        </SectionCard>
      </div>

      {/* Stored Bank Memories */}
      <SectionCard
        title="Bank Memories Browser"
        subtitle="Live documents and extracted facts stored in this organization's Hindsight memory bank"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={memQuery}
                onChange={(e) => setMemQuery(e.target.value)}
                placeholder="Search memories…"
                className="rounded-md border border-slate-200 bg-white py-1 pr-2.5 pl-8 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <select
              value={memType}
              onChange={(e) => setMemType(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            >
              <option value="">All Memory Types</option>
              <option value="experience">Experience</option>
              <option value="world">World Fact</option>
              <option value="observation">Observation</option>
            </select>
          </div>
        }
      >
        {memoriesError ? (
          <EmptyState
            icon={Brain}
            title="Hindsight Bank Unavailable"
            description={memoriesError}
          />
        ) : memories.length === 0 ? (
          <EmptyState
            icon={Brain}
            title="No memories stored in this bank yet"
            description="Resolve and verify an incident, then explicitly retain its verified outcome from the Incident Workspace or Memory Learning Lab."
          />
        ) : (
          <div className="space-y-3">
            {memories.map((m, idx) => (
              <div key={m.id || m.memory_id || idx} className="rounded-md border border-slate-200 p-3.5 text-xs dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase text-sky-700 dark:text-sky-400">
                    {m.type || m.fact_type || 'memory'} · {m.id || m.memory_id || 'record'}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {m.created_at ? formatDateTime(m.created_at) : ''}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-slate-800 dark:text-zinc-200">
                  {m.text || m.content || ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Operation History & Failures */}
      <SectionCard
        title="Hindsight Operation Log"
        subtitle={`${opsTotal} recorded Retain, Recall, Reflect, and Bank provisioning operations (including failures)`}
      >
        {operations.length === 0 ? (
          <EmptyState
            icon={Brain}
            title="No Hindsight operations logged yet"
            description="Operations appear here whenever an AI investigation runs Recall or an engineer executes Reflect or Retain."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="pb-2 font-medium">Operation</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Incident</th>
                    <th className="pb-2 font-medium">Duration</th>
                    <th className="pb-2 font-medium">Details / Error</th>
                    <th className="pb-2 font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {operations.map((op) => (
                    <tr key={op.id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold uppercase">{op.operation_type}</td>
                      <td className="py-2.5 pr-3">
                        <StatusIndicator status={op.status} />
                      </td>
                      <td className="py-2.5 pr-3">
                        {op.incident_id ? (
                          <Link to={`/app/incidents/${op.incident_id}`} className="text-sky-600 hover:underline dark:text-sky-400">
                            {op.incident_title || op.incident_id.slice(0, 8)}
                          </Link>
                        ) : (
                          'Organization Bank'
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums">
                        {op.duration_ms !== null ? `${op.duration_ms}ms` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-zinc-400">
                        {op.error_message || JSON.stringify(op.response_summary).slice(0, 90)}
                      </td>
                      <td className="py-2.5 text-slate-500 dark:text-zinc-400">{formatDateTime(op.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar total={opsTotal} limit={15} offset={opsOffset} onPageChange={setOpsOffset} />
          </>
        )}
      </SectionCard>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Brain,
  FlaskConical,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Link } from '../components/Router.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  RealDataBarChart,
  SectionCard,
  SeverityText,
  StatusIndicator,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiFetch } from '../services/api.ts';
import type { DashboardSummary, MonitoredTarget, PaginatedResponse } from '../types/reliant.ts';
import { formatRelativeTime } from '../utils/format.ts';

export function DashboardPage({ realtimeTick }: { realtimeTick: number }) {
  const { activeOrg } = useAuth();
  const [days, setDays] = useState(7);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [targets, setTargets] = useState<MonitoredTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [sumData, tgtData] = await Promise.all([
        apiFetch<DashboardSummary>(`/dashboard/summary?days=${days}`, {
          organizationId: activeOrg.id,
        }),
        apiFetch<PaginatedResponse<MonitoredTarget>>('/targets?limit=8', {
          organizationId: activeOrg.id,
        }),
      ]);
      setSummary(sumData);
      setTargets(tgtData.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, days]);

  useEffect(() => {
    void load();
  }, [load, realtimeTick]);

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Operations Overview
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            Real-time service health, active incidents, Gemini investigations, and Hindsight memory activity for{' '}
            <span className="font-semibold text-slate-700 dark:text-zinc-200">{activeOrg?.name}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Dashboard date window"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <option value={1}>Last 24 hours</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
          </select>

          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <Link
            to="/app/targets"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Target
          </Link>

          <Link
            to="/app/learning-lab"
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Learning Lab
          </Link>
        </div>
      </div>

      {/* Honest Integration State Notices */}
      {summary?.readiness && (!summary.readiness.hindsight.configured || !summary.readiness.gemini.configured) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Integration Configuration Notice</p>
          <p className="mt-1">
            {!summary.readiness.gemini.configured && 'Gemini AI (GEMINI_API_KEY) is not configured. '}
            {!summary.readiness.hindsight.configured && 'Hindsight Cloud (HINDSIGHT_API_KEY) is not connected — long-term recall/retain is unavailable until configured. '}
            <Link to="/app/integrations" className="font-semibold underline">
              Review setup in Integrations
            </Link>
          </p>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading && !summary ? (
        <LoadingSkeleton rows={6} />
      ) : summary ? (
        <>
          {/* Real Persisted KPI Summary */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span>Monitored Services</span>
                <Radio className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{summary.targets.total}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums dark:text-zinc-400">
                <span className="text-emerald-600 dark:text-emerald-400">{summary.targets.healthy} healthy</span>
                {' · '}
                <span className="text-amber-600 dark:text-amber-400">{summary.targets.degraded} degraded</span>
                {' · '}
                <span className="text-rose-600 dark:text-rose-400">{summary.targets.down} down</span>
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span>Active Incidents</span>
                <ShieldAlert className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{summary.incidents.active}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums dark:text-zinc-400">
                <span className={summary.incidents.criticalActive > 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}>
                  {summary.incidents.criticalActive} critical
                </span>
                {' · '}
                {summary.incidents.resolvedInWindow} resolved ({days}d)
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span>Recent AI Investigations</span>
                <Sparkles className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{summary.recentInvestigations.length}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                {summary.readiness.gemini.configured ? summary.readiness.gemini.model : 'Gemini unconfigured'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span>Hindsight Operations</span>
                <Brain className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{summary.recentHindsightActivity.length}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                {summary.readiness.hindsight.configured ? 'Connected to Hindsight' : 'Not connected'}
              </p>
            </div>
          </div>

          {/* Trend Chart + Service Health Overview */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <SectionCard
                title={`Incident Trend (${days}d)`}
                subtitle="Persisted incidents grouped by detection day"
                action={
                  <Link to="/app/analytics" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
                    Full analytics
                  </Link>
                }
              >
                <RealDataBarChart
                  data={summary.incidents.trend.map((d) => ({
                    label: d.day,
                    value: d.total,
                  }))}
                  emptyLabel="No incidents recorded in this date window."
                />
              </SectionCard>
            </div>

            <div className="lg:col-span-6">
              <SectionCard
                title="Service Health Overview"
                subtitle="Latest persisted check states"
                action={
                  <Link to="/app/targets" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
                    Manage targets
                  </Link>
                }
              >
                {targets.length === 0 ? (
                  <EmptyState
                    icon={Radio}
                    title="No monitored targets yet"
                    description="Add an HTTP/HTTPS service endpoint to start real monitoring checks."
                    action={
                      <Link
                        to="/app/targets"
                        className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-sky-500 dark:text-zinc-950"
                      >
                        Add Target
                      </Link>
                    }
                  />
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {targets.map((t) => (
                      <div key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <Link
                            to={`/app/targets/${t.id}`}
                            className="block truncate text-xs font-semibold text-slate-900 hover:text-sky-700 dark:text-zinc-100 dark:hover:text-sky-400"
                          >
                            {t.name}
                          </Link>
                          <p className="truncate font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                            {t.url} · {t.environment}
                          </p>
                        </div>
                        <div className="flex items-center gap-4 shrink-0">
                          <span className="font-mono text-xs text-slate-600 tabular-nums dark:text-zinc-400">
                            {t.last_response_time_ms !== null ? `${t.last_response_time_ms}ms` : '—'}
                          </span>
                          <StatusIndicator status={t.health_state} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          </div>

          {/* Active / Recent Incidents & Recent Monitoring Activity */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <SectionCard
                title="Recent Incidents"
                subtitle="Click an incident to investigate, remediate, or retain outcome"
                action={
                  <Link to="/app/incidents" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
                    All incidents
                  </Link>
                }
              >
                {summary.recentIncidents.length === 0 ? (
                  <EmptyState
                    icon={ShieldAlert}
                    title="No incidents detected"
                    description="Create a manual incident, configure webhooks, or monitor a failing target."
                    action={
                      <Link
                        to="/app/incidents"
                        className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        Go to Incidents
                      </Link>
                    }
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                          <th className="pb-2 font-medium">Incident</th>
                          <th className="pb-2 font-medium">Severity</th>
                          <th className="pb-2 font-medium">Status</th>
                          <th className="pb-2 font-medium text-right">Detected</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {summary.recentIncidents.map((inc) => (
                          <tr key={inc.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40">
                            <td className="py-2.5 pr-3">
                              <Link
                                to={`/app/incidents/${inc.id}`}
                                className="font-medium text-slate-900 hover:text-sky-700 dark:text-zinc-100 dark:hover:text-sky-400"
                              >
                                {inc.title}
                              </Link>
                              <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                                {inc.target_name || inc.source}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3">
                              <SeverityText severity={inc.severity} />
                            </td>
                            <td className="py-2.5 pr-3">
                              <StatusIndicator status={inc.status} />
                            </td>
                            <td className="py-2.5 text-right font-mono text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                              {formatRelativeTime(inc.first_detected_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </div>

            <div className="lg:col-span-5">
              <SectionCard title="Recent Monitoring Checks" subtitle="Latest live probe telemetry">
                {summary.recentChecks.length === 0 ? (
                  <EmptyState
                    icon={Activity}
                    title="No monitoring checks executed yet"
                    description="Run Test Connection on a target or enable scheduled monitoring."
                  />
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {summary.recentChecks.slice(0, 7).map((chk) => (
                      <div key={chk.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-800 dark:text-zinc-200">
                            {chk.target_name || 'Target'}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                            HTTP {chk.http_status_code ?? 'ERR'} · {formatRelativeTime(chk.checked_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-zinc-400">
                            {chk.response_time_ms !== null ? `${chk.response_time_ms}ms` : '—'}
                          </span>
                          <StatusIndicator status={chk.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          </div>

          {/* Recent AI Investigations & Hindsight Activity */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Recent AI Investigations"
              action={
                <Link to="/app/investigations" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
                  Investigation Center
                </Link>
              }
            >
              {summary.recentInvestigations.length === 0 ? (
                <EmptyState
                  icon={Sparkles}
                  title="No AI investigations run yet"
                  description="Open an incident and run a Gemini + Hindsight investigation."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {summary.recentInvestigations.map((inv) => (
                    <div key={inv.id} className="py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/app/incidents/${inv.incident_id}`}
                          className="truncate font-semibold text-slate-900 hover:text-sky-700 dark:text-zinc-100 dark:hover:text-sky-400"
                        >
                          {inv.incident_title} (v{inv.version})
                        </Link>
                        <StatusIndicator status={inv.status} />
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                        {inv.model_name} · Memory: {inv.hindsight_recall_used ? 'Used' : 'Skipped'} · Confidence:{' '}
                        {inv.confidence_level || '—'} · {inv.latency_ms ?? '—'}ms
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Hindsight Memory Activity"
              action={
                <Link to="/app/memory" className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400">
                  Memory Center
                </Link>
              }
            >
              {summary.recentHindsightActivity.length === 0 ? (
                <EmptyState
                  icon={Brain}
                  title="No Hindsight operations logged"
                  description="Recall, Reflect, and Retain operations appear here with real latency and status."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {summary.recentHindsightActivity.map((op) => (
                    <div key={op.id} className="py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold uppercase text-slate-800 dark:text-zinc-200">
                          {op.operation_type}
                        </span>
                        <StatusIndicator status={op.status} />
                      </div>
                      <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                        {op.incident_title || op.bank_id} · {op.duration_ms ?? '—'}ms · {formatRelativeTime(op.created_at)}
                      </p>
                      {op.error_message && (
                        <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{op.error_message}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </>
      ) : null}
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  RealDataBarChart,
  SectionCard,
} from '../components/UiPrimitives.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { apiDownload, apiFetch } from '../services/api.ts';
import type { AnalyticsOverview } from '../types/reliant.ts';
import { formatDurationSeconds, formatLabel } from '../utils/format.ts';

export function AnalyticsPage() {
  const { activeOrg } = useAuth();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AnalyticsOverview>(`/analytics/overview?days=${days}`, {
        organizationId: activeOrg.id,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, days]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleExport = async (format: 'csv' | 'json') => {
    if (!activeOrg?.id) return;
    setExporting(format);
    setError(null);
    try {
      await apiDownload(
        `/analytics/export?days=${days}&format=${format}`,
        `reliant-analytics-${days}d.${format}`,
        activeOrg.id
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Analytics & Reports
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Real PostgreSQL-aggregated reliability metrics, response latency trends, remediation success rates, and Hindsight memory reuse.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics time window"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === 'csv' ? 'Exporting…' : 'Export CSV'}
          </button>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExport('json')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === 'json' ? 'Exporting…' : 'Export JSON'}
          </button>

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void loadAnalytics()} onDismiss={() => setError(null)} />}

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : data ? (
        <>
          {/* KPI Summary */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Total Incidents</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{data.incidents.total}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{data.incidents.open} open</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-slate-500 dark:text-zinc-400">MTTA</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {formatDurationSeconds(data.timings.meanTimeToAcknowledgeSeconds)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Ack − Detected</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-slate-500 dark:text-zinc-400">MTTR</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {formatDurationSeconds(data.timings.meanTimeToResolveSeconds)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Resolved − Detected</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Availability ({days}d)</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {data.monitoring.availabilityPercent !== null ? `${data.monitoring.availabilityPercent}%` : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {data.monitoring.successfulChecks}/{data.monitoring.totalChecks} checks
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Avg Latency ({days}d)</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {data.monitoring.averageResponseTimeMs !== null ? `${data.monitoring.averageResponseTimeMs}ms` : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Across all probes</p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Memories Reused</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{data.hindsight.memoriesReused}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {data.hindsight.memoryAssistedInvestigations} assisted runs
              </p>
            </div>
          </div>

          {/* Trend Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title={`Incident Trend (${days}d)`} subtitle="Incidents detected per day">
              <RealDataBarChart
                data={data.incidents.trend.map((t) => ({ label: t.day, value: t.count }))}
                emptyLabel="No incidents detected during this time window."
              />
            </SectionCard>

            <SectionCard title={`Response Time Trend (${days}d)`} subtitle="Daily average probe latency (ms)">
              <RealDataBarChart
                data={data.monitoring.responseTimeTrend.map((t) => ({
                  label: t.day,
                  value: t.averageResponseTimeMs || 0,
                }))}
                unit="ms"
                emptyLabel="No monitoring probes recorded during this time window."
              />
            </SectionCard>
          </div>

          {/* Breakdown & Hindsight & Remediation */}
          <div className="grid gap-6 lg:grid-cols-3">
            <SectionCard title="Incidents by Severity & Status">
              {data.incidents.bySeverity.length === 0 ? (
                <EmptyState icon={BarChart3} title="No incident data" description="Breakdowns appear once incidents are logged." />
              ) : (
                <div className="space-y-4 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-zinc-200">Severity</p>
                    <div className="mt-2 space-y-1.5">
                      {data.incidents.bySeverity.map((row) => (
                        <div key={row.severity} className="flex justify-between border-b border-slate-100 pb-1 dark:border-zinc-800">
                          <span className="uppercase">{row.severity}</span>
                          <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-zinc-200">Status</p>
                    <div className="mt-2 space-y-1.5">
                      {data.incidents.byStatus.map((row) => (
                        <div key={row.status} className="flex justify-between border-b border-slate-100 pb-1 dark:border-zinc-800">
                          <span>{formatLabel(row.status)}</span>
                          <span className="font-mono font-semibold tabular-nums">{row.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </SectionCard>

            <SectionCard title="Repeated Root Causes" subtitle="Grouped from verified incident hypotheses">
              {data.repeatedRootCauses.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  No repeated root causes recorded yet.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {data.repeatedRootCauses.map((rc, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 dark:border-zinc-800">
                      <span className="text-slate-700 dark:text-zinc-300">{rc.rootCause}</span>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                        {rc.occurrences}×
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            <SectionCard title="Remediation & Hindsight Operations">
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-zinc-400">Real Production/Diagnostic Executions</dt>
                  <dd className="font-mono font-semibold tabular-nums">{data.remediation.realExecutions}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-zinc-400">Verified Real Successes</dt>
                  <dd className="font-mono font-semibold tabular-nums">{data.remediation.verifiedSuccesses}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-zinc-400">Verified Success Rate</dt>
                  <dd className="font-mono font-semibold tabular-nums">
                    {data.remediation.verifiedSuccessRatePercent !== null
                      ? `${data.remediation.verifiedSuccessRatePercent}%`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-zinc-400">Simulated Dry-Run Executions (Excluded)</dt>
                  <dd className="font-mono tabular-nums">{data.remediation.simulatedExecutions}</dd>
                </div>
                <div className="border-t border-slate-200 pt-2.5 dark:border-zinc-800" />
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-zinc-400">Hindsight Recall Operations</dt>
                  <dd className="font-mono font-semibold tabular-nums">{data.hindsight.recallOperations}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-zinc-400">Hindsight Reflect Operations</dt>
                  <dd className="font-mono font-semibold tabular-nums">{data.hindsight.reflectOperations}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500 dark:text-zinc-400">Hindsight Retain Operations</dt>
                  <dd className="font-mono font-semibold tabular-nums">{data.hindsight.retainOperations}</dd>
                </div>
              </dl>
              <p className="mt-4 text-[11px] text-slate-500 dark:text-zinc-400">{data.timings.note}</p>
            </SectionCard>
          </div>
        </>
      ) : null}
    </div>
  );
}

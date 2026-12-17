import type { IncidentSeverity, IncidentStatus } from '../types/reliant.ts';

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

export function formatLabel(raw: string): string {
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getSeverityColor(severity: IncidentSeverity | string): string {
  switch (severity) {
    case 'critical':
      return 'text-rose-700 dark:text-rose-400';
    case 'high':
      return 'text-amber-700 dark:text-amber-400';
    case 'medium':
      return 'text-sky-700 dark:text-sky-400';
    case 'low':
      return 'text-emerald-700 dark:text-emerald-400';
    default:
      return 'text-slate-600 dark:text-zinc-400';
  }
}

export function getStatusDotColor(status: IncidentStatus | string): string {
  switch (status) {
    case 'resolved':
    case 'closed':
    case 'healthy':
    case 'success':
    case 'connected':
    case 'delivered':
    case 'succeeded':
    case 'verified':
      return 'bg-emerald-500';
    case 'degraded':
    case 'recovering':
    case 'mitigating':
    case 'monitoring_recovery':
    case 'investigating':
    case 'acknowledged':
    case 'configured':
      return 'bg-amber-500';
    case 'critical':
    case 'down':
    case 'failure':
    case 'failed':
    case 'error':
    case 'detected':
    case 'action_required':
    case 'reopened':
    case 'rejected':
      return 'bg-rose-500';
    default:
      return 'bg-slate-400 dark:bg-zinc-500';
  }
}

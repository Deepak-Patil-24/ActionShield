import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, RefreshCw, RotateCw } from 'lucide-react';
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
import type { AppNotification, PaginatedResponse } from '../types/reliant.ts';
import { formatDateTime, formatLabel } from '../utils/format.ts';

interface NotificationPref {
  id: string;
  channel: 'in_app' | 'email' | 'webhook';
  event_type: string;
  enabled: boolean;
}

const EVENT_TYPES = [
  'incident.critical_created',
  'incident.high_created',
  'incident.status_changed',
  'incident.assigned',
  'remediation.executed',
];

const CHANNELS: Array<'in_app' | 'email' | 'webhook'> = ['in_app', 'email', 'webhook'];

export function NotificationsPage() {
  const { activeOrg } = useAuth();
  const canEdit = activeOrg ? ['owner', 'admin', 'engineer'].includes(activeOrg.role) : false;

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [prefs, setPrefs] = useState<NotificationPref[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [notifRes, prefRes] = await Promise.all([
        apiFetch<PaginatedResponse<AppNotification>>(
          `/notifications?limit=20&offset=${offset}&unreadOnly=${unreadOnly}`,
          { organizationId: activeOrg.id }
        ),
        apiFetch<{ items: NotificationPref[] }>('/notifications/preferences', {
          organizationId: activeOrg.id,
        }),
      ]);
      setNotifications(notifRes.items);
      setTotal(notifRes.pagination.total);
      setPrefs(prefRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [activeOrg?.id, offset, unreadOnly]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleMarkRead = async (id: string) => {
    if (!activeOrg?.id) return;
    setBusyId(id);
    try {
      await apiFetch(`/notifications/${id}/read`, {
        method: 'POST',
        organizationId: activeOrg.id,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark notification read');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetry = async (id: string) => {
    if (!activeOrg?.id) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await apiFetch<{ delivered: boolean; status: string; error?: string }>(
        `/notifications/${id}/retry`,
        {
          method: 'POST',
          organizationId: activeOrg.id,
        }
      );
      setNotice(
        res.delivered
          ? 'Notification retried and delivered successfully.'
          : `Retry recorded (${res.status}): ${res.error || 'Delivery unconfirmed'}`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setBusyId(null);
    }
  };

  const isPrefEnabled = (eventType: string, channel: 'in_app' | 'email' | 'webhook') => {
    const found = prefs.find((p) => p.event_type === eventType && p.channel === channel);
    return found ? found.enabled : true;
  };

  const handleTogglePref = async (eventType: string, channel: 'in_app' | 'email' | 'webhook') => {
    if (!activeOrg?.id) return;
    const nextEnabled = !isPrefEnabled(eventType, channel);
    try {
      await apiFetch('/notifications/preferences', {
        method: 'PUT',
        organizationId: activeOrg.id,
        body: JSON.stringify({ eventType, channel, enabled: nextEnabled }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update notification preference');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Notifications & Alert Preferences
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Track in-app, SMTP email, and outbound webhook alert deliveries, retry failed deliveries, and manage channel preferences.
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

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-sky-300 bg-sky-50 px-4 py-2.5 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Feed */}
        <SectionCard
          title="Notification Delivery Feed"
          subtitle={`${total} notification${total === 1 ? '' : 's'}`}
          className="lg:col-span-2"
          action={
            <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => {
                  setOffset(0);
                  setUnreadOnly(e.target.checked);
                }}
                className="rounded border-slate-300"
              />
              Unread only
            </label>
          }
        >
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : notifications.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No notifications"
              description="Critical/high incidents, assignments, and status updates will generate notifications here."
            />
          ) : (
            <>
              <div className="space-y-3">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-md border p-3.5 text-xs ${
                      n.read_at
                        ? 'border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
                        : 'border-sky-300 bg-sky-50/40 dark:border-sky-900/70 dark:bg-sky-950/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-zinc-100">{n.title}</span>
                          <span className="font-mono text-[10px] uppercase text-slate-500">{n.channel}</span>
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-zinc-400">{n.body}</p>
                        {n.error_message && (
                          <p className="mt-1 text-rose-600 dark:text-rose-400">{n.error_message}</p>
                        )}
                      </div>
                      <StatusIndicator status={n.delivery_status} />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {formatDateTime(n.created_at)}
                        {n.retry_count > 0 ? ` · Retries: ${n.retry_count}` : ''}
                      </span>
                      <div className="flex items-center gap-2">
                        {n.incident_id && (
                          <Link to={`/app/incidents/${n.incident_id}`} className="font-medium text-sky-600 hover:underline">
                            View Incident
                          </Link>
                        )}
                        {!n.read_at && (
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => void handleMarkRead(n.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300"
                          >
                            <Check className="h-3 w-3" />
                            Mark Read
                          </button>
                        )}
                        {canEdit && n.channel !== 'in_app' && n.delivery_status !== 'delivered' && (
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => void handleRetry(n.id)}
                            className="inline-flex items-center gap-1 rounded border border-amber-300 px-2 py-0.5 font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                          >
                            <RotateCw className="h-3 w-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <PaginationBar total={total} limit={20} offset={offset} onPageChange={setOffset} />
            </>
          )}
        </SectionCard>

        {/* Preferences Matrix */}
        <SectionCard title="Channel Preferences" subtitle="Configure delivery channels per event type">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="pb-2 font-medium">Event</th>
                  {CHANNELS.map((ch) => (
                    <th key={ch} className="pb-2 text-center font-medium uppercase">
                      {ch.replace('_', ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {EVENT_TYPES.map((ev) => (
                  <tr key={ev}>
                    <td className="py-2.5 pr-2 font-medium text-slate-700 dark:text-zinc-300">
                      {formatLabel(ev.replace(/\./g, ' '))}
                    </td>
                    {CHANNELS.map((ch) => {
                      const checked = isPrefEnabled(ev, ch);
                      return (
                        <td key={ch} className="py-2.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${ev} ${ch}`}
                            checked={checked}
                            onChange={() => void handleTogglePref(ev, ch)}
                            className="rounded border-slate-300"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

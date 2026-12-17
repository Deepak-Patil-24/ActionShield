import { useEffect, useRef, useState } from 'react';
import { getStoredSessionToken } from '../services/api.ts';

export type RealtimeMode = 'sse_live' | 'polling_fallback' | 'disconnected';

export interface RealtimeMessage {
  type: string;
  organizationId: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export function useRealtimeEvents(
  organizationId: string | null | undefined,
  onEvent: (event: RealtimeMessage) => void,
  pollFallbackIntervalMs = 20000
): { mode: RealtimeMode; lastEventAt: string | null } {
  const [mode, setMode] = useState<RealtimeMode>('disconnected');
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!organizationId) {
      setMode('disconnected');
      return;
    }

    let closed = false;
    let abortCtrl: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let retryAttempt = 0;

    const startPollingFallback = () => {
      if (pollTimer) return;
      setMode('polling_fallback');
      pollTimer = setInterval(() => {
        onEventRef.current({
          type: 'poll.refresh',
          organizationId,
          timestamp: new Date().toISOString(),
          data: {},
        });
      }, pollFallbackIntervalMs);
    };

    const stopPollingFallback = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const connect = async () => {
      if (closed) return;
      abortCtrl = new AbortController();
      const token = getStoredSessionToken();
      const headers: Record<string, string> = {
        Accept: 'text/event-stream',
        'X-Organization-Id': organizationId,
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      try {
        const resp = await fetch(`/api/v1/events/stream?organizationId=${encodeURIComponent(organizationId)}`, {
          headers,
          credentials: 'include',
          signal: abortCtrl.signal,
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`SSE HTTP ${resp.status}`);
        }

        retryAttempt = 0;
        stopPollingFallback();
        setMode('sse_live');

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            if (!block.trim() || block.startsWith(':')) continue;
            const dataLine = block
              .split('\n')
              .find((l) => l.startsWith('data:'));
            if (!dataLine) continue;
            try {
              const parsed = JSON.parse(dataLine.slice(5).trim()) as RealtimeMessage;
              setLastEventAt(parsed.timestamp || new Date().toISOString());
              if (parsed.type !== 'connected') {
                onEventRef.current(parsed);
              }
            } catch {
              // Ignore malformed SSE data frame
            }
          }
        }

        if (!closed) {
          throw new Error('SSE stream ended');
        }
      } catch {
        if (closed) return;
        startPollingFallback();
        const delayMs = Math.min(30000, 1500 * Math.pow(2, retryAttempt));
        retryAttempt++;
        reconnectTimer = setTimeout(() => void connect(), delayMs);
      }
    };

    void connect();

    return () => {
      closed = true;
      abortCtrl?.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      stopPollingFallback();
      setMode('disconnected');
    };
  }, [organizationId, pollFallbackIntervalMs]);

  return { mode, lastEventAt };
}

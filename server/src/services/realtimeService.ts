import type { Response } from 'express';

export type RealtimeEventType =
  | 'connected'
  | 'target.checked'
  | 'incident.created'
  | 'incident.updated'
  | 'incident.assigned'
  | 'incident.commented'
  | 'investigation.completed'
  | 'remediation.updated'
  | 'recovery.verified'
  | 'hindsight.updated'
  | 'notification.created';

export interface RealtimeEventPayload {
  type: RealtimeEventType;
  organizationId: string;
  timestamp: string;
  data: Record<string, unknown>;
}

interface SseClient {
  id: string;
  userId: string;
  organizationId: string;
  res: Response;
}

const clientsByOrg = new Map<string, Set<SseClient>>();

export function registerSseClient(client: SseClient): () => void {
  let set = clientsByOrg.get(client.organizationId);
  if (!set) {
    set = new Set();
    clientsByOrg.set(client.organizationId, set);
  }
  set.add(client);

  return () => {
    const existing = clientsByOrg.get(client.organizationId);
    if (existing) {
      existing.delete(client);
      if (existing.size === 0) {
        clientsByOrg.delete(client.organizationId);
      }
    }
  };
}

export function emitOrgEvent(
  organizationId: string,
  type: RealtimeEventType,
  data: Record<string, unknown>
): void {
  const set = clientsByOrg.get(organizationId);
  if (!set || set.size === 0) return;

  const event: RealtimeEventPayload = {
    type,
    organizationId,
    timestamp: new Date().toISOString(),
    data,
  };

  const serialized = `event: ${type}\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of set) {
    try {
      client.res.write(serialized);
    } catch {
      set.delete(client);
    }
  }
}

export function getRealtimeClientCount(organizationId?: string): number {
  if (organizationId) {
    return clientsByOrg.get(organizationId)?.size || 0;
  }
  let total = 0;
  for (const set of clientsByOrg.values()) {
    total += set.size;
  }
  return total;
}

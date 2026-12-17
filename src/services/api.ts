export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const ORG_STORAGE_KEY = 'reliant_active_org_id';

// Hold bearer token in memory only (never localStorage); HttpOnly cookie handles reload persistence
let inMemorySessionToken: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(cb: () => void) {
  sessionExpiredHandler = cb;
}

export function getStoredSessionToken(): string | null {
  return inMemorySessionToken;
}

export function setStoredSessionToken(token: string | null) {
  inMemorySessionToken = token ? token : null;
}

export function getStoredActiveOrgId(): string | null {
  return localStorage.getItem(ORG_STORAGE_KEY);
}

export function setStoredActiveOrgId(orgId: string | null) {
  if (orgId) {
    localStorage.setItem(ORG_STORAGE_KEY, orgId);
  } else {
    localStorage.removeItem(ORG_STORAGE_KEY);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { organizationId?: string | null; skipAuthCheck?: boolean } = {}
): Promise<T> {
  const token = getStoredSessionToken();
  const orgId = options.organizationId !== undefined ? options.organizationId : getStoredActiveOrgId();

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'ReliantAI');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (orgId) {
    headers.set('X-Organization-Id', orgId);
  }

  const resp = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = resp.headers.get('content-type') || '';
  const body = contentType.includes('application/json')
    ? await resp.json().catch(() => ({}))
    : await resp.text().catch(() => '');

  if (!resp.ok) {
    const errPayload = (
      body as {
        error?: {
          code?: string;
          message?: string;
          details?: Array<{ path?: string; message?: string }> | unknown;
        };
      }
    )?.error;
    const code = errPayload?.code || `HTTP_${resp.status}`;
    let message = errPayload?.message || `Request failed with status ${resp.status}`;
    if (Array.isArray(errPayload?.details) && errPayload.details.length > 0) {
      const formattedDetails = errPayload.details
        .map((d) => {
          if (d && typeof d === 'object' && 'message' in d && typeof d.message === 'string') {
            return d.path ? `${d.path}: ${d.message}` : d.message;
          }
          return null;
        })
        .filter((item): item is string => Boolean(item));
      if (formattedDetails.length > 0) {
        message = `${message} (${formattedDetails.join('; ')})`;
      }
    }

    if (resp.status === 401 && !options.skipAuthCheck && sessionExpiredHandler) {
      sessionExpiredHandler();
    }
    throw new ApiError(resp.status, code, message, errPayload?.details);
  }

  return body as T;
}

export async function apiDownload(path: string, filename: string, organizationId?: string | null) {
  const token = getStoredSessionToken();
  const orgId = organizationId !== undefined ? organizationId : getStoredActiveOrgId();
  const headers: Record<string, string> = { 'X-Requested-With': 'ReliantAI' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (orgId) headers['X-Organization-Id'] = orgId;

  const resp = await fetch(`/api/v1${path}`, { headers, credentials: 'include' });
  if (!resp.ok) {
    throw new ApiError(resp.status, 'DOWNLOAD_FAILED', `Export failed with status ${resp.status}`);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

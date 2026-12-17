import type { NextFunction, Request, Response } from 'express';
import { query } from '../database/pool.ts';
import { hashToken } from '../utils/crypto.ts';
import { forbidden, unauthorized } from '../utils/errors.ts';

export const SESSION_COOKIE_NAME = 'reliant_session';

export interface AuthUser {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  activeOrganizationId: string | null;
  authMethod: 'bearer' | 'cookie';
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}

function extractSessionToken(req: Request): { token: string; method: 'bearer' | 'cookie' } | null {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, method: 'bearer' };
  }

  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return { token: cookieToken.trim(), method: 'cookie' };
  }

  return null;
}

function verifyCookieCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  // Require either same-origin Origin header or custom X-Requested-With header on cookie-authenticated mutations
  const requestedWith = req.header('x-requested-with');
  if (requestedWith === 'XMLHttpRequest' || requestedWith === 'ReliantAI') {
    return true;
  }

  const origin = req.header('origin');
  const host = req.header('x-forwarded-host') || req.header('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const extracted = extractSessionToken(req);
    if (!extracted) {
      throw unauthorized('Missing or invalid authentication credentials');
    }

    if (extracted.method === 'cookie' && !verifyCookieCsrf(req)) {
      throw forbidden('CSRF verification failed for cookie-authenticated request', 'CSRF_FAILED');
    }

    const tokenHash = hashToken(extracted.token);
    const result = await query<{
      session_id: string;
      user_id: string;
      email: string;
      full_name: string;
      email_verified: boolean;
      is_active: boolean;
      active_organization_id: string | null;
    }>(
      `SELECT s.id AS session_id, u.id AS user_id, u.email, u.full_name, u.email_verified, u.is_active, s.active_organization_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()`,
      [tokenHash]
    );

    const row = result.rows[0];
    if (!row || !row.is_active) {
      throw unauthorized('Session is expired, revoked, or inactive');
    }

    // Best-effort last_seen update
    query('UPDATE sessions SET last_seen_at = NOW() WHERE id = $1', [row.session_id]).catch(() => {});

    req.auth = {
      sessionId: row.session_id,
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      emailVerified: row.email_verified,
      activeOrganizationId: row.active_organization_id,
      authMethod: extracted.method,
    };
    next();
  } catch (err) {
    next(err);
  }
}

import crypto from 'crypto';
import { env } from '../config/env.ts';
import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { isEmailConfigured, sendEmail } from '../integrations/email.ts';
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from '../utils/crypto.ts';
import { badRequest, conflict, notFound, serviceUnavailable, unauthorized } from '../utils/errors.ts';
import { recordAuditLog } from './auditService.ts';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const AUTH_TOKEN_TTL_MS = 60 * 60 * 1000;

function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'org';
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}-${suffix}`;
}

export async function registerUser(input: {
  email: string;
  password: string;
  fullName: string;
  organizationName?: string;
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
}) {
  const normalizedEmail = input.email.toLowerCase().trim();
  const passwordHash = await hashPassword(input.password);
  const rawSessionToken = generateOpaqueToken(32);
  const sessionTokenHash = hashToken(rawSessionToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const orgName = input.organizationName?.trim() || `${input.fullName}'s Workspace`;
  const orgSlug = slugifyOrgName(orgName);

  const created = await withTransaction(async (client) => {
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      throw conflict('An account with this email address already exists', 'EMAIL_ALREADY_EXISTS');
    }

    const userRes = await client.query<{
      id: string;
      email: string;
      full_name: string;
      email_verified: boolean;
      created_at: Date;
    }>(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, full_name, email_verified, created_at`,
      [normalizedEmail, passwordHash, input.fullName]
    );
    const user = userRes.rows[0];

    const orgId = crypto.randomUUID();
    const bankId = `reliant_org_${orgId.replace(/-/g, '')}`;

    const orgRes = await client.query<{
      id: string;
      name: string;
      slug: string;
      hindsight_bank_id: string;
    }>(
      `INSERT INTO organizations (id, name, slug, hindsight_bank_id, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, slug, hindsight_bank_id`,
      [orgId, orgName, orgSlug, bankId, user.id]
    );
    const org = orgRes.rows[0];

    await client.query(
      `INSERT INTO organization_members (organization_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [org.id, user.id]
    );

    const sessionRes = await client.query<{ id: string; expires_at: Date }>(
      `INSERT INTO sessions (user_id, token_hash, active_organization_id, user_agent, ip_address, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, expires_at`,
      [user.id, sessionTokenHash, org.id, input.userAgent || null, input.ipAddress || null, expiresAt]
    );

    await recordAuditLog(
      {
        organizationId: org.id,
        actorUserId: user.id,
        action: 'user.registered',
        resourceType: 'user',
        resourceId: user.id,
        correlationId: input.correlationId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
      client
    );

    return {
      user,
      organization: org,
      sessionId: sessionRes.rows[0].id,
      expiresAt: sessionRes.rows[0].expires_at,
    };
  });

  // Attempt email verification delivery only if SMTP is actually configured
  let emailVerification: {
    sent: boolean;
    configured: boolean;
    message?: string;
  } = {
    sent: false,
    configured: isEmailConfigured(),
    message: 'Email delivery is not configured (SMTP_HOST/SMTP_FROM missing). Verification email was not sent.',
  };

  if (isEmailConfigured()) {
    const rawVerifyToken = generateOpaqueToken(32);
    await query(
      `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, 'email_verification', $2, $3)`,
      [created.user.id, hashToken(rawVerifyToken), new Date(Date.now() + AUTH_TOKEN_TTL_MS)]
    );
    const verifyUrl = `${env.appUrl}/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;
    const result = await sendEmail({
      to: created.user.email,
      subject: 'Verify your Reliant AI email address',
      text: `Verify your Reliant AI account by opening: ${verifyUrl}`,
    });
    emailVerification = {
      sent: result.delivered,
      configured: result.configured,
      message: result.delivered ? 'Verification email sent.' : result.error,
    };
  }

  return {
    user: {
      id: created.user.id,
      email: created.user.email,
      fullName: created.user.full_name,
      emailVerified: created.user.email_verified,
      createdAt: created.user.created_at,
    },
    organization: {
      id: created.organization.id,
      name: created.organization.name,
      slug: created.organization.slug,
      hindsightBankId: created.organization.hindsight_bank_id,
      role: 'owner' as const,
    },
    sessionToken: rawSessionToken,
    expiresAt: created.expiresAt,
    emailVerification,
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
}) {
  const normalizedEmail = input.email.toLowerCase().trim();
  const userRes = await query<{
    id: string;
    email: string;
    password_hash: string;
    full_name: string;
    email_verified: boolean;
    is_active: boolean;
  }>(
    `SELECT id, email, password_hash, full_name, email_verified, is_active
     FROM users WHERE email = $1`,
    [normalizedEmail]
  );

  const user = userRes.rows[0];
  if (!user || !(await verifyPassword(input.password, user.password_hash))) {
    throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (!user.is_active) {
    throw unauthorized('User account is disabled', 'ACCOUNT_DISABLED');
  }

  const orgRes = await query<{
    organization_id: string;
    name: string;
    slug: string;
    role: string;
  }>(
    `SELECT om.organization_id, o.name, o.slug, om.role
     FROM organization_members om
     JOIN organizations o ON o.id = om.organization_id
     WHERE om.user_id = $1 AND o.deleted_at IS NULL
     ORDER BY om.joined_at ASC`,
    [user.id]
  );

  const defaultOrgId = orgRes.rows[0]?.organization_id || null;
  const rawToken = generateOpaqueToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await query(
    `INSERT INTO sessions (user_id, token_hash, active_organization_id, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [user.id, hashToken(rawToken), defaultOrgId, input.userAgent || null, input.ipAddress || null, expiresAt]
  );

  await recordAuditLog({
    organizationId: defaultOrgId,
    actorUserId: user.id,
    action: 'user.logged_in',
    resourceType: 'session',
    correlationId: input.correlationId,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      emailVerified: user.email_verified,
    },
    organizations: orgRes.rows.map((r) => ({
      id: r.organization_id,
      name: r.name,
      slug: r.slug,
      role: r.role,
    })),
    activeOrganizationId: defaultOrgId,
    sessionToken: rawToken,
    expiresAt,
  };
}

export async function logoutSession(sessionId: string, userId: string, correlationId?: string) {
  await query('UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2', [sessionId, userId]);
  await recordAuditLog({
    actorUserId: userId,
    action: 'user.logged_out',
    resourceType: 'session',
    resourceId: sessionId,
    correlationId,
  });
}

export async function getCurrentUserProfile(userId: string, activeOrganizationId: string | null) {
  const userRes = await query<{
    id: string;
    email: string;
    full_name: string;
    email_verified: boolean;
    email_verified_at: Date | null;
    created_at: Date;
  }>(
    `SELECT id, email, full_name, email_verified, email_verified_at, created_at
     FROM users WHERE id = $1`,
    [userId]
  );

  const user = userRes.rows[0];
  if (!user) throw notFound('User not found');

  const orgRes = await query<{
    id: string;
    name: string;
    slug: string;
    hindsight_bank_id: string;
    is_demo: boolean;
    role: string;
  }>(
    `SELECT o.id, o.name, o.slug, o.hindsight_bank_id, o.is_demo, om.role
     FROM organization_members om
     JOIN organizations o ON o.id = om.organization_id
     WHERE om.user_id = $1 AND o.deleted_at IS NULL
     ORDER BY om.joined_at ASC`,
    [userId]
  );

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    emailVerified: user.email_verified,
    emailVerifiedAt: user.email_verified_at,
    createdAt: user.created_at,
    activeOrganizationId,
    organizations: orgRes.rows.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      hindsightBankId: o.hindsight_bank_id,
      isDemo: o.is_demo,
      role: o.role,
    })),
  };
}

export async function updateCurrentUserProfile(
  userId: string,
  sessionId: string,
  updates: { fullName?: string; activeOrganizationId?: string }
) {
  if (updates.activeOrganizationId) {
    const memberCheck = await query(
      `SELECT 1 FROM organization_members om
       JOIN organizations o ON o.id = om.organization_id
       WHERE om.user_id = $1 AND om.organization_id = $2 AND o.deleted_at IS NULL`,
      [userId, updates.activeOrganizationId]
    );
    if (memberCheck.rows.length === 0) {
      throw badRequest('You are not a member of the requested organization', 'INVALID_ORGANIZATION');
    }
    await query('UPDATE sessions SET active_organization_id = $1 WHERE id = $2', [
      updates.activeOrganizationId,
      sessionId,
    ]);
  }

  if (updates.fullName) {
    await query('UPDATE users SET full_name = $1, updated_at = NOW() WHERE id = $2', [
      updates.fullName,
      userId,
    ]);
  }

  return getCurrentUserProfile(userId, updates.activeOrganizationId ?? null);
}

export async function requestPasswordReset(email: string) {
  if (!isEmailConfigured()) {
    throw serviceUnavailable(
      'Password reset emails cannot be sent because SMTP email delivery is not configured (set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM).',
      'EMAIL_NOT_CONFIGURED'
    );
  }

  const normalizedEmail = email.toLowerCase().trim();
  const userRes = await query<{ id: string; email: string }>(
    'SELECT id, email FROM users WHERE email = $1 AND is_active = TRUE',
    [normalizedEmail]
  );

  // Prevent account enumeration while still being honest if SMTP fails
  if (userRes.rows.length === 0) {
    return {
      accepted: true,
      emailSent: false,
      message: 'If an active account matches that email, a reset email has been queued.',
    };
  }

  const user = userRes.rows[0];
  const rawToken = generateOpaqueToken(32);
  await query(
    `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
     VALUES ($1, 'password_reset', $2, $3)`,
    [user.id, hashToken(rawToken), new Date(Date.now() + AUTH_TOKEN_TTL_MS)]
  );

  const resetUrl = `${env.appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const sendRes = await sendEmail({
    to: user.email,
    subject: 'Reset your Reliant AI password',
    text: `Reset your password using this link (valid for 1 hour): ${resetUrl}`,
  });

  if (!sendRes.delivered) {
    throw serviceUnavailable(
      `Failed to deliver password reset email: ${sendRes.error || 'Unknown SMTP error'}`,
      'EMAIL_DELIVERY_FAILED'
    );
  }

  return {
    accepted: true,
    emailSent: true,
    message: 'Password reset instructions sent.',
  };
}

export async function confirmPasswordReset(token: string, newPassword: string) {
  const tokenHash = hashToken(token);
  const newHash = await hashPassword(newPassword);

  await withTransaction(async (client) => {
    const tokenRes = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM auth_tokens
       WHERE token_hash = $1 AND purpose = 'password_reset' AND used_at IS NULL AND expires_at > NOW()`,
      [tokenHash]
    );
    const row = tokenRes.rows[0];
    if (!row) {
      throw badRequest('Password reset token is invalid or expired', 'INVALID_TOKEN');
    }

    await client.query('UPDATE auth_tokens SET used_at = NOW() WHERE id = $1', [row.id]);
    await client.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      newHash,
      row.user_id,
    ]);
    // Revoke all active sessions on password reset
    await client.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
      row.user_id,
    ]);
    await recordAuditLog(
      {
        actorUserId: row.user_id,
        action: 'user.password_reset',
        resourceType: 'user',
        resourceId: row.user_id,
      },
      client
    );
  });

  return { reset: true };
}

export async function confirmEmailVerification(token: string) {
  const tokenHash = hashToken(token);
  await withTransaction(async (client) => {
    const tokenRes = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM auth_tokens
       WHERE token_hash = $1 AND purpose = 'email_verification' AND used_at IS NULL AND expires_at > NOW()`,
      [tokenHash]
    );
    const row = tokenRes.rows[0];
    if (!row) {
      throw badRequest('Email verification token is invalid or expired', 'INVALID_TOKEN');
    }
    await client.query('UPDATE auth_tokens SET used_at = NOW() WHERE id = $1', [row.id]);
    await client.query(
      'UPDATE users SET email_verified = TRUE, email_verified_at = NOW(), updated_at = NOW() WHERE id = $1',
      [row.user_id]
    );
  });

  return { emailVerified: true };
}

export async function changePassword(input: {
  userId: string;
  sessionId: string;
  currentPassword: string;
  newPassword: string;
  correlationId?: string;
}) {
  const userRes = await query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE id = $1 AND is_active = TRUE',
    [input.userId]
  );
  const user = userRes.rows[0];
  if (!user) throw notFound('User not found');

  const valid = await verifyPassword(input.currentPassword, user.password_hash);
  if (!valid) {
    throw unauthorized('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  const newHash = await hashPassword(input.newPassword);
  await withTransaction(async (client) => {
    await client.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      newHash,
      input.userId,
    ]);
    await client.query(
      'UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL',
      [input.userId, input.sessionId]
    );
    await recordAuditLog(
      {
        actorUserId: input.userId,
        action: 'user.password_changed',
        resourceType: 'user',
        resourceId: input.userId,
        correlationId: input.correlationId,
      },
      client
    );
  });

  return { changed: true };
}

export async function listUserSessions(userId: string, currentSessionId: string) {
  const res = await query<{
    id: string;
    ip_address: string | null;
    user_agent: string | null;
    created_at: Date;
    last_seen_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, ip_address, user_agent, created_at, last_seen_at, expires_at
     FROM sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY last_seen_at DESC`,
    [userId]
  );
  return res.rows.map((s) => ({
    id: s.id,
    ipAddress: s.ip_address,
    userAgent: s.user_agent,
    createdAt: s.created_at,
    lastSeenAt: s.last_seen_at,
    expiresAt: s.expires_at,
    isCurrent: s.id === currentSessionId,
  }));
}

export async function revokeUserSession(userId: string, targetSessionId: string) {
  const res = await query(
    `UPDATE sessions SET revoked_at = NOW()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
     RETURNING id`,
    [targetSessionId, userId]
  );
  if (res.rows.length === 0) {
    throw notFound('Active session not found');
  }
  return { revoked: true };
}

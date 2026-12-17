import crypto from 'crypto';
import { env } from '../config/env.ts';
import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { isEmailConfigured, sendEmail } from '../integrations/email.ts';
import { generateOpaqueToken, hashToken } from '../utils/crypto.ts';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.ts';
import { recordAuditLog } from './auditService.ts';
import type { OrgRole } from '../middleware/rbac.ts';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function createOrganization(input: {
  name: string;
  slug?: string;
  userId: string;
  sessionId?: string;
  correlationId?: string;
}) {
  const orgId = crypto.randomUUID();
  const slug =
    input.slug ||
    `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'org'}-${crypto.randomBytes(3).toString('hex')}`;
  const bankId = `reliant_org_${orgId.replace(/-/g, '')}`;

  const org = await withTransaction(async (client) => {
    const existing = await client.query('SELECT id FROM organizations WHERE slug = $1', [slug]);
    if (existing.rows.length > 0) {
      throw conflict('Organization slug is already in use', 'SLUG_TAKEN');
    }

    const res = await client.query<{
      id: string;
      name: string;
      slug: string;
      hindsight_bank_id: string;
      created_at: Date;
    }>(
      `INSERT INTO organizations (id, name, slug, hindsight_bank_id, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, slug, hindsight_bank_id, created_at`,
      [orgId, input.name, slug, bankId, input.userId]
    );

    await client.query(
      `INSERT INTO organization_members (organization_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [orgId, input.userId]
    );

    if (input.sessionId) {
      await client.query('UPDATE sessions SET active_organization_id = $1 WHERE id = $2', [
        orgId,
        input.sessionId,
      ]);
    }

    await recordAuditLog(
      {
        organizationId: orgId,
        actorUserId: input.userId,
        action: 'organization.created',
        resourceType: 'organization',
        resourceId: orgId,
        correlationId: input.correlationId,
        metadata: { name: input.name, slug },
      },
      client
    );

    return res.rows[0];
  });

  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    hindsightBankId: org.hindsight_bank_id,
    role: 'owner' as const,
    createdAt: org.created_at,
  };
}

export async function listUserOrganizations(userId: string) {
  const res = await query<{
    id: string;
    name: string;
    slug: string;
    hindsight_bank_id: string;
    is_demo: boolean;
    role: OrgRole;
    created_at: Date;
  }>(
    `SELECT o.id, o.name, o.slug, o.hindsight_bank_id, o.is_demo, om.role, o.created_at
     FROM organization_members om
     JOIN organizations o ON o.id = om.organization_id
     WHERE om.user_id = $1 AND o.deleted_at IS NULL
     ORDER BY om.joined_at ASC`,
    [userId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    hindsightBankId: r.hindsight_bank_id,
    isDemo: r.is_demo,
    role: r.role,
    createdAt: r.created_at,
  }));
}

export async function listOrganizationMembers(organizationId: string) {
  const res = await query<{
    id: string;
    user_id: string;
    email: string;
    full_name: string;
    role: OrgRole;
    joined_at: Date;
  }>(
    `SELECT om.id, om.user_id, u.email, u.full_name, om.role, om.joined_at
     FROM organization_members om
     JOIN users u ON u.id = om.user_id
     WHERE om.organization_id = $1
     ORDER BY om.joined_at ASC`,
    [organizationId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    email: r.email,
    fullName: r.full_name,
    role: r.role,
    joinedAt: r.joined_at,
  }));
}

export async function inviteOrganizationMember(input: {
  organizationId: string;
  organizationName: string;
  invitedByUserId: string;
  email: string;
  role: Exclude<OrgRole, 'owner'>;
  correlationId?: string;
}) {
  const normalizedEmail = input.email.toLowerCase().trim();
  const existingMember = await query(
    `SELECT 1 FROM organization_members om
     JOIN users u ON u.id = om.user_id
     WHERE om.organization_id = $1 AND u.email = $2`,
    [input.organizationId, normalizedEmail]
  );
  if (existingMember.rows.length > 0) {
    throw conflict('User is already a member of this organization', 'ALREADY_MEMBER');
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  const inviteRes = await query<{ id: string; status: string; expires_at: Date; created_at: Date }>(
    `INSERT INTO invitations (organization_id, email, role, token_hash, invited_by, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, status, expires_at, created_at`,
    [input.organizationId, normalizedEmail, input.role, tokenHash, input.invitedByUserId, expiresAt]
  );

  await recordAuditLog({
    organizationId: input.organizationId,
    actorUserId: input.invitedByUserId,
    action: 'organization.member_invited',
    resourceType: 'invitation',
    resourceId: inviteRes.rows[0].id,
    correlationId: input.correlationId,
    metadata: { email: normalizedEmail, role: input.role },
  });

  const acceptUrl = `${env.appUrl}/accept-invite?token=${encodeURIComponent(rawToken)}`;
  let emailDelivery: {
    sent: boolean;
    configured: boolean;
    error?: string;
    setupRequired?: string;
  };

  if (isEmailConfigured()) {
    const emailRes = await sendEmail({
      to: normalizedEmail,
      subject: `You have been invited to ${input.organizationName} on Reliant AI`,
      text: `You were invited as '${input.role}'. Accept your invitation at: ${acceptUrl}`,
    });
    emailDelivery = {
      sent: emailRes.delivered,
      configured: emailRes.configured,
      error: emailRes.error,
    };
  } else {
    emailDelivery = {
      sent: false,
      configured: false,
      error: 'Email delivery is not configured. Share the invite token securely with the user or configure SMTP.',
      setupRequired: 'Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM.',
    };
  }

  return {
    invitation: {
      id: inviteRes.rows[0].id,
      email: normalizedEmail,
      role: input.role,
      status: inviteRes.rows[0].status,
      expiresAt: inviteRes.rows[0].expires_at,
      createdAt: inviteRes.rows[0].created_at,
      // Only expose the raw invite token in the creator's API response when email isn't configured so admins can share it manually
      ...(emailDelivery.sent ? {} : { manualAcceptToken: rawToken }),
    },
    emailDelivery,
  };
}

export async function listOrganizationInvitations(organizationId: string) {
  const res = await query<{
    id: string;
    email: string;
    role: OrgRole;
    status: string;
    expires_at: Date;
    accepted_at: Date | null;
    created_at: Date;
  }>(
    `SELECT id, email, role, status, expires_at, accepted_at, created_at
     FROM invitations
     WHERE organization_id = $1
     ORDER BY created_at DESC`,
    [organizationId]
  );
  return res.rows;
}

export async function acceptInvitation(input: {
  token: string;
  userId: string;
  userEmail: string;
  correlationId?: string;
}) {
  const tokenHash = hashToken(input.token);

  return withTransaction(async (client) => {
    const inviteRes = await client.query<{
      id: string;
      organization_id: string;
      email: string;
      role: OrgRole;
      status: string;
      expires_at: Date;
    }>(
      `SELECT id, organization_id, email, role, status, expires_at
       FROM invitations
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    const invite = inviteRes.rows[0];
    if (!invite) {
      throw notFound('Invitation not found', 'INVITATION_NOT_FOUND');
    }
    if (invite.status !== 'pending') {
      throw badRequest(`Invitation is already ${invite.status}`, 'INVITATION_NOT_PENDING');
    }
    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE invitations SET status = 'expired' WHERE id = $1", [invite.id]);
      throw badRequest('Invitation has expired', 'INVITATION_EXPIRED');
    }
    if (invite.email.toLowerCase() !== input.userEmail.toLowerCase()) {
      throw forbidden('This invitation was issued for a different email address', 'INVITATION_EMAIL_MISMATCH');
    }

    await client.query(
      `INSERT INTO organization_members (organization_id, user_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (organization_id, user_id) DO UPDATE SET role = EXCLUDED.role, updated_at = NOW()`,
      [invite.organization_id, input.userId, invite.role]
    );

    await client.query(
      "UPDATE invitations SET status = 'accepted', accepted_at = NOW() WHERE id = $1",
      [invite.id]
    );

    await recordAuditLog(
      {
        organizationId: invite.organization_id,
        actorUserId: input.userId,
        action: 'organization.invitation_accepted',
        resourceType: 'invitation',
        resourceId: invite.id,
        correlationId: input.correlationId,
      },
      client
    );

    return {
      organizationId: invite.organization_id,
      role: invite.role,
    };
  });
}

export async function updateMemberRole(input: {
  organizationId: string;
  memberId: string;
  newRole: OrgRole;
  actorUserId: string;
  actorRole: OrgRole;
  correlationId?: string;
}) {
  if (input.newRole === 'owner' && input.actorRole !== 'owner') {
    throw forbidden('Only an organization owner can assign the owner role', 'OWNER_REQUIRED');
  }

  return withTransaction(async (client) => {
    const memberRes = await client.query<{ id: string; user_id: string; role: OrgRole }>(
      'SELECT id, user_id, role FROM organization_members WHERE id = $1 AND organization_id = $2',
      [input.memberId, input.organizationId]
    );
    const target = memberRes.rows[0];
    if (!target) {
      throw notFound('Organization member not found');
    }

    if (target.role === 'owner' && input.newRole !== 'owner') {
      const ownersRes = await client.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM organization_members WHERE organization_id = $1 AND role = 'owner'",
        [input.organizationId]
      );
      if (Number.parseInt(ownersRes.rows[0].count, 10) <= 1) {
        throw badRequest('Cannot demote the last owner of an organization', 'LAST_OWNER_PROTECTED');
      }
    }

    await client.query(
      'UPDATE organization_members SET role = $1, updated_at = NOW() WHERE id = $2',
      [input.newRole, target.id]
    );

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        action: 'organization.member_role_updated',
        resourceType: 'organization_member',
        resourceId: target.id,
        correlationId: input.correlationId,
        metadata: { previousRole: target.role, newRole: input.newRole },
      },
      client
    );

    return { id: target.id, userId: target.user_id, role: input.newRole };
  });
}

export async function removeMember(input: {
  organizationId: string;
  memberId: string;
  actorUserId: string;
  correlationId?: string;
}) {
  return withTransaction(async (client) => {
    const memberRes = await client.query<{ id: string; user_id: string; role: OrgRole }>(
      'SELECT id, user_id, role FROM organization_members WHERE id = $1 AND organization_id = $2',
      [input.memberId, input.organizationId]
    );
    const target = memberRes.rows[0];
    if (!target) {
      throw notFound('Organization member not found');
    }
    if (target.role === 'owner') {
      const ownersRes = await client.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM organization_members WHERE organization_id = $1 AND role = 'owner'",
        [input.organizationId]
      );
      if (Number.parseInt(ownersRes.rows[0].count, 10) <= 1) {
        throw badRequest('Cannot remove the last owner of an organization', 'LAST_OWNER_PROTECTED');
      }
    }

    await client.query('DELETE FROM organization_members WHERE id = $1 AND organization_id = $2', [
      target.id,
      input.organizationId,
    ]);

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        action: 'organization.member_removed',
        resourceType: 'organization_member',
        resourceId: target.id,
        correlationId: input.correlationId,
      },
      client
    );

    return { removed: true };
  });
}

export async function getOrganizationDetails(organizationId: string) {
  const res = await query<{
    id: string;
    name: string;
    slug: string;
    hindsight_bank_id: string;
    is_demo: boolean;
    settings: Record<string, unknown>;
    created_at: Date;
    updated_at: Date;
  }>(
    `SELECT id, name, slug, hindsight_bank_id, is_demo, settings, created_at, updated_at
     FROM organizations
     WHERE id = $1 AND deleted_at IS NULL`,
    [organizationId]
  );
  const org = res.rows[0];
  if (!org) throw notFound('Organization not found');
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    hindsightBankId: org.hindsight_bank_id,
    isDemo: org.is_demo,
    settings: org.settings || {},
    createdAt: org.created_at,
    updatedAt: org.updated_at,
  };
}

export async function updateOrganizationSettings(input: {
  organizationId: string;
  actorUserId: string;
  name?: string;
  settings?: Record<string, unknown>;
  correlationId?: string;
}) {
  const current = await getOrganizationDetails(input.organizationId);
  const mergedSettings = input.settings
    ? { ...(current.settings || {}), ...input.settings }
    : current.settings;

  const res = await query<{
    id: string;
    name: string;
    slug: string;
    hindsight_bank_id: string;
    is_demo: boolean;
    settings: Record<string, unknown>;
    updated_at: Date;
  }>(
    `UPDATE organizations
     SET name = COALESCE($1, name),
         settings = $2::jsonb,
         updated_at = NOW()
     WHERE id = $3 AND deleted_at IS NULL
     RETURNING id, name, slug, hindsight_bank_id, is_demo, settings, updated_at`,
    [input.name?.trim() || null, JSON.stringify(mergedSettings), input.organizationId]
  );

  await recordAuditLog({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    action: 'organization.settings_updated',
    resourceType: 'organization',
    resourceId: input.organizationId,
    correlationId: input.correlationId,
    metadata: { updatedName: Boolean(input.name), settingsKeys: Object.keys(input.settings || {}) },
  });

  const row = res.rows[0];
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    hindsightBankId: row.hindsight_bank_id,
    isDemo: row.is_demo,
    settings: row.settings || {},
    updatedAt: row.updated_at,
  };
}

import type { NextFunction, Request, Response } from 'express';
import { query } from '../database/pool.ts';
import { badRequest, forbidden, unauthorized } from '../utils/errors.ts';

export type OrgRole = 'owner' | 'admin' | 'engineer' | 'viewer';

const ROLE_WEIGHT: Record<OrgRole, number> = {
  viewer: 1,
  engineer: 2,
  admin: 3,
  owner: 4,
};

export interface OrgContext {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  hindsightBankId: string;
  role: OrgRole;
}

declare global {
  namespace Express {
    interface Request {
      orgContext?: OrgContext;
    }
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function hasMinimumRole(actualRole: OrgRole, minimumRole: OrgRole): boolean {
  return ROLE_WEIGHT[actualRole] >= ROLE_WEIGHT[minimumRole];
}

export function requireOrgRole(minimumRole: OrgRole = 'viewer') {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth) {
        throw unauthorized('Authentication required');
      }

      const orgIdFromParam = req.params.orgId;
      const orgIdFromHeader = req.header('x-organization-id');
      const orgIdFromQuery =
        req.method === 'GET' && typeof req.query.organizationId === 'string'
          ? req.query.organizationId
          : undefined;
      const organizationId =
        orgIdFromParam || orgIdFromHeader || orgIdFromQuery || req.auth.activeOrganizationId;

      if (!organizationId) {
        throw badRequest(
          'Organization context is required. Provide X-Organization-Id header or set an active organization.',
          'ORGANIZATION_REQUIRED'
        );
      }

      if (!UUID_REGEX.test(organizationId)) {
        throw badRequest('Invalid organization ID format', 'INVALID_ORGANIZATION_ID');
      }

      const result = await query<{
        organization_id: string;
        name: string;
        slug: string;
        hindsight_bank_id: string;
        role: OrgRole;
      }>(
        `SELECT o.id AS organization_id, o.name, o.slug, o.hindsight_bank_id, om.role
         FROM organization_members om
         JOIN organizations o ON o.id = om.organization_id
         WHERE om.organization_id = $1
           AND om.user_id = $2
           AND o.deleted_at IS NULL`,
        [organizationId, req.auth.userId]
      );

      const row = result.rows[0];
      if (!row) {
        throw forbidden('You do not have access to this organization', 'ORG_ACCESS_DENIED');
      }

      if (!hasMinimumRole(row.role, minimumRole)) {
        throw forbidden(
          `This action requires at least the '${minimumRole}' role`,
          'INSUFFICIENT_ROLE'
        );
      }

      req.orgContext = {
        organizationId: row.organization_id,
        organizationName: row.name,
        organizationSlug: row.slug,
        hindsightBankId: row.hindsight_bank_id,
        role: row.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

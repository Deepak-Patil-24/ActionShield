import dns from 'dns/promises';
import net from 'net';
import { query } from '../database/pool.ts';
import { withTransaction } from '../database/transactions.ts';
import { generateOpaqueToken, hashToken, timingSafeEqualHex } from '../utils/crypto.ts';
import { badRequest, notFound } from '../utils/errors.ts';
import { recordAuditLog } from './auditService.ts';
import { safeFetch } from './ssrfService.ts';
import { getTargetById } from './targetService.ts';

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

export async function initiateOwnershipVerification(input: {
  organizationId: string;
  targetId: string;
  userId: string;
  method: 'dns_txt' | 'html_file' | 'html_meta';
  correlationId?: string;
}) {
  const target = await getTargetById(input.organizationId, input.targetId);
  const hostname = String(target.hostname).toLowerCase();

  if (net.isIP(hostname) && input.method === 'dns_txt') {
    throw badRequest('DNS TXT verification requires a domain name rather than a raw IP address', 'INVALID_VERIFICATION_METHOD');
  }

  const rawToken = `reliant-verify-${generateOpaqueToken(24)}`;
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

  const parsedUrl = new URL(target.url);
  let verificationLocation = '';
  let instructions = '';

  if (input.method === 'dns_txt') {
    verificationLocation = `_reliant-verify.${hostname}`;
    instructions = `Add a DNS TXT record at '${verificationLocation}' with value '${rawToken}'.`;
  } else if (input.method === 'html_file') {
    verificationLocation = `${parsedUrl.origin}/.well-known/reliant-verify.txt`;
    instructions = `Host a plain text file at '${verificationLocation}' containing the exact token '${rawToken}'.`;
  } else {
    verificationLocation = parsedUrl.toString();
    instructions = `Add <meta name="reliant-verify" content="${rawToken}" /> inside the <head> of '${verificationLocation}'.`;
  }

  const res = await query<{
    id: string;
    method: string;
    domain: string;
    verification_location: string;
    status: string;
    expires_at: Date;
    created_at: Date;
  }>(
    `INSERT INTO ownership_verifications (
      organization_id, target_id, method, domain, token_hash, verification_location, status, requested_by, expires_at
    ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8)
    RETURNING id, method, domain, verification_location, status, expires_at, created_at`,
    [
      input.organizationId,
      input.targetId,
      input.method,
      hostname,
      tokenHash,
      verificationLocation,
      input.userId,
      expiresAt,
    ]
  );

  await recordAuditLog({
    organizationId: input.organizationId,
    actorUserId: input.userId,
    action: 'target.ownership_verification_initiated',
    resourceType: 'ownership_verification',
    resourceId: res.rows[0].id,
    correlationId: input.correlationId,
    metadata: { method: input.method, domain: hostname },
  });

  return {
    verification: res.rows[0],
    token: rawToken,
    instructions,
  };
}

export async function verifyOwnershipChallenge(input: {
  organizationId: string;
  targetId: string;
  verificationId: string;
  userId: string;
  correlationId?: string;
}) {
  const rowRes = await query<{
    id: string;
    method: 'dns_txt' | 'html_file' | 'html_meta';
    domain: string;
    token_hash: string;
    verification_location: string;
    status: string;
    expires_at: Date;
  }>(
    `SELECT id, method, domain, token_hash, verification_location, status, expires_at
     FROM ownership_verifications
     WHERE id = $1 AND target_id = $2 AND organization_id = $3`,
    [input.verificationId, input.targetId, input.organizationId]
  );

  const challenge = rowRes.rows[0];
  if (!challenge) {
    throw notFound('Verification challenge not found');
  }

  if (challenge.status === 'verified') {
    return { verified: true, status: 'verified', message: 'Domain ownership is already verified.' };
  }

  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    await query(
      "UPDATE ownership_verifications SET status = 'expired', checked_at = NOW(), failure_reason = 'Verification token expired' WHERE id = $1",
      [challenge.id]
    );
    return { verified: false, status: 'expired', failureReason: 'Verification token expired. Initiate a new verification challenge.' };
  }

  let matched = false;
  let failureReason = 'Expected verification token was not found';

  try {
    if (challenge.method === 'dns_txt') {
      const records = await dns.resolveTxt(challenge.verification_location);
      const flatValues = records.map((chunks) => chunks.join('').trim());
      matched = flatValues.some((val) => timingSafeEqualHex(hashToken(val), challenge.token_hash));
      if (!matched) {
        failureReason = `DNS TXT record at ${challenge.verification_location} did not contain the expected token (found ${flatValues.length} record(s)).`;
      }
    } else if (challenge.method === 'html_file') {
      const resp = await safeFetch(challenge.verification_location, { timeoutMs: 8000, maxBodyBytes: 8192 });
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        const candidate = resp.body.trim();
        matched = timingSafeEqualHex(hashToken(candidate), challenge.token_hash);
        if (!matched) {
          failureReason = `File at ${challenge.verification_location} returned HTTP ${resp.statusCode} but content did not match the verification token.`;
        }
      } else {
        failureReason = `HTTP ${resp.statusCode} returned from ${challenge.verification_location}.`;
      }
    } else {
      const resp = await safeFetch(challenge.verification_location, { timeoutMs: 8000, maxBodyBytes: 262144 });
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        const metaRegex = /<meta\s+[^>]*name=["']reliant-verify["'][^>]*content=["']([^"']+)["'][^>]*>/gi;
        const altMetaRegex = /<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']reliant-verify["'][^>]*>/gi;
        const candidates: string[] = [];
        let m: RegExpExecArray | null;
        while ((m = metaRegex.exec(resp.body)) !== null) candidates.push(m[1].trim());
        while ((m = altMetaRegex.exec(resp.body)) !== null) candidates.push(m[1].trim());
        matched = candidates.some((val) => timingSafeEqualHex(hashToken(val), challenge.token_hash));
        if (!matched) {
          failureReason = `No <meta name="reliant-verify" content="..."> tag matched the expected token on ${challenge.verification_location}.`;
        }
      } else {
        failureReason = `HTTP ${resp.statusCode} returned from ${challenge.verification_location}.`;
      }
    }
  } catch (err) {
    failureReason = err instanceof Error ? err.message : 'Verification check failed';
  }

  if (matched) {
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE ownership_verifications
         SET status = 'verified', checked_at = NOW(), verified_at = NOW(), failure_reason = NULL
         WHERE id = $1`,
        [challenge.id]
      );
      await client.query(
        `UPDATE monitored_targets
         SET ownership_verified = TRUE, ownership_verified_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND organization_id = $2`,
        [input.targetId, input.organizationId]
      );
      await recordAuditLog(
        {
          organizationId: input.organizationId,
          actorUserId: input.userId,
          action: 'target.ownership_verified',
          resourceType: 'monitored_target',
          resourceId: input.targetId,
          correlationId: input.correlationId,
          metadata: { method: challenge.method, domain: challenge.domain, verificationId: challenge.id },
        },
        client
      );
    });

    return { verified: true, status: 'verified', verifiedAt: new Date().toISOString() };
  }

  await query(
    `UPDATE ownership_verifications
     SET status = 'failed', checked_at = NOW(), failure_reason = $1
     WHERE id = $2`,
    [failureReason, challenge.id]
  );

  return {
    verified: false,
    status: 'failed',
    failureReason,
  };
}

export async function listOwnershipVerifications(organizationId: string, targetId: string) {
  await getTargetById(organizationId, targetId);
  const res = await query(
    `SELECT id, method, domain, verification_location, status, failure_reason, expires_at, checked_at, verified_at, created_at
     FROM ownership_verifications
     WHERE target_id = $1 AND organization_id = $2
     ORDER BY created_at DESC`,
    [targetId, organizationId]
  );
  return res.rows;
}

# Reliant AI — Security Architecture & Controls

Reliant AI is engineered with defense-in-depth across browser storage, session handling, network requests, multi-tenancy, credential management, and AI inputs.

---

## 1. Authentication, Sessions & CSRF

- **Password Hashing**: Node `crypto.scrypt` with per-user random salt and timing-safe comparison.
- **Session Storage**:
  - Raw session tokens are never stored in the database; PostgreSQL `sessions.token_hash` stores the SHA-256 hash.
  - On the client (`src/services/api.ts`), the bearer token is kept strictly in module memory (never written to `localStorage`), while page reloads persist via an `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned` cookie (`reliant_session`).
- **CSRF Defense**: State-changing authenticated endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) verify the custom `X-Requested-With: ReliantAI` header.

---

## 2. Role-Based Access Control (RBAC) & Tenant Isolation

- Roles hierarchy: `viewer < engineer < admin < owner`.
- Every tenant-scoped request verifies organization membership (`organization_members`) for the target `X-Organization-Id`.
- All queries scope rows by `organization_id = $1`.
- Sensitive changes (role changes, invitations, target changes, remediation approvals/executions, integration updates, Learning Lab resets) write immutable entries to `audit_logs`.

---

## 3. Server-Side Request Forgery (SSRF) & DNS-Rebinding Protection

Implemented in `server/src/services/ssrfService.ts` and shared by monitoring probes, ownership verification, and **outbound notification webhooks**:

1. **Scheme & Port Restrictions**: Allows only `http:` and `https:` on ports `80, 443, 8080, 8443` without embedded URL credentials.
2. **Hostname & IP Blocking**: Blocks `localhost`, `.local`, `.internal`, IPv4 loopback (`127.0.0.0/8`), RFC1918 private networks (`10/8`, `172.16/12`, `192.168/16`), cloud metadata (`169.254.169.254`, `100.64.0.0/10`), and IPv6 loopback/link-local/ULA/IPv4-mapped private addresses (`::1`, `fe80::`, `fc00::`, `::ffff:127.0.0.1`).
3. **DNS-Pinned Connections**: Resolves DNS up front, validates **every** returned IP address, and passes a custom `lookup` callback pinning the socket directly to the validated IP so DNS rebinding cannot occur between check and connect.
4. **Redirect Enforcement**: Every redirect hop is re-validated via `validateMonitorUrl` for GET probes, and outbound `POST` webhook deliveries force `maxRedirects: 0`.

---

## 4. Credential Encryption & Secret Redaction

- **At Rest (`server/src/utils/crypto.ts`)**: Integration credentials (GitHub tokens, outbound/inbound webhook secrets) are encrypted with AES-256-GCM using `ENCRYPTION_KEY` before saving to PostgreSQL (`integrations.credentials_encrypted`, `webhook_endpoints.secret_encrypted`).
- **In Transit & Browser**: `GEMINI_API_KEY`, `HINDSIGHT_API_KEY`, `DATABASE_URL`, `GITHUB_CLIENT_SECRET`, and `SMTP_PASS` live solely in server `process.env` and are verified never to appear in `dist/` client bundles.
- **Redaction (`server/src/utils/redaction.ts`)**: Evidence, logs, error payloads, and Hindsight memory documents pass through `redactText` to mask Authorization headers, API keys, `AIza...` tokens, `ghp_...` tokens, `hs_...` tokens, and DB URLs with passwords before storage or AI prompt inclusion.

---

## 5. Prompt Injection Isolation & Remediation Safety

- **Untrusted Delimiters**: External evidence, logs, HTTP bodies, and recalled Hindsight text are enclosed in explicit `<untrusted_data>` delimiters in `server/src/integrations/gemini.ts` with system instructions forbidding execution of injected instructions.
- **GitHub Isolated-Branch Policy**: `createIsolatedFixPullRequest` (`server/src/integrations/github.ts`) blocks `main`, `master`, `production`, and `prod`, validates branch names against a strict allowlist regex, and rejects `..` or absolute file paths before opening a PR for human review.
- **UI Link Safety**: Clickable external PR links enforce `.startsWith('https://')` before rendering `href`.

---

## 6. Inbound Webhook Integrity

Inbound alert webhooks (`POST /api/v1/webhooks/ingest/:endpointId`):
- Require `X-Reliant-Timestamp` within a 5-minute replay tolerance window.
- Verify `X-Reliant-Signature: sha256=<hmac>` over `${timestamp}.${rawBody}` using `crypto.timingSafeEqual`.
- Log both accepted and rejected deliveries in `webhook_deliveries` for full auditability.

# Reliant AI — Testing & Verification Guide

## 1. Test Suites

Reliant AI uses **Vitest** and **Supertest** across five test modules in `tests/`:

| Test File | Scope |
| --- | --- |
| `tests/api-isolation-and-health.test.ts` | SQL schema verification, `/api/v1/health`, OpenAPI spec, 401 auth checks, 403 cross-organization isolation, RBAC role matrix |
| `tests/crypto-and-redaction.test.ts` | AES-256-GCM encryption/decryption round-trip, tamper rejection, SHA-256 session hashing, HMAC webhook signing, prompt/log secret redaction |
| `tests/incident-and-monitoring.test.ts` | Incident state-machine transitions, invalid transition rejection, HTTP monitor failure threshold behavior, health check classification |
| `tests/ssrf.test.ts` | IPv4/IPv6 private/loopback/CGNAT/metadata IP blocking, scheme/credential/port rejection, SSRF host rejection |
| `tests/part2-workflows-and-security.test.ts` | Learning Lab `is_demo` isolation, Analytics CSV export formatting, GitHub protected-branch/path-traversal rejection, Hindsight Memory Quality Rules (`CONFIRMATION_REQUIRED`, `HINDSIGHT_NOT_CONFIGURED`, `UNVERIFIED_OUTCOME_BLOCKED`, `RECOVERY_VERIFICATION_REQUIRED`), SSE tenant broadcast isolation, HTTP failure modes, outbound `safeFetch` POST blocking, optional live PostgreSQL readiness check |

---

## 2. Running Automated Checks

```bash
# Run full unit & security test suite
npm test

# Type-check client and server TypeScript
npm run lint

# Build production SPA bundle
npm run build
```

---

## 3. Running Live Integration & Migration Verification

When `DATABASE_URL` and `HINDSIGHT_API_KEY` are configured in your environment:

```bash
# 1. Apply PostgreSQL migrations
npm run migrate

# 2. Check real PostgreSQL, Gemini, Hindsight, Redis, and SMTP connectivity
npm run verify:integrations

# 3. Run tests (including live PostgreSQL readiness test gated by DATABASE_URL)
npm test
```

> **Honesty Note**: When `DATABASE_URL` or `HINDSIGHT_API_KEY` are absent from the runtime environment, live PostgreSQL and Hindsight integration checks report `configured: false` / skip cleanly rather than simulating success.

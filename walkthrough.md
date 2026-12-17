# Security Summary

**Reviewed Files**: 69
**Issues Resolved**: 3

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Browser Session Token Storage | `src/services/api.ts` | 17 | The signed-in user's session bearer token was stored in `localStorage`, where any browser script running in the page could read it. | Medium | Fixed | Moved the active bearer token to in-memory module state only and rely on the `HttpOnly`, `Secure`, `SameSite=None`, `Partitioned` session cookie to persist sessions across page reloads. |
| Outbound Webhook Redirect & DNS Protection | `server/src/services/notificationService.ts` | 144 | Outbound notification webhooks checked the destination URL once and then used a generic `fetch()` call, leaving a gap if a target responded with an HTTP redirect to an internal address or changed its DNS record right after validation. | High | Fixed | Extended `safeFetch` in `server/src/services/ssrfService.ts` to support `POST` requests with `maxRedirects: 0` and DNS-pinned sockets, and switched outbound webhook dispatch and retries to use `safeFetch`. |
| GitHub Branch & External PR Link Validation | `server/src/integrations/github.ts`, `src/pages/RecoveryPage.tsx`, `src/pages/IncidentsPage.tsx` | 163 | Remediation pull requests validated branch names only against a small protected list, and the UI rendered `pullRequestUrl` links directly from stored metadata without verifying the URL scheme. | Medium | Fixed | Added strict branch-name and file-path traversal checks (`..` and leading `/`) before any GitHub API call, and enforced `https://` scheme verification in the UI before rendering clickable pull request links. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Credentials | `server/src/config/env.ts`, `server/src/utils/crypto.ts` | `GEMINI_API_KEY`, `HINDSIGHT_API_KEY`, `DATABASE_URL`, `GITHUB_CLIENT_SECRET`, and `SMTP_PASS` stay strictly on the server; stored integration tokens and webhook secrets are encrypted at rest with AES-256-GCM and redacted from logs and AI prompts. |
| Database Queries | `server/src/services/*.ts` | All PostgreSQL queries use parameterized `$1, $2, ...` placeholders and transactional row locking (`FOR UPDATE SKIP LOCKED`), with no dynamic SQL value interpolation. |
| Authentication, CSRF & RBAC | `server/src/middleware/auth.ts`, `server/src/middleware/rbac.ts` | Protected `/api/v1/*` routes verify active server-side session hashes, enforce `X-Requested-With: ReliantAI` on state-changing requests, check organization membership on every request, and enforce least-privilege roles (`viewer`, `engineer`, `admin`, `owner`). |
| Inbound Webhooks | `server/src/services/webhookService.ts` | Inbound webhook endpoints require HMAC-SHA256 signatures over `timestamp.rawBody`, compare digests in constant time, and enforce a 5-minute replay window. |
| AI Prompt Isolation | `server/src/integrations/gemini.ts`, `server/src/utils/redaction.ts` | Logs, HTML bodies, and past memories are redacted for secrets and wrapped in explicit untrusted-data delimiters before calling the Gemini Interactions API. |
| Package Dependencies | `bun.lock` | Ran read-only `bun audit` across all 331 resolved packages: 0 vulnerabilities found. |

## PoC Verification

### 1. Browser Session Token Storage (`src/services/api.ts`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Token Stored in Browser Local Storage |
| Impact | Medium |
| Affected File | `src/services/api.ts:17` |
| Test Scenario | Sign in and inspect `window.localStorage` for `reliant_session_token` or bearer session values. |

#### How It Was Fixed
Removed `localStorage` persistence for the bearer token and stored it solely in the private `inMemorySessionToken` variable inside `src/services/api.ts`. Reloading the page uses the browser-managed `HttpOnly` `reliant_session` cookie automatically via `credentials: 'include'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Login or registration response calls `setStoredSessionToken(token)` | Function executes at `src/services/api.ts:28-30` |
| 2 | `inMemorySessionToken` is updated in JavaScript module scope without calling `localStorage.setItem` | Token never enters Web Storage (`src/services/api.ts:17`) |
| 3 | Subsequent API calls attach `Authorization: Bearer ...` from memory plus `credentials: 'include'` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Session tokens can no longer be read from `localStorage` by third-party scripts or browser storage inspection.

---

### 2. Outbound Webhook Redirect & DNS Protection (`server/src/services/notificationService.ts` & `server/src/services/ssrfService.ts`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unpinned Outbound Webhook Fetch / Redirect Follow to Internal Network |
| Impact | High |
| Affected File | `server/src/services/notificationService.ts:144` |
| Test Scenario | Configure an outbound webhook to `http://169.254.169.254/latest/meta-data/` or a public server returning `302 Found -> http://127.0.0.1:8080/internal`. |

#### How It Was Fixed
Replaced raw `fetch()` calls in `dispatchNotification` and `retryFailedNotification` with `safeFetch(..., { method: 'POST', maxRedirects: 0 })`, which validates hostnames and all DNS-resolved IP addresses against private/loopback/metadata ranges, pins the TCP socket to the validated IP, and refuses redirects on webhook delivery.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `dispatchNotification` invokes `safeFetch(targetUrl, { method: 'POST', maxRedirects: 0, ... })` | Enters `safeFetch` in `server/src/services/ssrfService.ts` |
| 2 | `validateMonitorUrl` checks scheme, port, hostname, and all resolved IP addresses against `isBlockedIp` | Private/metadata destinations throw `SSRF_BLOCKED_IP` before opening any socket |
| 3 | `executePinnedRequest` pins `lookup` to `dest.resolvedIp` and `safeFetch` blocks any 3xx redirect when `maxRedirects: 0` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Outbound webhook deliveries cannot be redirected or rebound into internal cloud metadata or loopback services.

---

### 3. GitHub Branch & External PR Link Validation (`server/src/integrations/github.ts`, `src/pages/IncidentsPage.tsx`, `src/pages/RecoveryPage.tsx`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Branch/File Path Input & Unvalidated External Link Scheme |
| Impact | Medium |
| Affected File | `server/src/integrations/github.ts:163`, `src/pages/IncidentsPage.tsx:1720`, `src/pages/RecoveryPage.tsx:377` |
| Test Scenario | Attempt to open a remediation PR with `headBranch: "../main"` or `filePath: "../../etc/passwd"`, or render a `pullRequestUrl` starting with `javascript:alert(1)`. |

#### How It Was Fixed
Added strict allowlist regex validation and `..`/leading-`/` rejection on `headBranch` and `filePath` in `createIsolatedFixPullRequest` before calling GitHub's REST API, and added `.startsWith('https://')` checks in `IncidentsPage.tsx` and `RecoveryPage.tsx` before rendering clickable PR anchor elements.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller supplies `headBranch: "../main"` or `filePath: "../../etc/passwd"` to `createIsolatedFixPullRequest` | Enters validation block at `server/src/integrations/github.ts:163-174` |
| 2 | Branch regex / `..` check rejects input with `INVALID_BRANCH_NAME` or `INVALID_FILE_PATH` before any `githubRequest` call | Rejected server-side with `400` |
| 3 | UI receives `pullRequestUrl` metadata and checks `rawPrUrl.startsWith('https://')` before setting `href` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Protected branches, path-traversal arguments, and non-HTTPS PR links are rejected before execution or DOM rendering.

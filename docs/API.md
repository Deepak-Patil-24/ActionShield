# Reliant AI — REST API Reference (`/api/v1`)

Machine-readable OpenAPI 3.1 specification is served live at:
- `GET /api/v1/docs/openapi.json`

## Authentication & Tenancy Headers

- **Session**: Authenticated endpoints require either the `HttpOnly` `reliant_session` cookie (set on login/register) or `Authorization: Bearer <token>`.
- **Organization Context**: Tenant-scoped endpoints accept `X-Organization-Id: <uuid>` (or query param `organizationId` where supported, such as SSE streams). Defaults to the session's `active_organization_id`.
- **CSRF Protection**: State-changing authenticated cookie requests include `X-Requested-With: ReliantAI`.

---

## Endpoint Groups

### Health & Documentation
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Liveness and configuration flags (never leaks keys) |
| `GET` | `/api/v1/ready` | Public | Live readiness probe for PostgreSQL, Redis, Gemini, Hindsight, Worker |
| `GET` | `/api/v1/docs/openapi.json` | Public | OpenAPI 3.1.0 JSON schema |

### Authentication & Sessions
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Public | Register user + create initial organization |
| `POST` | `/api/v1/auth/login` | Public | Authenticate and receive session cookie/token |
| `POST` | `/api/v1/auth/logout` | Session | Revoke active session |
| `GET` / `PATCH` | `/api/v1/auth/me` | Session | Inspect/update profile or active organization |
| `POST` | `/api/v1/auth/password-reset/request` | Public | Request reset token (SMTP required for delivery) |
| `POST` | `/api/v1/auth/password-reset/confirm` | Public | Confirm password reset |
| `POST` | `/api/v1/auth/verify-email/confirm` | Public | Verify email token |
| `POST` | `/api/v1/auth/change-password` | Session | Rotate password & revoke other sessions |
| `GET` / `DELETE` | `/api/v1/auth/sessions` / `/sessions/:id` | Session | Inspect and revoke active sessions |

### Organizations & RBAC
| Method | Path | Min Role | Description |
| --- | --- | --- | --- |
| `GET` / `POST` | `/api/v1/organizations` | Auth | List user's orgs / Create org with isolated Hindsight bank |
| `GET` / `PATCH` | `/api/v1/organizations/:orgId` | Viewer / Admin | Read or update organization settings |
| `GET` | `/api/v1/organizations/:orgId/members` | Viewer | List members and roles |
| `GET` / `POST` | `/api/v1/organizations/:orgId/invitations` | Admin | List or issue member invitations |
| `POST` | `/api/v1/organizations/invitations/accept` | Auth | Accept invitation token |
| `GET` | `/api/v1/audit-logs` | Admin | Paginated organization audit trail |

### Monitoring Targets & Ownership Verification
| Method | Path | Min Role | Description |
| --- | --- | --- | --- |
| `GET` / `POST` | `/api/v1/targets` | Viewer / Engineer | List targets / Create SSRF-validated target |
| `GET` / `PATCH` / `DELETE` | `/api/v1/targets/:targetId` | Viewer / Engineer | Target detail, update/pause, soft delete |
| `POST` | `/api/v1/targets/:targetId/test-connection` | Engineer | Live SSRF-safe check + DB persistence |
| `GET` | `/api/v1/targets/:targetId/checks` | Viewer | Paginated monitoring check history |
| `GET` / `POST` | `/api/v1/targets/:targetId/verifications` | Viewer / Engineer | Create DNS TXT, HTML file, or HTML meta challenge |
| `POST` | `/api/v1/targets/:targetId/verifications/:id/verify` | Engineer | Execute real DNS/HTTP verification check |

### Incidents, Evidence & Gemini Investigations
| Method | Path | Min Role | Description |
| --- | --- | --- | --- |
| `GET` / `POST` | `/api/v1/incidents` | Viewer / Engineer | Search/filter/paginate incidents / Declare incident |
| `GET` | `/api/v1/incidents/:incidentId` | Viewer | Full incident workspace bundle |
| `POST` | `/api/v1/incidents/:incidentId/transition` | Engineer | Transition status (server state machine) |
| `POST` | `/api/v1/incidents/:incidentId/assign` | Engineer | Assign incident to member |
| `POST` | `/api/v1/incidents/:incidentId/comments` | Engineer | Add timeline comment |
| `POST` | `/api/v1/incidents/:incidentId/evidence` | Engineer | Attach redacted evidence |
| `GET` / `POST` | `/api/v1/incidents/:incidentId/investigations` | Viewer / Engineer | List versions / Run Hindsight Recall + Gemini investigation |
| `GET` | `/api/v1/incidents/:incidentId/investigations/compare` | Viewer | Side-by-side comparison of two investigation versions |

### Hindsight Long-Term Memory & Learning Lab
| Method | Path | Min Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/hindsight/status` | Viewer | Live Hindsight Cloud status for org |
| `GET` | `/api/v1/hindsight/memories` | Viewer | List memories inside org's Hindsight bank |
| `GET` | `/api/v1/hindsight/operations` | Viewer | Audit log of Recall/Reflect/Retain calls |
| `POST` | `/api/v1/hindsight/reflect` | Engineer | Run Hindsight Reflect synthesis query |
| `GET` | `/api/v1/incidents/:incidentId/hindsight-context` | Viewer | Recalled & retained memory context for incident |
| `POST` | `/api/v1/hindsight/incidents/:incidentId/retain` | Engineer | Confirm & retain verified outcome |
| `POST` | `/api/v1/learning-lab/initialize` | Auth | Create or open isolated `Reliant Demo` org |
| `POST` | `/api/v1/learning-lab/scenarios` | Engineer | Seed ShopFlow Incident 1 or 2 (`is_demo = TRUE` only) |
| `POST` | `/api/v1/learning-lab/reset` | Admin | Clear demo incidents & rotate Hindsight demo bank ID |
| `POST` | `/api/v1/learning-lab/incidents/:id/compare` | Engineer | Run baseline vs. memory-assisted Gemini comparison |

### Remediation, Recovery, Analytics, Notifications, Webhooks & Integrations
- **Remediation**: `GET /remediation/catalog`, `POST /incidents/:id/actions`, `POST /incidents/:id/actions/:actionId/approve`, `POST /incidents/:id/actions/:actionId/execute`, `POST /incidents/:id/executions/:execId/refresh-pr`, `POST /incidents/:id/verify-recovery`.
- **Dashboard & Analytics**: `GET /dashboard/summary`, `GET /analytics/overview`, `GET /analytics/export?format=csv|json`.
- **Notifications & SSE**: `GET /events/stream`, `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/:id/retry`, `GET`/`PUT /notifications/preferences`.
- **Integrations & Webhooks**: `GET`/`POST /integrations`, `DELETE /integrations/:id`, `POST /integrations/:id/test`, `GET /integrations/github/oauth/start`, `GET /integrations/github/repositories`, `GET`/`POST /webhooks/endpoints`, `GET /webhooks/deliveries`, `POST /webhooks/ingest/:endpointId`.

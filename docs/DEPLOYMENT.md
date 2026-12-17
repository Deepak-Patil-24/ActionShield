# Reliant AI — Production Deployment Checklist

## 1. Environment Variables

Configure these secrets strictly on the server (never in `VITE_*` variables):

| Variable | Required? | Notes |
| --- | --- | --- |
| `DATABASE_URL` | **Required** | PostgreSQL 15+ connection string (e.g., Neon with `sslmode=require`) |
| `GEMINI_API_KEY` | **Required** | Server-side Google Gemini API key |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-4-hydrogen` |
| `HINDSIGHT_API_KEY` | **Required** | Hindsight Cloud key (`hs_...`) |
| `HINDSIGHT_BASE_URL` | **Required** | Defaults to `https://api.hindsight.ai` |
| `SESSION_SECRET` | **Required** | Random 32+ byte hex secret (`openssl rand -hex 32`) |
| `ENCRYPTION_KEY` | **Required** | Random 32+ byte hex key for AES-256-GCM integration & webhook secrets |
| `APP_URL` | **Required** | Public HTTPS origin (used for CORS, OAuth callbacks, verification links) |
| `REDIS_URL` | Optional | Enables Redis when provided; PostgreSQL `background_jobs` handles queuing otherwise |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | Optional | Enables one-click GitHub OAuth alongside PAT repo setup |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Optional | Enables real verification, password reset, and incident alert emails |
| `ENABLE_BACKGROUND_WORKER` | Optional | `true` for single-node; `false` on web nodes when running dedicated workers |

---

## 2. Database Migration & Build

```bash
npm install
npm run migrate
npm run build
npm run verify:integrations
```

---

## 3. Process Topology

- **Single-Container / Small SaaS**:
  - Run `npm start` (`tsx server.ts`) on port `3000` with `ENABLE_BACKGROUND_WORKER=true`.
- **Horizontally Scaled SaaS**:
  - Web instances: `ENABLE_BACKGROUND_WORKER=false npm start`
  - Worker instances: `npm run worker` (safe to scale horizontally; jobs lock atomically using `FOR UPDATE SKIP LOCKED`).

---

## 4. Post-Deploy Smoke Checks

1. `GET /api/v1/health` returns `200 OK`.
2. `GET /api/v1/ready` returns `200 OK` with `checks.database.connected: true`, `checks.gemini.configured: true`, and `checks.hindsight.connected: true`.
3. `GET /api/v1/docs/openapi.json` returns `200 OK` OpenAPI 3.1 schema.
4. Confirm GitHub OAuth callback URL matches `${APP_URL}/api/v1/integrations/github/oauth/callback` if GitHub OAuth is enabled.

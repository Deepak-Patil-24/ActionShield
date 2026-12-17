# Reliant AI — Setup & Deployment Guide

This guide lists every external account, credential, and manual configuration step required to run Reliant AI in production.

## 1. Required Server-Side Environment Variables

| Variable | Required? | Purpose | Where to obtain |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Required** | PostgreSQL connection string for all persistent state, migrations, and job queue | Neon (`https://neon.tech`), Supabase, AWS RDS, or local PostgreSQL |
| `GEMINI_API_KEY` | **Required for AI** | Server-side Google GenAI API key for incident root-cause investigation | Google AI Studio (`https://aistudio.google.com/`) |
| `GEMINI_MODEL` | Optional | Gemini model alias (defaults to `gemini-4-hydrogen`) | Override in server env if needed |
| `HINDSIGHT_API_KEY` | **Required for Memory** | Hindsight Cloud bearer token (`hs_...`) for Retain, Recall, and Reflect | Hindsight Cloud Dashboard (`https://docs.hindsight.ai/cloud/api-integration/`) |
| `HINDSIGHT_BASE_URL` | **Required for Memory** | Hindsight Cloud API base URL (defaults to `https://api.hindsight.ai`) | Hindsight Cloud Dashboard |
| `SESSION_SECRET` | **Required in Prod** | Signs/protects session context (32+ random bytes) | `openssl rand -hex 32` |
| `ENCRYPTION_KEY` | **Required for Integrations/Webhooks** | AES-256-GCM key used to encrypt stored GitHub tokens & webhook secrets | `openssl rand -hex 32` |
| `APP_URL` | **Required in Prod** | Public origin of the app for CORS allowlist and verification links | Your hosting/Cloud Run URL |
| `REDIS_URL` | Optional | Redis connection string; falls back to PostgreSQL `background_jobs` when omitted | Upstash, Redis Cloud, or Memorystore |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | Enables real verification, password reset, and alert emails | Resend SMTP, Postmark, SendGrid, or AWS SES |

## 2. Database Setup (Neon / PostgreSQL)

1. Create a PostgreSQL 15+ database (e.g., on Neon).
2. Copy the pooled or direct connection string into `DATABASE_URL`.
3. Run migrations:
   ```bash
   npm run migrate
   ```
4. Verify `/api/v1/ready` reports `checks.database.connected: true`.

## 3. Hindsight Cloud Setup

1. Create a Hindsight Cloud account and generate an API key (`hs_...`).
2. Set `HINDSIGHT_API_KEY` and `HINDSIGHT_BASE_URL`.
3. Each Reliant AI organization automatically isolates memories into its own bank ID (`reliant_org_<uuid>`).
4. Verify connectivity via `npm run verify:integrations` or `GET /api/v1/hindsight/status`.

## 4. Background Monitoring Worker

- In single-instance deployments (`npm start` / `server.ts`), the background monitoring worker runs automatically inside the Node process when `ENABLE_BACKGROUND_WORKER=true` and `DATABASE_URL` is configured.
- In horizontally scaled deployments, set `ENABLE_BACKGROUND_WORKER=false` on web replicas and run dedicated worker processes using:
  ```bash
  npm run worker
  ```
- Job locking (`FOR UPDATE SKIP LOCKED`) ensures multiple workers never execute the same check or job concurrently.

## 5. GitHub Integration (Optional Remediation PRs)

1. Generate a fine-grained GitHub Personal Access Token with **Contents (Read & Write)** and **Pull Requests (Read & Write)** permissions on the target repository.
2. In Reliant AI, call `POST /api/v1/integrations` with `provider: "github"`, `configPublic: { owner, repo, defaultBranch }`, and `credentials: { token }`.
3. Call `POST /api/v1/integrations/:id/test` to verify connectivity before proposing `github_create_fix_pr` actions.

# Reliant AI — Multimodal AI Hackathon 2026 Submission Overview

- **Track**: *AI Agents That Learn Using Hindsight*
- **Application**: **Reliant AI** — *"An incident response agent that remembers what happened, learns what worked, and helps teams recover faster."*

---

## How Reliant AI Directly Meets the Track Criteria

1. **Real Hindsight Integration (Not Mocked)**:
   - Built directly on `@vectorize-io/hindsight-client` (`^1.3.2`) with server-side Recall, Reflect, Retain, Bank Ensure, and live version/health checks.
   - Multi-tenant bank isolation (`reliant_org_<uuid>` and `reliant_demo_<uuid>`) guarantees zero cross-tenant memory leakage.
2. **Demonstrable Agent Learning Over Time**:
   - **Recall-Before-Investigate**: Every Gemini investigation queries Hindsight first and attaches memory references + operation latency to the persisted investigation record.
   - **Strict Memory Quality Rules**: Retains outcomes **only** after explicit user confirmation (`confirmedByUser: true`), verified resolution status, and a passing `recovery_verifications` row—separating simulated actions from real fixes so bad drills never corrupt future reasoning.
   - **Learning Lab Baseline vs. Memory Comparison**: Runs two real Gemini investigations side-by-side (`skipRecall: true` vs. `skipRecall: false`) on ShopFlow Incident 2 after Incident 1 is retained.
3. **Full Production SaaS Architecture**:
   - 20+ PostgreSQL tables across transactional migrations, SSRF-protected DNS-pinned monitoring + outbound webhooks, HMAC-signed inbound webhooks, GitHub isolated-branch PR remediation, RBAC, audit logs, and real-time SSE updates.

---

## Manual Band AI Desktop Checklist (For Evaluators / Recording)

> **Important Note**: Band AI Desktop is an external desktop application and is **not** embedded, bundled, or automatically invoked inside the Reliant AI web codebase. Follow these manual steps on your workstation if using Band AI Desktop for your hackathon walkthrough or capture:

1. **Download & Install**: Obtain the official **Band AI Desktop** installer for your OS (macOS, Windows, or Linux) from Band AI's official download portal and install it locally.
2. **Start Reliant AI Locally or on Your Deployed URL**:
   - Ensure PostgreSQL, Gemini (`GEMINI_API_KEY`), and Hindsight Cloud (`HINDSIGHT_API_KEY`, `HINDSIGHT_BASE_URL`) are configured and `/api/v1/ready` reports connected.
   - Open Reliant AI at `http://localhost:3000` (or your `APP_URL`).
3. **Launch Band AI Desktop Manually**:
   - Open Band AI Desktop alongside your browser running Reliant AI.
   - Follow [`docs/DEMO_SCRIPT.md`](DEMO_SCRIPT.md) to walk through **Learning Lab -> Incident 1 -> Retain -> Incident 2 Comparison -> Memory Reflect** cleanly during your presentation/submission.

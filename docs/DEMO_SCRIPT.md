# Reliant AI — Live Hackathon Demo Script

This walkthrough demonstrates the complete **Reliant AI + Hindsight Cloud** learning loop inside the isolated **Reliant Demo** sandbox without polluting production organization data.

---

## Prerequisites

Before running the live demo:
1. Ensure `DATABASE_URL`, `GEMINI_API_KEY`, `HINDSIGHT_API_KEY`, `HINDSIGHT_BASE_URL`, `SESSION_SECRET`, and `ENCRYPTION_KEY` are configured on the server.
2. Confirm `/api/v1/ready` shows PostgreSQL, Gemini, and Hindsight Cloud connected.

---

## Step-by-Step Walkthrough (3–5 Minutes)

### 1. Sign Up & Verify Integrations
- Open Reliant AI (`/`) and register an engineering workspace account.
- Navigate to **Integrations** (`/app/integrations`) to confirm Gemini API and Hindsight Cloud both show **Connected** (honest live ping).

### 2. Initialize the Memory Learning Lab
- Navigate to **Learning Lab** (`/app/learning-lab`).
- Click **Initialize Reliant Demo Sandbox**.
  - Notice the top header clearly badges the active workspace as **Reliant Demo** with its own isolated bank (`reliant_demo_...`).
- Click **Reset Demo Lab** if re-running from a clean slate (rotates the Hindsight bank ID).

### 3. First Outage — ShopFlow Incident 1 (Cold Start)
- Click **Create ShopFlow Incident 1** (*Checkout API HTTP 500 — PgBouncer connection pool saturation*).
- Open the incident workspace (`/app/incidents/:id`) and run **Gemini Investigation**:
  - Hindsight Recall finds **0 prior memories** (cold bank).
  - Gemini inspects logs & telemetry and produces `Observed Facts`, `Inferences`, `Ranked Hypotheses`, and a recommended remediation.
- Propose & run a remediation drill (or GitHub PR if connected), record an independent **Verify Recovery** pass, transition the incident to `resolved`, and submit **Confirm & Retain in Hindsight** (`resolved_verified`).

### 4. Second Outage — ShopFlow Incident 2 (Memory-Assisted Learning Proof)
- Return to **Learning Lab** (`/app/learning-lab`) and click **Create ShopFlow Incident 2** (*Order Fulfillment API HTTP 503 timeouts & slow checkout retries*).
- Click **Run Baseline vs. Hindsight Comparison** on Incident 2:
  - Run A (`skipRecall: true`): Gemini analyzes strictly from Incident 2 evidence alone.
  - Run B (`skipRecall: false`): Hindsight Recall surfaces ShopFlow Incident 1's verified PgBouncer fix (`reliant_demo_...`), giving Gemini concrete historical context, higher evidence-grounded confidence, and verified next steps.

### 5. Cross-Incident Reflect & Real Analytics
- Open **Memory Explorer** (`/app/memory`) and run a **Reflect** query: *"What database connection pool failure patterns recurred across ShopFlow services and what verified recovery worked?"*
- Open **Analytics** (`/app/analytics`) to inspect real SQL MTTA/MTTR, availability, Hindsight operations, and export the CSV report.

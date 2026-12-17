# Reliant AI — Hindsight Memory Architecture & Learning Rules

Reliant AI uses **Hindsight Cloud** (`@vectorize-io/hindsight-client`) so its incident response agent genuinely improves across real organizational incidents rather than restarting from scratch on every alert.

---

## 1. Tenant Bank Isolation

- Every organization receives its own Hindsight bank ID (`organizations.hindsight_bank_id`):
  - Production teams: `reliant_org_<uuid>`
  - Learning Lab sandbox (`is_demo = TRUE`): `reliant_demo_<uuid>`
- Banks are ensured via `ensureOrganizationBank` in `server/src/services/hindsightMemoryService.ts` with incident mission context and security disposition metadata.
- An organization can never recall, reflect on, or write into another organization's memory bank.

---

## 2. Recall-Before-Investigate Pipeline

When `POST /api/v1/incidents/:incidentId/investigations` is called (`investigationService.ts`):

1. **Hindsight Recall**: `recallSimilarIncidents` builds a query from incident title, description, severity, target type, and sanitized evidence excerpts, and calls `client.recall(bankId, ...)`.
2. **Operation Audit**: Every Recall call writes an auditable record to `hindsight_operations` (`duration_ms`, query summary, status) and links returned memories in `hindsight_memory_references`.
3. **Explicit No-Memory Guard**:
   - If Hindsight is unavailable or disconnected, Reliant AI does **not** fabricate memory matches.
   - Instead, the API returns `409 HINDSIGHT_RECALL_UNAVAILABLE` unless the caller explicitly passes `allowWithoutMemory: true` (prompted clearly in the UI).
4. **Grounded Gemini Investigation**: Recalled memories are passed into Gemini wrapped in untrusted-data delimiters alongside observed evidence. Gemini produces a structured output separating:
   - `observedFacts` (evidence in front of us)
   - `inferences` (reasoning connecting facts + history)
   - `hypotheses` (ranked causes)
   - `recommendedActionTemplates` (mapped to the typed Remediation Catalog)

---

## 3. Reflect for Cross-Incident Reasoning

From the **Memory Explorer** (`POST /api/v1/hindsight/reflect`), engineers ask open questions such as:
- *"What checkout database saturation patterns repeated in the last 30 days and which fixes failed?"*
- Hindsight's `client.reflect(bankId, queryText, { budget })` synthesizes patterns directly from retained tenant memories and logs the operation in `hindsight_operations`.

---

## 4. Strict Retain Quality Rules

To prevent poisoning organizational memory with guesses or unverified drills, `retainVerifiedIncidentOutcome` enforces:

1. **Explicit User Confirmation Required** (`confirmedByUser: true`) — automatic silent retention is blocked (`400 CONFIRMATION_REQUIRED`).
2. **Unresolved Incidents Blocked from `resolved_verified`** — status must be `resolved` or `closed` (`400 UNVERIFIED_OUTCOME_BLOCKED`).
3. **Independent Passing Recovery Check Required** — `recovery_verifications` must contain a passing record (`verified = TRUE`) before `resolved_verified` is accepted (`400 RECOVERY_VERIFICATION_REQUIRED`).
4. **Simulation vs. Real Action Separation** — simulated executions (`is_simulated = TRUE`) are explicitly labeled `[SIMULATED]` in the retained memory document and excluded from `Real Production Actions Succeeded`.
5. **Verified Facts vs. Hypotheses** — root cause is explicitly tagged `VERIFIED FACT` vs. `HYPOTHESIS - UNVERIFIED`.
6. **Secret Redaction** — `redactText` strips bearer tokens, API keys, passwords, and private credentials before transmitting the document to Hindsight Cloud (`documentId: incident_<uuid>`).

---

## 5. Proving Learning with the Memory Learning Lab

The **Memory Learning Lab** (`server/src/services/learningLabService.ts`, `/app/learning-lab`) isolates demonstration runs inside an explicit `Reliant Demo` organization (`is_demo = TRUE`):
1. Seed **ShopFlow Incident 1** (Checkout API HTTP 500 — PgBouncer saturation).
2. Run Gemini investigation (`skipRecall` not needed; bank is empty), propose/verify recovery, and confirm **Hindsight Retain**.
3. Seed **ShopFlow Incident 2** (Orders API HTTP 503 timeouts & slow checkout retries).
4. Run **Side-by-Side Comparison** (`POST /api/v1/learning-lab/incidents/:id/compare`), which invokes **two real Gemini runs** on the same incident—one with `skipRecall: true` (baseline) and one with `skipRecall: false` (Hindsight Recall enabled)—and displays recalled memory references, confidence, and latency differences.
5. **Reset Demo Lab** clears demo incidents/executions and rotates `hindsight_bank_id` so the next demo starts cleanly from an empty Hindsight bank.

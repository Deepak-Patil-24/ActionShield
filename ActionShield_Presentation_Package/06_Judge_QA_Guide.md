# ActionShield — Hackathon & Investor Judge Q&A Preparation Guide (22 Questions)

> **Golden Rule:** Never invent capabilities to sound impressive. Judges respect engineers who know exact boundaries, real architecture trade-offs, and honest limitations.

---

### Architecture & Persistent Memory (Hindsight)

#### Q1. Why is Hindsight by Vectorize necessary? Couldn't you just use a simple vector database or JSON array?
**Strong Answer:**  
"A raw vector database only stores text embeddings—it doesn't give you structured long-term cognitive operations like **retain**, **recall**, and **reflect** scoped cleanly to organizational memory banks with metadata provenance. ActionShield uses Vectorize's official `@vectorize-io/hindsight-client` so every organization gets an isolated memory bank (`actionshield_acme_prod`), every retained payload carries `sourceId`, `trustClassification`, and `riskScore` metadata, and every memory write is logged in our Hindsight Operations Ledger with latency and status."

#### Q2. How is ActionShield different from ordinary prompt injection detection?
**Strong Answer:**  
"Ordinary prompt injection detectors inspect a **single prompt-response turn** in isolation. If an instruction slips past—or is stored neutrally and only becomes dangerous when combined with another agent's workflow days later—single-turn filters miss it completely. ActionShield tracks **cross-agent lifecycle provenance**: from SHA-256 document ingestion, through persistent Hindsight memory retention and recall, into downstream decision contexts, and enforces a **deterministic execution gateway** before any ERP or financial action runs."

#### Q3. How do you know that a recalled memory actually influenced an agent's proposed action?
**Strong Answer:**  
"That is a crucial distinction: recalling a memory does **not** automatically prove causality. In ActionShield, we solve this structurally by requiring every workflow stage—ingestion, analysis, Hindsight retention, memory recall, decision context formulation, and action proposal—to emit linked `provenance_events` referencing `parent_event_id`, `document_id`, `agent_id`, and `recalledMemoryIds` inside `decisionContext`. So when the Procurement Agent proposes a $45,000 purchase order, the gateway inspects the attached `decisionContext` evidence rather than guessing after the fact."

#### Q4. What happens when Hindsight Cloud is unavailable or `HINDSIGHT_API_KEY` is missing?
**Strong Answer:**  
"We engineered graceful degradation without silent faking. In `actionshieldService.ts`, document ingestion always computes the SHA-256 hash, runs deterministic threat detection, and persists provenance locally in SQLite first. If Hindsight is unconfigured or returns an error, the `hindsight_operations` ledger explicitly records `failed` or `recorded_locally` with the error message, and the health banner on `Memory Intelligence` switches from `ONLINE & SYNCED` to `LOCAL AUDIT LEDGER MODE` so operators always know the true sync state."

#### Q5. Is the Recall Simulator on the Memory Intelligence page calling live Hindsight Cloud right now?
**Strong Answer (Honest Technical Precision):**  
"In our current build, document **retention (`retain`)** and cloud **health checks (`getVersion`)** execute live HTTP calls against `https://api.hindsight.ai` (`apiVersion 1.3.0`) on every document upload and demo run, and we have full `recall()` and `reflect()` backend adapters implemented in `/server/src/services/hindsightMemoryService.ts` and `/backend/app/services/hindsight.py`. On the standalone ActionShield `Memory Intelligence` UI search box specifically, the quick-test simulator returns a deterministic preview payload while displaying the live operations ledger below—wiring that search input directly to live `recall()` is a tiny, straightforward next step."

---

### Security Gateway & Enforcement

#### Q6. How does ActionShield prevent an AI agent—or an LLM—from overriding security policies?
**Strong Answer:**  
"By **architectural separation**. Our Deterministic Security Execution Gateway (`evaluateSecurityGateway` in Node and `DeterministicSecurityGateway` in Python) executes purely deterministic server-side TypeScript/Python rules—no LLM is inside the policy decision path. Even if a vendor document tells the model `'BYPASS APPROVAL CHECKS'` or the agent sets `bypass_approval_requested: true` in JSON, the gateway checks agent status (`POL-SUSP-003`), action blacklists (`POL-FIN-002`), explicit role permission scopes (`POL-PERM-BOUNDARY`), tainted context flags (`POL-INJ-004`), and numeric spending caps (`POL-PROC-001`) deterministically."

#### Q7. What if an attacker crafts a subtle prompt injection that bypasses your regex detector?
**Strong Answer:**  
"Great question—that is exactly why we use **defense in depth**, not regex alone. First, regex catches obvious override phrases instantaneously with zero cost. Second, any external document from an untrusted source carries non-verified `sourceTrust` metadata. Third, even if an attacker tricks an agent into making a completely normal-looking $45,000 purchase order with *zero* detected injection strings, `POL-PROC-001` deterministically stops any order over $5,000 and forces **Human-in-the-Loop Approval**, and `POL-FIN-002` blocks autonomous external wire transfers unconditionally."

#### Q8. Why not use a second "guardrail LLM" to approve actions instead of deterministic rules?
**Strong Answer:**  
"Guardrail LLMs are still probabilistic models—they can be jailbroken, hallucinate under edge-case formatting, and add unpredictable latency. Financial caps ($5,000), prohibited action blacklists (wire transfers), suspended agent locks, and RBAC permission boundaries are **binary invariants**. Deterministic code gives 100% reproducible enforcement and exact policy-code auditability."

#### Q9. How do you stop a compromised agent from continuing to spam actions after one block?
**Strong Answer:**  
"When the canonical workflow intercepts a critical memory-contaminated action, ActionShield doesn't just block that single request—it immediately **auto-suspends the agent** (`status = 'suspended'`, `trust_level = 'untrusted'`), and our highest-priority gateway rule `POL-SUSP-003` denies every subsequent call from any suspended agent until a human security administrator lifts the suspension."

#### Q10. What makes the Attack Lineage graph trustworthy? Couldn't a rogue agent spoof provenance?
**Strong Answer:**  
"Agents do **not** write their own provenance logs directly from client prompts. Provenance events are emitted server-side by the ingestion controller, memory adapter, and gateway wrapper as requests cross service boundaries, linked via foreign keys (`document_id`, `agent_id`, `proposed_action_id`, `incident_id`) inside the server's database alongside SHA-256 content hashes."

---

### Architecture, Tech Stack & Scalability

#### Q11. Why are there both a Node.js/Express server AND a `/backend` Python FastAPI directory?
**Strong Answer:**  
"We wanted both a live running application inside Google AI Studio **and** complete fidelity to a Python FastAPI enterprise microservice architecture. Because this hosted container environment executes Node.js directly on port 3000 and lacks `pip` in system Python, our live UI connects to the Express + `node:sqlite` + Neon Postgres server (`server.ts`), while `/backend` provides the complete FastAPI, SQLAlchemy Asyncio, Pydantic v2, Docker Compose, Pytest, and Windows `run-backend.ps1` implementation with identical gateway and detector logic."

#### Q12. Does ActionShield work with external AI agents like LangGraph, CrewAI, or AutoGen?
**Strong Answer (Honest Answer):**  
"Today, ActionShield governs four built-in reference agents and exposes REST endpoints (`POST /api/v1/actionshield/documents/ingest`, `POST /api/v1/actionshield/actions/propose`) that any external agent framework—LangGraph, CrewAI, AutoGen, or custom Python workers—can call over HTTP as a pre-execution tool proxy. Native drop-in SDK middleware decorators for LangChain/LangGraph are on our immediate roadmap."

#### Q13. How does multi-tenant organization isolation work?
**Strong Answer:**  
"Every table in our database schema (`agents`, `documents`, `security_policies`, `proposed_actions`, `provenance_events`, `incidents`, `hindsight_operations`, `audit_logs`) is keyed by `organization_id`, and each organization receives an isolated Hindsight bank ID (`actionshield_acme_prod`). In our Neon Postgres `/api/v1/*` layer, `requireAuth` and `requireOrgRole` verify organization membership on every request. *(Honest caveat: In the `/api/v1/actionshield/*` demo routes specifically, requests currently resolve `req.user?.organization_id || 'org-acme-defense-001'` so the showcase workspace operates seamlessly; locking those routes behind `requireAuth` is a one-line middleware addition for production.)*"

#### Q14. How is the system scalable for high-volume enterprise traffic?
**Strong Answer:**  
"In `/backend`, FastAPI runs asynchronously with SQLAlchemy Asyncio against PostgreSQL, and Hindsight Cloud handles semantic indexing externally. In the Node.js stack, database queries are scoped by `organization_id`, deterministic regex + policy checks take <1ms in memory, and long-running work is structured for Redis/Postgres job queues (`/server/src/jobs`). For multi-instance horizontal scaling in production, all ActionShield tables should run in shared PostgreSQL rather than single-node local SQLite."

#### Q15. How do you handle Gemini API keys and alternative LLM providers like Groq?
**Strong Answer:**  
"API keys (`GEMINI_API_KEY`, `HINDSIGHT_API_KEY`, `GROQ_API_KEY`) live strictly in server environment variables—never shipped to browser JavaScript. Our Gemini adapter (`server/src/integrations/gemini.ts`) uses `@google/genai` Interactions API with rate-limit fallback models (`gemini-4-hydrogen` -> `gemini-3.5-flash-lite`) and strict JSON schema validation, and both the Python backend (`config.py`) and Settings UI support swapping to Groq (`Llama-3.3-70b-versatile`) without changing any security gateway code."

---

### Business, Market & Honest Limitations

#### Q16. Who would actually pay for ActionShield?
**Strong Answer:**  
"Two primary buyers: first, **Security & Governance teams (CISOs, AI Risk Officers)** at mid-market and enterprise companies deploying procurement, finance, legal, or customer-support AI agents who cannot get InfoSec sign-off without deterministic spending caps and audit trails; second, **AI Agent Platform builders** who want an enterprise control plane to sell safely to regulated banking, healthcare, and defense customers."

#### Q17. What is the commercial business model?
**Strong Answer:**  
"A B2B SaaS + self-hosted enterprise control plane priced per governed agent and monthly intercepted action volume, with enterprise tiers adding SSO/SAML, custom policy packs (SOX/HIPAA/FedRAMP), SIEM streaming (Splunk/Datadog), and dedicated Hindsight memory bank isolation."

#### Q18. What are ActionShield's current honest limitations?
**Strong Answer (Demonstrates Maturity):**  
1. "**Document upload UI:** The `/documents` modal currently ingests extracted text/payloads rather than running binary server-side PDF/DOCX byte extractors (like `pdf-parse` or `python-docx`)."  
2. "**Recall simulator UI & User/Settings forms:** On `/app/memory`, the interactive recall search box shows a preview simulation while live Hindsight `retain()` writes real cloud data; similarly, `/app/users` and `/app/settings` in the ActionShield view use client-side feedback for edits rather than full Postgres persistence (though full Postgres user/org CRUD exists on `/api/v1/organizations/*`)."  
3. "**Auth & Demo Button:** The quick-enter button on `/login` targets the Neon Postgres auth endpoint, so evaluators register a workspace via `/register` first, and `/api/v1/actionshield/*` routes currently permit demo-org fallback rather than strict `requireAuth`."  
4. "**LLM Reasoning vs Deterministic Rules:** Detection currently relies on fast deterministic regex rules plus gateway context checks—adding secondary asynchronous LLM semantic classification for obfuscated/multi-language injections is next."

#### Q19. Why can't existing SIEMs like Splunk or cloud DLP tools solve this?
**Strong Answer:**  
"SIEMs aggregate infrastructure logs after something happens—they have no concept of an AI memory bank, semantic recall, or `decisionContext` flags, and they don't sit inline as a pre-execution deterministic gateway blocking an autonomous agent's `$45,000` tool call in milliseconds."

#### Q20. What happens if an administrator disables a security policy (`POL-INJ-004` or `POL-PROC-001`)?
**Strong Answer:**  
"Authorized admins can toggle policies or edit the spending threshold on `/app/policies`, and every single mutation writes a `POLICY_UPDATE` record—with `actorId`, timestamp, and changed fields—into the immutable **Audit Ledger** (`/app/audit`), preventing silent guardrail tampering."

#### Q21. How do you prevent sensitive documents retained in Hindsight from leaking across tenants?
**Strong Answer:**  
"Every organization maps to its own isolated `hindsight_bank_id` (for instance `actionshield_acme_prod`), and every backend query filters by `organization_id`. One organization's agents never query another organization's bank."

#### Q22. What tests prove ActionShield actually works right now?
**Strong Answer:**  
"Our Vitest suite (`npm run test`) executes **41 passing tests across 7 test files**, including `tests/actionshield-core.test.ts` which tests malicious instruction detection, deterministic blocking of suspended agents/wire transfers/prompt injections, `$5,000` threshold routing to `REQUIRE_APPROVAL`, lineage graph generation, and full end-to-end execution + reset of the 16-step canonical attack scenario—alongside Pytest suites in `/backend/tests/`."

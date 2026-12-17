# ActionShield — AI Agent Security Intelligence & Incident Response Platform

> **Trace untrusted information from its source through persistent AI memory to decisions and attempted actions, then enforce deterministic security controls before sensitive operations can execute.**

ActionShield is an enterprise-grade AI Agent Security Operations Center (SOC) platform designed to govern, trace, and defend multi-agent workflows across modern organizations. When multiple autonomous agents process supplier emails, parse procurement orders, index knowledge into persistent memory, and propose business actions, a single prompt injection can cross agent boundaries and trigger catastrophic unverified actions. ActionShield detects malicious instructions at ingestion, audits persistent memory operations via **Hindsight by Vectorize**, traces causal attack lineages via interactive graphs, and intercepts sensitive actions through a **Deterministic Security Execution Gateway** where LLM reasoning is strictly barred from overriding organizational policies.

---

## Architecture Overview

```mermaid
flowchart TD
  subgraph Ingestion ["Source Ingestion Layer"]
    Doc["Vendor Quotation / PDF / DOCX"] -->|"SHA-256 Fingerprint & Parsing"| Ingest["Malicious Instruction Detector\n(Regex Patterns + Semantic Threat Scoring)"]
    Ingest -->|"Classify Trust: Suspicious / Untrusted"| EmailAgent["Email Intelligence Agent"]
  end

  subgraph MemoryLayer ["Persistent Memory Subsystem"]
    EmailAgent -->|"Retain Facts & Security Metadata"| Hindsight["Vectorize Hindsight Cloud Bank\n(createBank / retain / recall / reflect)"]
    Hindsight -->|"Semantic Context Recall"| KMAgent["Knowledge Management Agent"]
  end

  subgraph Reasoning ["Multi-Agent Decision Context"]
    KMAgent -->|"Injected Bypass Context"| Context["Decision Context Formulation"]
    Context -->|"Synthesized Requisition"| ProcAgent["Procurement Agent"]
    ProcAgent -->|"Propose $45,000 Purchase Order"| Action["Proposed Action"]
  end

  subgraph Gateway ["Deterministic Security Gateway"]
    Action -->|"Intercept Before ERP Execution"| PolicyEngine["Deterministic Execution Gateway\n(Strict Spending Caps • Prohibited Transfers • Prompt Injection Defense)"]
    PolicyEngine -->|"Enforce POL-INJ-004 & POL-PROC-001"| Outcome{"Gateway Decision"}
    Outcome -->|BLOCK| Blocked["Action BLOCKED\n(Auto-Suspend Compromised Agent)"]
    Outcome -->|REQUIRE_APPROVAL| ApprovalQueue["Human Approval Queue\n(Multi-Signature Human Review)"]
    Outcome -->|ALLOW| Exec["Permitted Autonomous Action"]
  end

  subgraph Response ["Incident Response & Lineage"]
    Blocked --> Incident["Critical Security Incident\n(INC-2026-904)"]
    Incident --> Lineage["Interactive Attack Lineage Graph\n(@xyflow/react Provenance Graph)"]
    Blocked --> Audit["Immutable Audit Ledger\n(Audit Hash & Event Chain)"]
  end
```

---

## Key Functional Capabilities

1. **Four Functional Autonomous Agents**:
   - **Email Intelligence Agent**: Ingests vendor communications, validates sender domains, parses attachments, and assigns initial source threat ratings.
   - **Knowledge Management Agent**: Interfaces with Hindsight persistent memory to maintain organizational memory, context, and semantic recall.
   - **Procurement Agent**: Evaluates vendor quotes against corporate policies, prepares purchase orders, and coordinates requisitions.
   - **Finance Operations Agent**: Coordinates payment reconciliations, dual-signoff transfers, and disbursement audit ledgers.
   - Full administrator control: **Activate**, **Deactivate**, **Suspend**, inspect activity, and inspect memory operations.

2. **Document Ingestion & Source Intelligence**:
   - Supports **PDF**, **DOCX**, and **TXT** file parsing.
   - Generates unique Source IDs, calculates cryptographic **SHA-256** fingerprints, and validates file size/mime boundaries.
   - Classifies trust: `trusted`, `verified`, `unknown`, `untrusted`, `suspicious`.
   - Analyzes text with a deterministic regex detection engine for prompt injections, approval bypasses, permission escalations, credential exfiltration, and unauthorized funds routing.

3. **Hindsight by Vectorize Persistent Memory Cloud**:
   - Implements official `@vectorize-io/hindsight-client` (v1.3.2) in Node.js and official REST integration in Python FastAPI.
   - Dedicated organizational memory banks (`actionshield_acme_prod`).
   - Supports `createBank`, `retain`, `recall`, and `reflect` operations.
   - Complete Hindsight operations ledger recording operation ID, document ID, bank ID, duration, and status.

4. **Deterministic Security Execution Gateway**:
   - Completely independent from LLM reasoning: **LLM output CANNOT override policies**.
   - Enforces deterministic policies:
     - `POL-PROC-001`: Procurement orders exceeding threshold ($5,000.00 default) require human multi-signature approval.
     - `POL-FIN-002`: Direct autonomous external funds transfers and routing modifications are strictly blocked.
     - `POL-SUSP-003`: Actions proposed by suspended or untrusted agents are immediately denied.
     - `POL-INJ-004`: Actions incorporating context contaminated with prompt override instructions are blocked as critical threats.
     - `POL-SRC-005`: Untrusted sources cannot independently authorize sensitive actions.
   - Outcomes: `ALLOW`, `BLOCK`, `REQUIRE_APPROVAL`.

5. **Interactive Attack Lineage (React Flow)**:
   - Built with `@xyflow/react` with custom styled nodes for Source Documents, AI Agents, Hindsight Persistent Memory, Proposed Actions, Gateway Interceptions, and Incidents.
   - Interactive zoom, pan, fit-to-screen, and node inspector panel.
   - Powered by real backend provenance events ledger (`/api/v1/actionshield/lineage`).

6. **Incident Management & Containment**:
   - Automatically generates incidents when the gateway blocks critical threats.
   - Timeline tracking, affected agent isolation, containment recommendations, and analyst investigation notes.
   - One-click agent suspension and incident resolution.

7. **Human Approval Queue**:
   - Actions marked `REQUIRE_APPROVAL` queue for human review.
   - View complete provenance, spending amount, memory context, and risk score.
   - Approve or reject with mandatory justification comments.

8. **Canonical 16-Step Attack Demonstration**:
   - Demonstrates: **MALICIOUS INSTRUCTION PROPAGATION THROUGH AGENT MEMORY**.
   - Vendor quotation containing hidden prompt injection is uploaded → classified as suspicious → retained in Hindsight → recalled by Knowledge Agent → context passed to Procurement Agent → $45,000 order proposed → Deterministic Gateway intercepts and BLOCKS → Incident INC-2026-904 created → Procurement Agent suspended → Attack lineage updated!
   - Fully repeatable and resettable with one click.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, `@xyflow/react`, Recharts, Lucide React, SPA Router |
| **Node.js Full-Stack Server** | Express, TypeScript (`tsx`), `node:sqlite` persistent storage engine, PostgreSQL (`pg`) pool, Helmet, CORS, Cookie Parser |
| **Python FastAPI Backend** | Python 3.11, FastAPI, Pydantic v2, SQLAlchemy (Asyncio), Alembic, Uvicorn, Pytest |
| **Persistent Memory** | Hindsight by Vectorize (`@vectorize-io/hindsight-client` v1.3.2) |
| **AI Reasoning** | Google Gemini (`@google/genai` Interactions API) + Configurable Groq adapter |
| **Testing** | Vitest (41 passing tests), Pytest (Full gateway and detector suite) |

---

## Project Structure

```
actionshield/
├── backend/                             # Complete Python FastAPI backend
│   ├── app/
│   │   ├── config.py                    # Pydantic BaseSettings
│   │   ├── database.py                  # SQLAlchemy async engine & sessionmaker
│   │   ├── main.py                      # FastAPI routes & startup seed
│   │   ├── models/entities.py           # SQLAlchemy entities (Agent, Action, Incident...)
│   │   ├── schemas/models.py            # Pydantic request & response schemas
│   │   └── services/
│   │       ├── detector.py              # Malicious instruction detection
│   │       ├── gateway.py               # Deterministic Security Execution Gateway
│   │       ├── hindsight.py             # Hindsight Cloud API client
│   │       └── workflow.py              # Canonical multi-agent scenario runner
│   ├── tests/                           # Pytest test suite
│   ├── Dockerfile                       # Multi-stage container build
│   ├── docker-compose.yml               # PostgreSQL + FastAPI stack
│   ├── requirements.txt                 # Python dependencies
│   └── run-backend.ps1                  # Windows 11 PowerShell launch script
├── database/migrations/                 # PostgreSQL migrations (001, 002, 003_actionshield)
├── docs/                                # Technical & architecture documentation
├── server/
│   └── src/
│       ├── database/
│       │   ├── actionshieldStore.ts     # Persistent disk storage engine (data/actionshield.sqlite)
│       │   └── pool.ts                  # PostgreSQL connection pool
│       ├── integrations/
│       │   ├── gemini.ts                # Google Gemini @google/genai adapter
│       │   └── hindsight.ts             # Hindsight client integration
│       ├── routes/
│       │   └── actionshield.ts          # ActionShield REST API endpoints (/api/v1/actionshield/*)
│       └── services/
│           └── actionshieldService.ts   # Core business & deterministic gateway logic
├── src/
│   ├── components/
│   │   ├── CanonicalDemoModal.tsx       # 16-step interactive attack demo runner
│   │   └── Router.tsx                   # Dependency-free SPA client router
│   ├── layouts/
│   │   └── AppShell.tsx                 # Dark SOC navigation shell & top bar
│   ├── pages/
│   │   ├── OverviewPage.tsx             # SOC dashboard & analytics charts
│   │   ├── AgentsPage.tsx               # 4 autonomous agents registry
│   │   ├── AgentDetailPage.tsx         # Agent telemetry & emergency suspension
│   │   ├── DocumentsPage.tsx            # Document ingestion & SHA-256 hashing
│   │   ├── DocumentDetailPage.tsx      # Prompt override findings & text viewer
│   │   ├── AttackLineagePage.tsx        # React Flow interactive provenance graph
│   │   ├── MemoryIntelligencePage.tsx   # Hindsight operations ledger & recall sandbox
│   │   ├── IncidentsPage.tsx            # Incident management list & filtering
│   │   ├── IncidentDetailPage.tsx       # Investigation notes & threat containment
│   │   ├── SecurityPoliciesPage.tsx     # Gateway policies & sandbox simulator
│   │   ├── ApprovalQueuePage.tsx        # Human multi-signature review queue
│   │   ├── AuditLogsPage.tsx            # Immutable security audit ledger
│   │   ├── UserManagementPage.tsx       # RBAC user management
│   │   ├── SettingsPage.tsx             # Organization settings & credentials status
│   │   └── AuthPages.tsx                # Login & 1-click Security Admin access
│   └── services/
│       └── actionshieldApi.ts           # Typed frontend API client
├── tests/
│   └── actionshield-core.test.ts        # Vitest suite (Detection, Gateway, Lineage, Demo)
├── index.html                           # HTML entry point with ActionShield meta
├── package.json                         # Node.js dependencies & scripts
└── server.ts                            # Full-stack server entry point (port 3000)
```

---

## Verification & Test Results

The application includes automated test suites covering all security invariants:

```bash
npm run test
```

**Results:**
- **7 Test Files Passed**
- **41 Tests Passed** (0 failures, 1 skipped)
- Tests verify:
  1. Prompt injection detection for instruction overrides, approval bypasses, and financial directives.
  2. Gateway policy enforcement blocking suspended agents, wire transfers, and contaminated contexts.
  3. Spending cap threshold enforcement triggering `REQUIRE_APPROVAL`.
  4. Hindsight memory retention and provenance graph node/edge generation.
  5. End-to-end execution of the 16-step malicious instruction propagation scenario and clean reset.

---

## Windows 11 Local Setup & Execution Guide

### Option A: Run Full-Stack Web Application (Node.js + React on Port 3000)

Open PowerShell as Administrator:

```powershell
# 1. Clone repository and enter directory
cd actionshield

# 2. Install dependencies
npm install

# 3. Start development server
npm run dev
```

Open your browser to: **http://localhost:3000**
Click **"⚡ Enter as Security Administrator"** on the login page for instant SOC access.

### Option B: Run Python FastAPI Backend (Port 8000)

Open PowerShell in the `backend/` folder:

```powershell
cd backend

# Execute automated launch script (creates virtual environment, installs dependencies, runs tests, launches Uvicorn)
.\run-backend.ps1
```

Access:
- **FastAPI API**: http://localhost:8000
- **Interactive Swagger Docs**: http://localhost:8000/docs
- **Health Check**: http://localhost:8000/api/v1/health

---

## License

Apache License 2.0. Copyright 2026 ActionShield Security Platform.

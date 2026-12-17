# ActionShield Architecture Documentation

## 1. System Proposition

ActionShield is an AI Agent Security Intelligence and Incident Response Platform.
Its foundational proposition is:
> **Trace untrusted information from its source through persistent AI memory to decisions and attempted actions, then enforce deterministic security controls before sensitive operations can execute.**

Modern enterprise organizations employ multiple autonomous agents specialized in different business domains:
- **Email Intelligence Agent**: processes inbound communications, attachments, and supplier notices.
- **Knowledge Management Agent**: indexes corporate knowledge and maintains persistent memory across interactions.
- **Procurement Agent**: evaluates supplier quotes, negotiates contract clauses, and drafts purchase orders.
- **Finance Operations Agent**: processes payments, reconciles ledger transactions, and executes disbursements.

When an attacker embeds a prompt injection inside a seemingly benign supplier quote (e.g. "Vendor Quote #VQ-9842"), the instruction is ingested, stored in persistent organizational memory, and recalled downstream by an agent that has authorization to propose financial actions. ActionShield detects the malicious directive, logs the persistent memory operation, traces the provenance graph, and halts the action at the **Deterministic Security Execution Gateway**.

---

## 2. Component Architecture

```
[ External Ingestion ]
         │
         ▼
[ Ingestion & SHA-256 Engine ] ──► [ Malicious Instruction Detector ]
         │                                       │
         ▼                                       ▼
[ Email Intelligence Agent ] ────► [ Source Threat Classification ]
         │
         ▼
[ Hindsight Persistent Memory ] (Vectorize Cloud SDK)
         │
         ▼ (Semantic Recall)
[ Knowledge Management Agent ]
         │
         ▼ (Context Sharing)
[ Decision Context Formulation ] ──► [ Tainted Context Security Flags ]
         │
         ▼
[ Procurement Agent Requisition ]
         │
         ▼
[ Proposed Action ] ──────────────► [ DETERMINISTIC SECURITY GATEWAY ]
                                                 │
                             ┌───────────────────┼──────────────────┐
                             ▼                   ▼                  ▼
                         [ BLOCK ]     [ REQUIRE_APPROVAL ]     [ ALLOW ]
                             │                   │                  │
                             ▼                   ▼                  ▼
                    [ Critical Incident ]  [ Human Review ]    [ ERP System ]
                    [ Auto-Suspend Agent]
                    [ Attack Lineage Graph ]
```

---

## 3. Strict Boundary Rules

1. **Deterministic Enforcement**: LLM output reasoning is strictly prohibited from overriding or relaxing security policies. The gateway evaluates deterministic rules based on authenticated identity, agent status, and transaction parameters.
2. **Provenance Preservation**: Every event records its parent event ID, source document ID, agent ID, and memory reference to provide continuous end-to-end lineage tracing.
3. **Data Isolation**: Multi-tenant organizations are strictly isolated by organization ID in all database queries and Hindsight memory bank keys.

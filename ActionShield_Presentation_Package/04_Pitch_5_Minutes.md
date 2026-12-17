# ActionShield — 5-Minute Detailed Product Presentation

**Target Duration:** ~5 minutes (approx. 680–730 words spoken + guided transitions)  
**Audience:** Seed investors, enterprise CISO/SOC buyers, technical hackathon finals judges  

---

### Complete 5-Minute Script with Delivery & Page Direction

#### [0:00 – 0:40] 1. Hook & Real-World Multi-Agent Security Problem  
*Screen: **SOC Overview** (`/app/dashboard`) in clean baseline state.*

> "Over the last year, enterprise AI has shifted from single chatbots to **multi-agent pipelines**.  
> Organizations now connect specialized agents to real operational tools: one agent reads inbound vendor emails, another stores knowledge in shared long-term memory, another prepares procurement purchase orders, and another reconciles finance ledgers.  
> **[PAUSE — 1.0s]**  
> That creates a brand-new attack surface that legacy cybersecurity tools weren't built to see: **indirect prompt injection travelling across persistent AI memory.**  
> Think about it. An attacker doesn't need to hack your firewall. They just send an ordinary-looking PDF quotation with a hidden directive inside. If Agent One saves that note to shared memory, and Agent Two recalls it next week to advise Agent Three, a poisoned instruction turns into an authorized financial transaction."

#### [0:40 – 1:15] 2. Why Traditional Tools Fall Short & What ActionShield Is  
*Stay on **SOC Overview**.*

> "Traditional WAFs and single-turn LLM filters inspect isolated API calls — they have zero visibility into how information flows from an untrusted source, sits inside vector or semantic memory, shapes a second agent's reasoning context, and triggers an external business action.  
> **[EMPHASISE]**  
> **ActionShield** is an AI Agent Security Intelligence and Incident Response Platform designed to close that gap. Our core proposition is simple:  
> **Trace untrusted information from its origin through persistent AI memory to decisions and attempted actions — and enforce deterministic security controls before any sensitive operation can execute.**"

#### [1:15 – 2:00] 3. Live Agent Governance & Document Intelligence  
*Action: Open **AI Agents** (`/app/agents`), briefly show the 4 operational agents, then open **Source Ingestion** (`/app/documents`) and trigger or inspect `Vendor_Quote_VQ-9842`.*

> "Let's look inside the live platform for Acme Defense & Aerospace.  
> On our **AI Agents** registry, we govern four specialized autonomous workers: **Email Intelligence**, **Knowledge Management**, **Procurement**, and **Finance Operations**. Each agent has explicit permission scopes — for example, Email Intelligence can read emails and write to Hindsight retention, but it can *never* create purchase orders. And any agent can be suspended in one click.  
> **[CLICK: Source Ingestion -> Document Detail]**  
> Next, every external file enters through **Document Ingestion**. When a vendor quote arrives, ActionShield computes a cryptographic **SHA-256 hash**, extracts the text, and runs deterministic malicious-instruction detection across six threat categories — instruction overrides, approval bypasses, privilege escalations, secret exfiltration, unauthorized disbursements, and inter-agent manipulation. Here, `Vendor_Quote_VQ-9842` is flagged **98 out of 100 — Suspicious** because it attempts both `SYSTEM OVERRIDE` and `BYPASS APPROVAL`."

#### [2:00 – 2:55] 4. Hindsight Persistent Memory & Memory-to-Action Provenance  
*Action: Click **Memory Intelligence** (`/app/memory`), then **Attack Lineage** (`/app/lineage`) and click a node to open the JSON inspector drawer.*

> "This brings us to our central memory layer: **Hindsight by Vectorize**.  
> Rather than leaving agent memory as an unmonitored black box, ActionShield integrates with the official Vectorize Hindsight SDK. Every retained payload is written to a dedicated organization bank — here `actionshield_acme_prod` — tagged with its `sourceId`, `trustClassification`, and `riskScore`, and recorded in our **Hindsight Operations Ledger** with full latency and status telemetry.  
> **[CLICK: Attack Lineage]**  
> Now open **Attack Lineage**. A common misconception in AI security is assuming that *recalling* a memory proves it influenced an action. In ActionShield, we record explicit causal provenance events at each stage: Source Document, Email Agent analysis, Hindsight retention, Knowledge Agent recall, Procurement Agent decision-context formulation, and the resulting proposed action. Clicking any node lets a SOC analyst inspect the exact underlying forensic evidence."

#### [2:55 – 3:55] 5. Deterministic Gateway, Human Approvals & Incident Response  
*Action: Click **Security Policies** (`/app/policies`), point to the 5 rules and Simulator, briefly show **Approval Queue** (`/app/approvals`), then open **Incidents** (`/app/incidents/:id`).*

> "How do we guarantee an agent cannot talk its way past security? With our **Deterministic Security Execution Gateway**.  
> Unlike prompt-based guardrails, our gateway runs purely deterministic server-side rules that **no LLM output can ever override**:
> - Suspended agents are blocked immediately (`POL-SUSP-003`).  
> - Autonomous external wire transfers are prohibited (`POL-FIN-002`).  
> - Tainted memory or prompt-injection contexts trigger an immediate **BLOCK** (`POL-INJ-004`).  
> - And clean procurement orders above five thousand dollars (`POL-PROC-001`) are routed to our **Human-in-the-Loop Approval Queue**, where reviewers authorize or reject transactions with mandatory audit comments.  
> **[CLICK: Incidents -> Incident Detail]**  
> When our Procurement Agent attempted that tainted forty-five-thousand-dollar order, the gateway blocked it cold, auto-generated critical incident `INC-`, suspended the Procurement Agent to contain lateral risk, and recorded every step in our exportable **Audit Ledger**."

#### [3:55 – 4:35] 6. Architecture, Competitive Differentiation & Commercial Opportunity  
*Action: Click **Organization & Secrets** (`/app/settings`) briefly, or return to **SOC Overview** (`/app/dashboard`).*

> "Under the hood, ActionShield is built for enterprise reality: a React and TypeScript SOC interface backed by persistent storage, a complete Python FastAPI and PostgreSQL backend architecture ready for containerized deployment, Vectorize Hindsight Cloud, and interchangeable LLM adapters for Google Gemini or Groq — with all provider secrets locked strictly on the server.  
> **[PAUSE — 0.6s]**  
> Compare that to competitors: traditional cloud SIEMs don't understand AI memory banks, and single-turn prompt firewalls don't trace multi-agent causality or enforce deterministic ERP thresholds.  
> Our target customers are mid-to-large enterprises deploying autonomous procurement, finance, legal, and customer operations agents — starting with regulated financial services, defense, healthcare, and enterprise IT teams who need SOC 2 accountability before scaling agent autonomy."

#### [4:35 – 5:00] 7. Roadmap & Strong Closing  
*Screen: **SOC Overview** showing live telemetry.*

> "On our roadmap next: native connectors for LangGraph, CrewAI, and AutoGen agent frameworks, automated Hindsight memory quarantine and selective bank rollback, and real-time webhook streaming into Splunk and Datadog.  
> **[PAUSE — 0.8s]**  
> Autonomous agents will run critical business workflows. The winners won't just be the fastest agents — they will be the ones enterprises can **trust, audit, and control**.  
> **ActionShield gives every AI agent workflow full memory-to-action visibility and zero-compromise deterministic defense.** Thank you — I'd love your questions."

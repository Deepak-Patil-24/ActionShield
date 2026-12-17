-- ActionShield Migration 003: AI Agent Security Intelligence & Provenance Engine
-- Enforces multi-agent governance, deterministic security execution gateway,
-- Hindsight persistent memory tracing, and attack lineage.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. AI Agents
CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  agent_type TEXT NOT NULL CHECK (agent_type IN ('email_intelligence', 'knowledge_management', 'procurement', 'finance_operations', 'custom')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended', 'error')),
  trust_level TEXT NOT NULL DEFAULT 'verified' CHECK (trust_level IN ('trusted', 'verified', 'unknown', 'untrusted', 'suspicious')),
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agents_org_status ON agents(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_agents_org_type ON agents(organization_id, agent_type);

-- 2. Ingested Documents & Sources
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  sha256_hash TEXT NOT NULL,
  uploader_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  trust_classification TEXT NOT NULL DEFAULT 'unknown' CHECK (trust_classification IN ('trusted', 'verified', 'unknown', 'untrusted', 'suspicious')),
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  extracted_text TEXT NOT NULL,
  malicious_findings JSONB NOT NULL DEFAULT '[]'::jsonb,
  retained_in_hindsight BOOLEAN NOT NULL DEFAULT FALSE,
  hindsight_doc_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_org_trust ON documents(organization_id, trust_classification);
CREATE INDEX IF NOT EXISTS idx_documents_org_sha ON documents(organization_id, sha256_hash);

-- 3. Security Policies (Deterministic Rules Engine)
CREATE TABLE IF NOT EXISTS security_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  policy_code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('procurement', 'finance', 'agent_governance', 'prompt_injection', 'source_validation')),
  rule_type TEXT NOT NULL CHECK (rule_type IN ('threshold', 'action_blacklist', 'agent_status', 'prompt_injection', 'untrusted_source')),
  condition_expression JSONB NOT NULL DEFAULT '{}'::jsonb,
  threshold_amount NUMERIC(15,2),
  enforcement_action TEXT NOT NULL CHECK (enforcement_action IN ('ALLOW', 'BLOCK', 'REQUIRE_APPROVAL')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, policy_code)
);

CREATE INDEX IF NOT EXISTS idx_security_policies_org_active ON security_policies(organization_id, is_active, priority);

-- 4. Proposed Actions
CREATE TABLE IF NOT EXISTS proposed_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  decision_id UUID,
  action_type TEXT NOT NULL,
  target_system TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  gateway_decision TEXT NOT NULL DEFAULT 'PENDING' CHECK (gateway_decision IN ('ALLOW', 'BLOCK', 'REQUIRE_APPROVAL', 'PENDING')),
  matched_policy_id UUID REFERENCES security_policies(id) ON DELETE SET NULL,
  policy_rule_name TEXT,
  gateway_reason TEXT,
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  approval_status TEXT NOT NULL DEFAULT 'none' CHECK (approval_status IN ('none', 'pending', 'approved', 'rejected')),
  approval_comment TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proposed_actions_org_status ON proposed_actions(organization_id, gateway_decision, approval_status);

-- 5. Provenance Events (Ledger for Attack Lineage)
CREATE TABLE IF NOT EXISTS provenance_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  parent_event_id UUID REFERENCES provenance_events(id) ON DELETE SET NULL,
  source_id TEXT,
  document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  memory_operation_id UUID,
  proposed_action_id UUID REFERENCES proposed_actions(id) ON DELETE SET NULL,
  incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  trust_level TEXT NOT NULL DEFAULT 'verified',
  risk_score INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provenance_org_created ON provenance_events(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_provenance_parent ON provenance_events(parent_event_id);

-- Reliant AI Initial PostgreSQL Schema
-- Normalized multi-tenant incident intelligence and response platform

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Organizations
CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  hindsight_bank_id TEXT NOT NULL UNIQUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 3. Organization Members (RBAC)
CREATE TABLE IF NOT EXISTS organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'engineer', 'viewer')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id)
);

-- 4. Organization Invitations
CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'engineer', 'viewer')),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Sessions
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  active_organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  user_agent TEXT,
  ip_address TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Auth Tokens (Email Verification & Password Reset)
CREATE TABLE IF NOT EXISTS auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verification', 'password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Monitored Targets
CREATE TABLE IF NOT EXISTS monitored_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT 'https' CHECK (target_type IN ('http', 'https', 'service')),
  url TEXT NOT NULL,
  hostname TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('production', 'staging', 'development')),
  description TEXT NOT NULL DEFAULT '',
  frequency_seconds INTEGER NOT NULL DEFAULT 60 CHECK (frequency_seconds BETWEEN 15 AND 86400),
  timeout_ms INTEGER NOT NULL DEFAULT 10000 CHECK (timeout_ms BETWEEN 500 AND 60000),
  expected_status_code INTEGER NOT NULL DEFAULT 200 CHECK (expected_status_code BETWEEN 100 AND 599),
  expected_body_substring TEXT,
  consecutive_failure_threshold INTEGER NOT NULL DEFAULT 3 CHECK (consecutive_failure_threshold BETWEEN 1 AND 20),
  recovery_success_threshold INTEGER NOT NULL DEFAULT 2 CHECK (recovery_success_threshold BETWEEN 1 AND 20),
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ownership_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ownership_verified_at TIMESTAMPTZ,
  health_state TEXT NOT NULL DEFAULT 'unknown' CHECK (health_state IN ('healthy', 'degraded', 'down', 'recovering', 'unknown')),
  last_checked_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_response_time_ms INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  consecutive_successes INTEGER NOT NULL DEFAULT 0,
  tls_valid BOOLEAN,
  tls_expires_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- 8. Ownership Verifications
CREATE TABLE IF NOT EXISTS ownership_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES monitored_targets(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('dns_txt', 'html_file', 'html_meta')),
  domain TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  verification_location TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'failed', 'expired')),
  failure_reason TEXT,
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  checked_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Monitoring Schedules (Persistent Scheduling & Locking)
CREATE TABLE IF NOT EXISTS monitoring_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id UUID NOT NULL UNIQUE REFERENCES monitored_targets(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_run_at TIMESTAMPTZ,
  last_status TEXT,
  locked_by TEXT,
  locked_until TIMESTAMPTZ,
  retry_count INTEGER NOT NULL DEFAULT 0,
  backoff_until TIMESTAMPTZ,
  paused BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Monitoring Checks
CREATE TABLE IF NOT EXISTS monitoring_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id UUID NOT NULL REFERENCES monitored_targets(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL CHECK (status IN ('success', 'degraded', 'failure')),
  http_status_code INTEGER,
  response_time_ms INTEGER,
  check_duration_ms INTEGER NOT NULL,
  error_category TEXT,
  error_details TEXT,
  tls_valid BOOLEAN,
  tls_expires_at TIMESTAMPTZ,
  resolved_ip TEXT
);

-- 11. Incidents
CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  target_id UUID REFERENCES monitored_targets(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'informational')),
  source TEXT NOT NULL CHECK (source IN ('monitoring', 'manual', 'webhook', 'api', 'log_event')),
  status TEXT NOT NULL DEFAULT 'detected' CHECK (
    status IN (
      'detected',
      'acknowledged',
      'investigating',
      'action_required',
      'mitigating',
      'monitoring_recovery',
      'resolved',
      'closed',
      'reopened'
    )
  ),
  first_detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  reopened_at TIMESTAMPTZ,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  root_cause_hypothesis TEXT,
  resolution_summary TEXT,
  verification_result JSONB,
  dedup_fingerprint TEXT,
  related_incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Incident Events (Audit & Timeline)
CREATE TABLE IF NOT EXISTS incident_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_type TEXT NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user', 'system', 'worker', 'ai', 'webhook')),
  from_status TEXT,
  to_status TEXT,
  summary TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Incident Comments
CREATE TABLE IF NOT EXISTS incident_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Incident Evidence
CREATE TABLE IF NOT EXISTS incident_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('monitoring_check', 'log_excerpt', 'webhook_payload', 'tls_inspection', 'diagnostic_output', 'user_note', 'metric_snapshot')),
  title TEXT NOT NULL,
  content_sanitized TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  source TEXT NOT NULL,
  added_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Gemini Investigations
CREATE TABLE IF NOT EXISTS investigations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  provider TEXT NOT NULL DEFAULT 'google-gemini',
  model_name TEXT NOT NULL,
  prompt_hash TEXT NOT NULL,
  hindsight_recall_used BOOLEAN NOT NULL DEFAULT FALSE,
  hindsight_skipped_reason TEXT,
  summary TEXT,
  probable_root_cause TEXT,
  alternative_hypotheses JSONB NOT NULL DEFAULT '[]'::jsonb,
  supporting_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence_level TEXT,
  confidence_explanation TEXT,
  severity_assessment TEXT,
  impact_assessment TEXT,
  diagnostic_checks JSONB NOT NULL DEFAULT '[]'::jsonb,
  mitigation_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  risks_and_side_effects JSONB NOT NULL DEFAULT '[]'::jsonb,
  rollback_guidance TEXT,
  verification_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  human_approval_required BOOLEAN NOT NULL DEFAULT TRUE,
  memory_comparison JSONB,
  raw_structured_output JSONB,
  error_message TEXT,
  latency_ms INTEGER,
  triggered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (incident_id, version)
);

-- 16. Investigation Evidence Links
CREATE TABLE IF NOT EXISTS investigation_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  investigation_id UUID NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  evidence_id UUID REFERENCES incident_evidence(id) ON DELETE SET NULL,
  evidence_kind TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  is_verified_fact BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Recommended Remediation Actions
CREATE TABLE IF NOT EXISTS recommended_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  investigation_id UUID REFERENCES investigations(id) ON DELETE SET NULL,
  catalog_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  action_mode TEXT NOT NULL CHECK (action_mode IN ('recommendation_only', 'diagnostic', 'simulation', 'external_adapter')),
  preconditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_permissions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  approval_required BOOLEAN NOT NULL DEFAULT TRUE,
  execution_adapter TEXT NOT NULL,
  timeout_ms INTEGER NOT NULL DEFAULT 15000,
  rollback_guidance TEXT NOT NULL,
  verification_procedure TEXT NOT NULL,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'rejected', 'executed', 'simulated', 'verified', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. Remediation Approvals
CREATE TABLE IF NOT EXISTS remediation_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  recommended_action_id UUID NOT NULL REFERENCES recommended_actions(id) ON DELETE CASCADE,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  decided_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment TEXT NOT NULL DEFAULT '',
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. Remediation Executions
CREATE TABLE IF NOT EXISTS remediation_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  recommended_action_id UUID NOT NULL REFERENCES recommended_actions(id) ON DELETE CASCADE,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  execution_mode TEXT NOT NULL CHECK (execution_mode IN ('diagnostic', 'simulated', 'external')),
  is_simulated BOOLEAN NOT NULL,
  adapter_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'succeeded', 'failed', 'timed_out')),
  executed_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  request_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

-- 20. Recovery Verifications
CREATE TABLE IF NOT EXISTS recovery_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  remediation_execution_id UUID REFERENCES remediation_executions(id) ON DELETE SET NULL,
  target_id UUID REFERENCES monitored_targets(id) ON DELETE SET NULL,
  check_id UUID REFERENCES monitoring_checks(id) ON DELETE SET NULL,
  verification_method TEXT NOT NULL,
  verified BOOLEAN NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 21. Hindsight Operations Log
CREATE TABLE IF NOT EXISTS hindsight_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  investigation_id UUID REFERENCES investigations(id) ON DELETE SET NULL,
  bank_id TEXT NOT NULL,
  operation_type TEXT NOT NULL CHECK (operation_type IN ('create_bank', 'retain', 'recall', 'reflect', 'health')),
  status TEXT NOT NULL CHECK (status IN ('succeeded', 'failed')),
  idempotency_key TEXT,
  request_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  response_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  hindsight_operation_id TEXT,
  error_message TEXT,
  duration_ms INTEGER,
  triggered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 22. Hindsight Memory References
CREATE TABLE IF NOT EXISTS hindsight_memory_references (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  investigation_id UUID REFERENCES investigations(id) ON DELETE SET NULL,
  operation_id UUID NOT NULL REFERENCES hindsight_operations(id) ON DELETE CASCADE,
  bank_id TEXT NOT NULL,
  memory_id TEXT NOT NULL,
  memory_type TEXT,
  content_excerpt TEXT NOT NULL,
  relevance_score DOUBLE PRECISION,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  relation_type TEXT NOT NULL CHECK (relation_type IN ('recalled', 'reflected', 'retained')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 23. External Integrations (Encrypted Credentials)
CREATE TABLE IF NOT EXISTS integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('github', 'slack', 'webhook_outbound', 'smtp', 'pagerduty')),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_configured' CHECK (status IN ('not_configured', 'configured', 'connected', 'error')),
  config_public JSONB NOT NULL DEFAULT '{}'::jsonb,
  credentials_encrypted TEXT,
  last_tested_at TIMESTAMPTZ,
  last_error TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, provider, name)
);

-- 24. Webhook Ingestion Endpoints
CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL DEFAULT 'generic_hmac',
  secret_encrypted TEXT NOT NULL,
  secret_prefix TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  target_id UUID REFERENCES monitored_targets(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 25. Webhook Deliveries (Replay Protection & Idempotency)
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  webhook_endpoint_id UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  replay_rejected BOOLEAN NOT NULL DEFAULT FALSE,
  status_code INTEGER NOT NULL,
  payload_sanitized JSONB NOT NULL DEFAULT '{}'::jsonb,
  incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (webhook_endpoint_id, idempotency_key)
);

-- 26. Notification Preferences
CREATE TABLE IF NOT EXISTS notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'webhook')),
  event_type TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  target_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, user_id, channel, event_type)
);

-- 27. Notifications & Delivery Logs
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'webhook')),
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('pending', 'delivered', 'failed', 'unconfigured')),
  provider_response JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 28. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  correlation_id TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 29. Persistent Background Job Queue
CREATE TABLE IF NOT EXISTS background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'dead_letter')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_by TEXT,
  locked_until TIMESTAMPTZ,
  idempotency_key TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

-- Indexes for performance & organization isolation
CREATE INDEX IF NOT EXISTS idx_org_members_user ON organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_invitations_org_email ON invitations(organization_id, email);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_targets_org ON monitored_targets(organization_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_schedules_due ON monitoring_schedules(next_run_at, paused) WHERE paused = FALSE;
CREATE INDEX IF NOT EXISTS idx_checks_target_time ON monitoring_checks(target_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_checks_org_time ON monitoring_checks(organization_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_org_status ON incidents(organization_id, status, first_detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_dedup ON incidents(organization_id, dedup_fingerprint) WHERE status NOT IN ('resolved', 'closed');
CREATE INDEX IF NOT EXISTS idx_incident_events_incident ON incident_events(incident_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_incident_evidence_incident ON incident_evidence(incident_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_investigations_incident ON investigations(incident_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_hindsight_ops_org ON hindsight_operations(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hindsight_refs_incident ON hindsight_memory_references(incident_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(organization_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON audit_logs(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_poll ON background_jobs(status, run_after) WHERE status = 'queued';
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_idempotency ON background_jobs(job_type, idempotency_key) WHERE idempotency_key IS NOT NULL AND status IN ('queued', 'running');

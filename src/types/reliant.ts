export type OrgRole = 'owner' | 'admin' | 'engineer' | 'viewer';

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  hindsightBankId: string;
  isDemo?: boolean;
  role: OrgRole;
  createdAt?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  emailVerifiedAt?: string | null;
  createdAt: string;
  activeOrganizationId: string | null;
  organizations: OrganizationSummary[];
}

export interface IntegrationReadiness {
  database: { configured: boolean; provider: string };
  redis: { configured: boolean; fallback: string };
  gemini: { configured: boolean; model: string };
  hindsight: { configured: boolean; baseUrl: string };
  email: { configured: boolean };
  githubOAuth?: { configured: boolean };
  encryption: { configured: boolean };
  sessionSecret: { explicitlyConfigured: boolean };
}

export interface ReadinessResponse {
  ready: boolean;
  timestamp: string;
  checks: {
    database: { configured: boolean; connected: boolean; latencyMs?: number; error?: string };
    redis: { configured: boolean; connected: boolean; mode: string; error?: string };
    gemini: { configured: boolean; model: string };
    hindsight: { configured: boolean; connected: boolean; baseUrl: string; apiVersion?: string; error?: string };
    email: { configured: boolean; connected: boolean; error?: string };
    worker: {
      workerId: string;
      running: boolean;
      activeChecks: number;
      processedChecks: number;
      lastCycleAt: string | null;
      lastError: string | null;
    };
    queue: Record<string, number> | null;
  };
}

export interface MonitoredTarget {
  id: string;
  organization_id: string;
  name: string;
  target_type: 'http' | 'https' | 'service';
  url: string;
  hostname: string;
  environment: 'production' | 'staging' | 'development';
  description: string;
  frequency_seconds: number;
  timeout_ms: number;
  expected_status_code: number;
  expected_body_substring: string | null;
  consecutive_failure_threshold: number;
  recovery_success_threshold: number;
  tags: string[];
  enabled: boolean;
  ownership_verified: boolean;
  ownership_verified_at: string | null;
  health_state: 'healthy' | 'degraded' | 'down' | 'recovering' | 'unknown';
  last_checked_at: string | null;
  last_success_at: string | null;
  last_response_time_ms: number | null;
  consecutive_failures: number;
  consecutive_successes: number;
  tls_valid: boolean | null;
  tls_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonitoringCheck {
  id: string;
  target_id: string;
  target_name?: string;
  target_url?: string;
  checked_at: string;
  status: 'success' | 'degraded' | 'failure';
  http_status_code: number | null;
  response_time_ms: number | null;
  check_duration_ms: number;
  error_category: string | null;
  error_details: string | null;
  tls_valid: boolean | null;
  tls_expires_at: string | null;
  resolved_ip: string | null;
}

export interface OwnershipVerification {
  id: string;
  method: 'dns_txt' | 'html_file' | 'html_meta';
  domain: string;
  verification_location: string;
  status: 'pending' | 'verified' | 'failed' | 'expired';
  failure_reason: string | null;
  expires_at: string;
  checked_at: string | null;
  verified_at: string | null;
  created_at: string;
}

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low' | 'informational';
export type IncidentStatus =
  | 'detected'
  | 'acknowledged'
  | 'investigating'
  | 'action_required'
  | 'mitigating'
  | 'monitoring_recovery'
  | 'resolved'
  | 'closed'
  | 'reopened';

export interface Incident {
  id: string;
  organization_id: string;
  target_id: string | null;
  target_name?: string | null;
  target_url?: string | null;
  target_environment?: string | null;
  target_health_state?: string | null;
  target_ownership_verified?: boolean | null;
  title: string;
  description: string;
  severity: IncidentSeverity;
  source: 'monitoring' | 'manual' | 'webhook' | 'api' | 'log_event';
  status: IncidentStatus;
  first_detected_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  reopened_at: string | null;
  last_updated_at: string;
  assigned_to: string | null;
  assigned_to_name?: string | null;
  assigned_to_email?: string | null;
  root_cause_hypothesis: string | null;
  resolution_summary: string | null;
  verification_result: {
    verified: boolean;
    method: string;
    verifiedAt: string;
    details?: Record<string, unknown>;
  } | null;
  related_incident_id: string | null;
}

export interface IncidentInvestigation {
  id: string;
  incident_id: string;
  version: number;
  status: 'running' | 'completed' | 'failed';
  provider: string;
  model_name: string;
  hindsight_recall_used: boolean;
  hindsight_skipped_reason: string | null;
  summary: string | null;
  probable_root_cause: string | null;
  alternative_hypotheses: Array<{ hypothesis: string; likelihood: string; reasoning: string }>;
  supporting_evidence: Array<{ fact: string; source: string; category: 'observed_fact' | 'inference' | 'hypothesis' }>;
  missing_evidence: string[];
  confidence_level: 'high' | 'medium' | 'low' | null;
  confidence_explanation: string | null;
  severity_assessment: string | null;
  impact_assessment: string | null;
  diagnostic_checks: Array<{ catalogKey: string; title: string; reason: string }>;
  mitigation_steps: Array<{
    catalogKey: string;
    title: string;
    description: string;
    riskLevel: string;
    requiresHumanApproval: boolean;
    expectedOutcome: string;
  }>;
  risks_and_side_effects: string[];
  rollback_guidance: string | null;
  verification_steps: string[];
  human_approval_required: boolean;
  memory_comparison: {
    memoriesEvaluated: number;
    similarIncidentsSummary: string;
    whatWorkedPreviously: string[];
    whatFailedPreviously: string[];
    isComparable: boolean;
    comparabilityRationale: string;
    whatToInvestigateDifferently: string;
  } | null;
  error_message: string | null;
  latency_ms: number | null;
  created_at: string;
}

export interface RecommendedAction {
  id: string;
  incident_id: string;
  investigation_id: string | null;
  catalog_key: string;
  name: string;
  description: string;
  risk_level: 'low' | 'medium' | 'high' | 'critical';
  action_mode: 'recommendation_only' | 'diagnostic' | 'simulation' | 'external_adapter';
  preconditions: string[];
  required_permissions: OrgRole[];
  approval_required: boolean;
  execution_adapter: string;
  rollback_guidance: string;
  verification_procedure: string;
  status: 'proposed' | 'approved' | 'rejected' | 'executed' | 'simulated' | 'verified' | 'failed';
  created_at: string;
}

export interface RemediationExecution {
  id: string;
  recommended_action_id: string;
  action_name?: string;
  catalog_key?: string;
  execution_mode: 'diagnostic' | 'simulated' | 'external';
  is_simulated: boolean;
  adapter_name: string;
  status: 'running' | 'succeeded' | 'failed' | 'timed_out';
  executed_by_name?: string;
  result_payload: Record<string, unknown>;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface RecoveryVerification {
  id: string;
  verification_method: string;
  verified: boolean;
  details: Record<string, unknown>;
  verified_by_name?: string;
  verified_at: string;
}

export interface HindsightOperation {
  id: string;
  incident_id: string | null;
  incident_title?: string | null;
  bank_id: string;
  operation_type: 'create_bank' | 'retain' | 'recall' | 'reflect' | 'health';
  status: 'succeeded' | 'failed';
  request_summary: Record<string, unknown>;
  response_summary: Record<string, unknown>;
  hindsight_operation_id: string | null;
  error_message: string | null;
  duration_ms: number | null;
  created_at: string;
}

export interface HindsightMemoryRef {
  id: string;
  incident_id: string;
  investigation_id: string | null;
  operation_id: string;
  bank_id: string;
  memory_id: string;
  memory_type: string | null;
  content_excerpt: string;
  relevance_score: number | null;
  metadata: Record<string, unknown>;
  relation_type: 'recalled' | 'reflected' | 'retained';
  created_at: string;
}

export interface DashboardSummary {
  windowDays: number;
  targets: {
    total: number;
    healthy: number;
    degraded: number;
    down: number;
    recovering: number;
    unknown: number;
  };
  incidents: {
    total: number;
    active: number;
    criticalActive: number;
    resolvedInWindow: number;
    trend: Array<{ day: string; total: number; criticalOrHigh: number }>;
  };
  recentChecks: MonitoringCheck[];
  recentIncidents: Incident[];
  recentInvestigations: Array<{
    id: string;
    incident_id: string;
    incident_title: string;
    version: number;
    status: string;
    model_name: string;
    confidence_level: string | null;
    hindsight_recall_used: boolean;
    probable_root_cause: string | null;
    latency_ms: number | null;
    created_at: string;
  }>;
  recentHindsightActivity: HindsightOperation[];
  readiness: IntegrationReadiness;
}

export interface AnalyticsOverview {
  windowDays: number;
  incidents: {
    total: number;
    open: number;
    resolved: number;
    bySeverity: Array<{ severity: string; count: number }>;
    byStatus: Array<{ status: string; count: number }>;
    trend: Array<{ day: string; count: number }>;
  };
  timings: {
    meanTimeToAcknowledgeSeconds: number | null;
    meanTimeToResolveSeconds: number | null;
    note: string;
  };
  monitoring: {
    totalChecks: number;
    successfulChecks: number;
    availabilityPercent: number | null;
    averageResponseTimeMs: number | null;
    responseTimeTrend: Array<{ day: string; averageResponseTimeMs: number | null; checks: number }>;
  };
  repeatedRootCauses: Array<{ rootCause: string; occurrences: number }>;
  remediation: {
    realExecutions: number;
    verifiedSuccesses: number;
    verifiedSuccessRatePercent: number | null;
    simulatedExecutions: number;
  };
  hindsight: {
    recallOperations: number;
    reflectOperations: number;
    retainOperations: number;
    memoryAssistedInvestigations: number;
    memoriesReused: number;
  };
  formulas?: Record<string, string>;
}

export interface AppNotification {
  id: string;
  incident_id: string | null;
  channel: 'in_app' | 'email' | 'webhook';
  event_type: string;
  title: string;
  body: string;
  delivery_status: 'pending' | 'delivered' | 'failed' | 'unconfigured';
  retry_count: number;
  error_message: string | null;
  read_at: string | null;
  created_at: string;
}

export interface IntegrationItem {
  id: string;
  provider: 'github' | 'slack' | 'webhook_outbound' | 'smtp' | 'pagerduty';
  name: string;
  status: 'not_configured' | 'configured' | 'connected' | 'error';
  config_public: Record<string, unknown>;
  last_tested_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface WebhookEndpoint {
  id: string;
  name: string;
  provider_type: string;
  secret_prefix: string;
  enabled: boolean;
  target_id: string | null;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

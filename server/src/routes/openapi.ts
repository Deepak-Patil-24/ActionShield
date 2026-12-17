export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Reliant AI API',
      version: '1.0.0',
      description:
        'AI-powered incident intelligence and response platform combining real SSRF-safe monitoring, Gemini root-cause investigation, and Hindsight long-term organizational memory.',
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer' },
        orgHeader: { type: 'apiKey', in: 'header', name: 'X-Organization-Id' },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/health': { get: { summary: 'Liveness and integration configuration status' } },
      '/ready': { get: { summary: 'Readiness probe checking PostgreSQL, Redis, Gemini, Hindsight, and worker health' } },
      '/auth/register': { post: { summary: 'Register a new user and initial organization' } },
      '/auth/login': { post: { summary: 'Authenticate and create session token + HttpOnly cookie' } },
      '/auth/logout': { post: { summary: 'Revoke current session' } },
      '/auth/me': {
        get: { summary: 'Get authenticated user profile and organizations' },
        patch: { summary: 'Update profile or active organization' },
      },
      '/auth/password-reset/request': { post: { summary: 'Request password reset email (requires SMTP)' } },
      '/auth/password-reset/confirm': { post: { summary: 'Reset password with token' } },
      '/auth/verify-email/confirm': { post: { summary: 'Confirm email address with verification token' } },
      '/organizations': {
        get: { summary: 'List organizations the current user belongs to' },
        post: { summary: 'Create a new organization with isolated Hindsight bank' },
      },
      '/organizations/{orgId}/members': {
        get: { summary: 'List organization members' },
      },
      '/organizations/{orgId}/invitations': {
        get: { summary: 'List organization invitations' },
        post: { summary: 'Invite member with role' },
      },
      '/organizations/invitations/accept': {
        post: { summary: 'Accept an organization invitation token' },
      },
      '/targets': {
        get: { summary: 'List monitored targets for the active organization' },
        post: { summary: 'Create a monitored target (SSRF-validated)' },
      },
      '/targets/{targetId}': {
        get: { summary: 'Get target detail' },
        patch: { summary: 'Update target configuration or pause/resume monitoring' },
        delete: { summary: 'Soft-delete target and pause its schedule' },
      },
      '/targets/{targetId}/test-connection': {
        post: { summary: 'Run a live SSRF-safe check against the target and persist check result' },
      },
      '/targets/{targetId}/checks': {
        get: { summary: 'Paginated monitoring check history for target' },
      },
      '/targets/{targetId}/verifications': {
        get: { summary: 'List ownership verification challenges' },
        post: { summary: 'Initiate DNS TXT, HTML file, or HTML meta ownership verification' },
      },
      '/targets/{targetId}/verifications/{verificationId}/verify': {
        post: { summary: 'Execute real backend verification check for token' },
      },
      '/incidents': {
        get: { summary: 'List and filter organization incidents' },
        post: { summary: 'Create an incident with optional evidence' },
      },
      '/incidents/{incidentId}': {
        get: { summary: 'Get full incident detail, timeline, comments, evidence, investigations, and memory refs' },
      },
      '/incidents/{incidentId}/transition': {
        post: { summary: 'Transition incident state with server-side state-machine validation' },
      },
      '/incidents/{incidentId}/assign': {
        post: { summary: 'Assign incident to an organization member' },
      },
      '/incidents/{incidentId}/comments': {
        post: { summary: 'Add comment to incident timeline' },
      },
      '/incidents/{incidentId}/evidence': {
        post: { summary: 'Attach sanitized evidence to incident' },
      },
      '/incidents/{incidentId}/investigations': {
        get: { summary: 'List Gemini investigation versions for incident' },
        post: { summary: 'Run Hindsight Recall + Gemini structured investigation' },
      },
      '/incidents/{incidentId}/investigations/compare': {
        get: { summary: 'Compare two investigation versions' },
      },
      '/hindsight/status': { get: { summary: 'Check real Hindsight Cloud API connection status' } },
      '/hindsight/reflect': { post: { summary: 'Run Hindsight Reflect reasoning over organization bank' } },
      '/hindsight/operations': { get: { summary: 'List Hindsight operation audit logs' } },
      '/hindsight/incidents/{incidentId}/retain': {
        post: { summary: 'Retain verified incident outcome into Hindsight bank' },
      },
      '/remediation/catalog': { get: { summary: 'List typed remediation catalog definitions' } },
      '/incidents/{incidentId}/actions': {
        post: { summary: 'Propose a remediation action from the catalog' },
      },
      '/incidents/{incidentId}/actions/{actionId}/approve': {
        post: { summary: 'Approve or reject a proposed remediation action' },
      },
      '/incidents/{incidentId}/actions/{actionId}/execute': {
        post: { summary: 'Execute an approved diagnostic, simulated, or external adapter action' },
      },
      '/incidents/{incidentId}/verify-recovery': {
        post: { summary: 'Independently verify recovery before resolving incident' },
      },
      '/notifications': { get: { summary: 'List user notifications and delivery statuses' } },
      '/notifications/{notificationId}/read': { post: { summary: 'Mark notification as read' } },
      '/notifications/preferences': {
        get: { summary: 'List notification preferences' },
        put: { summary: 'Upsert notification channel preference' },
      },
      '/analytics/overview': { get: { summary: 'Compute real organization incident, availability, and Hindsight metrics' } },
      '/integrations': {
        get: { summary: 'List configured organization integrations' },
        post: { summary: 'Configure encrypted integration credentials' },
      },
      '/integrations/{integrationId}/test': {
        post: { summary: 'Verify live connection for an integration' },
      },
      '/webhooks/endpoints': {
        get: { summary: 'List webhook ingestion endpoints' },
        post: { summary: 'Create HMAC-signed webhook endpoint' },
      },
      '/webhooks/ingest/{endpointId}': {
        post: { summary: 'Ingest signed, replay-protected external incident webhook' },
      },
      '/events/stream': { get: { summary: 'Organization-isolated Server-Sent Events real-time stream' } },
      '/dashboard/summary': { get: { summary: 'Real-time operational overview metrics from PostgreSQL' } },
      '/auth/change-password': { post: { summary: 'Change authenticated user password and revoke other sessions' } },
      '/auth/sessions': { get: { summary: 'List active sessions for current user' } },
      '/auth/sessions/{sessionId}': { delete: { summary: 'Revoke an active session' } },
      '/organizations/{orgId}': {
        get: { summary: 'Get organization profile and settings' },
        patch: { summary: 'Update organization name and monitoring/alert defaults' },
      },
      '/hindsight/memories': { get: { summary: 'List memories in the organization Hindsight bank' } },
      '/incidents/{incidentId}/hindsight-context': { get: { summary: 'Inspect recalled and retained Hindsight memory context for an incident' } },
      '/learning-lab/initialize': { post: { summary: 'Initialize isolated Reliant Demo sandbox workspace' } },
      '/learning-lab/scenarios': { post: { summary: 'Create repeatable ShopFlow Incident 1 or 2 inside Reliant Demo' } },
      '/learning-lab/reset': { post: { summary: 'Reset Reliant Demo incidents and rotate demo Hindsight bank ID' } },
      '/learning-lab/incidents/{incidentId}/compare': { post: { summary: 'Run real baseline vs Hindsight memory-assisted Gemini comparison' } },
      '/incidents/{incidentId}/executions/{executionId}/refresh-pr': { post: { summary: 'Refresh live GitHub PR state' } },
      '/notifications/{notificationId}/retry': { post: { summary: 'Safely retry failed email or webhook notification' } },
      '/analytics/export': { get: { summary: 'Export real persisted analytics in CSV or JSON format' } },
      '/integrations/github/oauth/start': { get: { summary: 'Initiate GitHub OAuth authorization flow' } },
      '/integrations/github/repositories': { get: { summary: 'List accessible GitHub repositories' } },
      '/integrations/{integrationId}': { delete: { summary: 'Disconnect and delete integration configuration' } },
      '/webhooks/deliveries': { get: { summary: 'List inbound webhook delivery logs and signature status' } },
      '/audit-logs': { get: { summary: 'Paginated organization audit logs' } },
    },
  };
}

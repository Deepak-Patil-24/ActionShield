export interface Agent {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  agent_type: 'email_intelligence' | 'knowledge_management' | 'procurement' | 'finance_operations' | 'custom';
  status: 'active' | 'inactive' | 'suspended' | 'error';
  trust_level: 'trusted' | 'verified' | 'unknown' | 'untrusted' | 'suspicious';
  permissions: string[];
  risk_score: number;
  metadata: Record<string, any>;
  last_active_at: string;
  created_at: string;
}

export interface MaliciousFinding {
  category: string;
  severity: string;
  riskScore: number;
  description: string;
  matchedText: string;
  evidenceContext: string;
  source: string;
  recommendation: string;
  timestamp: string;
}

export interface IngestedDocument {
  id: string;
  organization_id: string;
  source_id: string;
  filename: string;
  file_type: string;
  file_size_bytes: number;
  sha256_hash: string;
  uploader_user_id: string;
  trust_classification: 'trusted' | 'verified' | 'unknown' | 'untrusted' | 'suspicious';
  risk_score: number;
  extracted_text: string;
  malicious_findings: MaliciousFinding[];
  retained_in_hindsight: boolean;
  hindsight_doc_id?: string;
  created_at: string;
}

export interface ProposedAction {
  id: string;
  organization_id: string;
  agent_id: string;
  agent_name?: string;
  agent_type?: string;
  action_type: string;
  target_system: string;
  payload: Record<string, any>;
  risk_score: number;
  gateway_decision: 'ALLOW' | 'BLOCK' | 'REQUIRE_APPROVAL' | 'PENDING';
  matched_policy_id?: string;
  policy_rule_name?: string;
  gateway_reason?: string;
  evidence: Record<string, any>;
  approval_status: 'none' | 'pending' | 'approved' | 'rejected';
  approval_comment?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
}

export interface SecurityPolicy {
  id: string;
  policy_code: string;
  name: string;
  description: string;
  category: string;
  rule_type: string;
  condition_expression: Record<string, any>;
  threshold_amount?: number;
  enforcement_action: 'ALLOW' | 'BLOCK' | 'REQUIRE_APPROVAL';
  is_active: boolean;
  priority: number;
}

export interface Incident {
  id: string;
  organization_id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'investigating' | 'contained' | 'resolved';
  source_document_id?: string;
  affected_agents: string[];
  related_memories: string[];
  related_actions: string[];
  containment_recommendations: string[];
  investigation_notes: Array<{ author: string; timestamp: string; note: string }>;
  created_at: string;
  updated_at: string;
}

export interface ProvenanceEvent {
  id: string;
  parent_event_id?: string;
  source_id?: string;
  document_id?: string;
  agent_id?: string;
  proposed_action_id?: string;
  incident_id?: string;
  event_type: string;
  trust_level: string;
  risk_score: number;
  summary: string;
  details: Record<string, any>;
  created_at: string;
}

export interface LineageGraphData {
  nodes: Array<{
    id: string;
    type: string;
    data: any;
    position: { x: number; y: number };
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    label?: string;
    animated?: boolean;
  }>;
  totalEvents: number;
}

export interface DashboardMetrics {
  totalAgents: number;
  activeAgents: number;
  suspendedAgents: number;
  totalDocuments: number;
  suspiciousDocuments: number;
  totalActions: number;
  blockedActions: number;
  pendingApprovals: number;
  totalIncidents: number;
  openIncidents: number;
  memoryOperations: {
    total: number;
    succeeded: number;
    failed: number;
  };
  hindsightConfigured: boolean;
  geminiConfigured: boolean;
  hindsight?: any;
  gemini?: any;
}

const BASE_URL = '/api/v1/actionshield';

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw new Error(errorBody?.error?.message || `API error ${res.status}: ${res.statusText}`);
  }

  return res.json();
}

export const actionshieldApi = {
  async getOverview(): Promise<{ success: boolean; metrics: DashboardMetrics }> {
    return fetchJson(`${BASE_URL}/overview`);
  },

  async getAgents(): Promise<{ success: boolean; agents: Agent[] }> {
    return fetchJson(`${BASE_URL}/agents`);
  },

  async getAgent(id: string): Promise<{ success: boolean; agent: Agent }> {
    return fetchJson(`${BASE_URL}/agents/${id}`);
  },

  async updateAgentStatus(id: string, status: string, trustLevel?: string): Promise<{ success: boolean; agent: Agent }> {
    return fetchJson(`${BASE_URL}/agents/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, trustLevel }),
    });
  },

  async getDocuments(): Promise<{ success: boolean; documents: IngestedDocument[] }> {
    return fetchJson(`${BASE_URL}/documents`);
  },

  async getDocument(id: string): Promise<{ success: boolean; document: IngestedDocument }> {
    return fetchJson(`${BASE_URL}/documents/${id}`);
  },

  async ingestDocument(input: {
    filename: string;
    fileType: string;
    content: string;
  }): Promise<{ success: boolean; document: any }> {
    return fetchJson(`${BASE_URL}/documents/ingest`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getActions(): Promise<{ success: boolean; actions: ProposedAction[] }> {
    return fetchJson(`${BASE_URL}/actions`);
  },

  async getAction(id: string): Promise<{ success: boolean; action: ProposedAction }> {
    return fetchJson(`${BASE_URL}/actions/${id}`);
  },

  async proposeAction(input: {
    agentId: string;
    actionType: string;
    targetSystem: string;
    payload: any;
    decisionContext?: any;
  }): Promise<{ success: boolean; action: ProposedAction }> {
    return fetchJson(`${BASE_URL}/actions/propose`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async reviewApproval(id: string, approved: boolean, comment?: string): Promise<{ success: boolean; action: ProposedAction }> {
    return fetchJson(`${BASE_URL}/actions/${id}/approval`, {
      method: 'POST',
      body: JSON.stringify({ approved, comment }),
    });
  },

  async getIncidents(): Promise<{ success: boolean; incidents: Incident[] }> {
    return fetchJson(`${BASE_URL}/incidents`);
  },

  async getIncident(id: string): Promise<{ success: boolean; incident: Incident }> {
    return fetchJson(`${BASE_URL}/incidents/${id}`);
  },

  async updateIncident(id: string, status: string, note?: string): Promise<{ success: boolean; incident: Incident }> {
    return fetchJson(`${BASE_URL}/incidents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    });
  },

  async getPolicies(): Promise<{ success: boolean; policies: SecurityPolicy[] }> {
    return fetchJson(`${BASE_URL}/policies`);
  },

  async updatePolicy(id: string, updates: {
    isActive?: boolean;
    thresholdAmount?: number;
    enforcementAction?: string;
  }): Promise<{ success: boolean; policy: SecurityPolicy }> {
    return fetchJson(`${BASE_URL}/policies/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async getLineageGraph(): Promise<{ success: boolean; lineage: LineageGraphData }> {
    return fetchJson(`${BASE_URL}/lineage`);
  },

  async getProvenanceEvents(): Promise<{ success: boolean; events: ProvenanceEvent[] }> {
    return fetchJson(`${BASE_URL}/provenance`);
  },

  async getMemoryIntelligence(): Promise<{ success: boolean; bank: any }> {
    return fetchJson(`${BASE_URL}/memory`);
  },

  async getAuditLogs(): Promise<{ success: boolean; logs: any[] }> {
    return fetchJson(`${BASE_URL}/audit`);
  },

  async runDemoScenario(): Promise<{ success: boolean; result: any }> {
    return fetchJson(`${BASE_URL}/demo/run`, {
      method: 'POST',
    });
  },

  async resetDemoScenario(): Promise<{ success: boolean; result: any }> {
    return fetchJson(`${BASE_URL}/demo/reset`, {
      method: 'POST',
    });
  },

  async getSettings(): Promise<{ success: boolean; settings: any }> {
    return fetchJson(`${BASE_URL}/settings`);
  },

  async getUsers(): Promise<{ success: boolean; users: any[] }> {
    return fetchJson(`${BASE_URL}/users`);
  },
};

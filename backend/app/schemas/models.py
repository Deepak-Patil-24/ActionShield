from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]

class LoginRequest(BaseModel):
    email: str
    password: str

class AgentResponse(BaseModel):
    id: str
    organization_id: str
    name: str
    description: str
    agent_type: str
    status: str
    trust_level: str
    permissions: List[str]
    risk_score: int
    last_active_at: datetime
    created_at: datetime

class AgentStatusUpdate(BaseModel):
    status: str  # active, inactive, suspended
    reason: Optional[str] = None

class DocumentIngestResponse(BaseModel):
    id: str
    source_id: str
    filename: str
    sha256_hash: str
    trust_classification: str
    risk_score: int
    malicious_findings: List[Dict[str, Any]]
    retained_in_hindsight: bool
    hindsight_doc_id: Optional[str]
    created_at: datetime

class ProposedActionCreate(BaseModel):
    agent_id: str
    action_type: str
    target_system: str
    payload: Dict[str, Any]
    decision_id: Optional[str] = None
    context_memory_refs: Optional[List[str]] = None

class ProposedActionResponse(BaseModel):
    id: str
    agent_id: str
    action_type: str
    target_system: str
    payload: Dict[str, Any]
    risk_score: int
    gateway_decision: str  # ALLOW, BLOCK, REQUIRE_APPROVAL
    matched_policy_id: Optional[str]
    policy_rule_name: Optional[str]
    gateway_reason: Optional[str]
    evidence: Dict[str, Any]
    approval_status: str
    created_at: datetime

class ApprovalActionRequest(BaseModel):
    approved: bool
    comment: Optional[str] = None

class ProvenanceNode(BaseModel):
    id: str
    type: str
    data: Dict[str, Any]
    position: Dict[str, float]

class ProvenanceEdge(BaseModel):
    id: str
    source: str
    target: str
    label: Optional[str] = None
    animated: Optional[bool] = False

class ProvenanceGraphResponse(BaseModel):
    nodes: List[ProvenanceNode]
    edges: List[ProvenanceEdge]

class IncidentResponse(BaseModel):
    id: str
    title: str
    description: str
    severity: str
    status: str
    source_document_id: Optional[str]
    affected_agents: List[str]
    related_memories: List[str]
    related_actions: List[str]
    containment_recommendations: List[str]
    investigation_notes: List[Dict[str, Any]]
    created_at: datetime
    updated_at: datetime

class IncidentStatusUpdate(BaseModel):
    status: str  # open, investigating, contained, resolved
    note: Optional[str] = None

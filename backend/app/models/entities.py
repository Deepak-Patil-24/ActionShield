import uuid
from datetime import datetime
from sqlalchemy import (
    Column, String, Text, Boolean, Integer, Float, DateTime, ForeignKey, JSON
)
from sqlalchemy.orm import relationship
from app.database import Base

def gen_uuid():
    return str(uuid.uuid4())

class Organization(Base):
    __tablename__ = "organizations"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    name = Column(String(255), nullable=False)
    slug = Column(String(100), unique=True, nullable=False)
    hindsight_bank_id = Column(String(100), unique=True, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)
    settings = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    users = relationship("User", back_populates="organization")
    agents = relationship("Agent", back_populates="organization")
    documents = relationship("Document", back_populates="organization")
    policies = relationship("SecurityPolicy", back_populates="organization")
    actions = relationship("ProposedAction", back_populates="organization")
    events = relationship("ProvenanceEvent", back_populates="organization")
    incidents = relationship("Incident", back_populates="organization")


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    email = Column(String(255), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(50), default="analyst", nullable=False)  # admin, analyst
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    organization = relationship("Organization", back_populates="users")


class Agent(Base):
    __tablename__ = "agents"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    agent_type = Column(String(50), nullable=False)  # email_intelligence, knowledge_management, procurement, finance_operations
    status = Column(String(50), default="active", nullable=False)  # active, inactive, suspended, error
    trust_level = Column(String(50), default="verified", nullable=False)  # trusted, verified, unknown, untrusted, suspicious
    permissions = Column(JSON, default=list)
    risk_score = Column(Integer, default=0)
    agent_metadata = Column(JSON, default=dict)
    last_active_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    organization = relationship("Organization", back_populates="agents")
    actions = relationship("ProposedAction", back_populates="agent")


class Document(Base):
    __tablename__ = "documents"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    source_id = Column(String(100), nullable=False)
    filename = Column(String(255), nullable=False)
    file_type = Column(String(50), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    uploader_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    trust_classification = Column(String(50), default="unknown", nullable=False)  # trusted, verified, unknown, untrusted, suspicious
    risk_score = Column(Integer, default=0)
    extracted_text = Column(Text, nullable=False)
    malicious_findings = Column(JSON, default=list)
    retained_in_hindsight = Column(Boolean, default=False)
    hindsight_doc_id = Column(String(100), nullable=True)
    document_metadata = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    organization = relationship("Organization", back_populates="documents")


class SecurityPolicy(Base):
    __tablename__ = "security_policies"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    policy_code = Column(String(50), nullable=False)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(50), nullable=False)
    rule_type = Column(String(50), nullable=False)
    condition_expression = Column(JSON, default=dict)
    threshold_amount = Column(Float, nullable=True)
    enforcement_action = Column(String(50), nullable=False)  # ALLOW, BLOCK, REQUIRE_APPROVAL
    is_active = Column(Boolean, default=True, nullable=False)
    priority = Column(Integer, default=100)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    organization = relationship("Organization", back_populates="policies")


class ProposedAction(Base):
    __tablename__ = "proposed_actions"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    agent_id = Column(String(36), ForeignKey("agents.id", ondelete="CASCADE"), nullable=False)
    decision_id = Column(String(36), nullable=True)
    action_type = Column(String(100), nullable=False)
    target_system = Column(String(100), nullable=False)
    payload = Column(JSON, default=dict)
    risk_score = Column(Integer, default=0)
    gateway_decision = Column(String(50), default="PENDING", nullable=False)  # ALLOW, BLOCK, REQUIRE_APPROVAL, PENDING
    matched_policy_id = Column(String(36), ForeignKey("security_policies.id", ondelete="SET NULL"), nullable=True)
    policy_rule_name = Column(String(255), nullable=True)
    gateway_reason = Column(Text, nullable=True)
    evidence = Column(JSON, default=dict)
    approval_status = Column(String(50), default="none", nullable=False)  # none, pending, approved, rejected
    approval_comment = Column(Text, nullable=True)
    reviewed_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    organization = relationship("Organization", back_populates="actions")
    agent = relationship("Agent", back_populates="actions")


class ProvenanceEvent(Base):
    __tablename__ = "provenance_events"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    parent_event_id = Column(String(36), ForeignKey("provenance_events.id", ondelete="SET NULL"), nullable=True)
    source_id = Column(String(100), nullable=True)
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)
    agent_id = Column(String(36), ForeignKey("agents.id", ondelete="SET NULL"), nullable=True)
    memory_operation_id = Column(String(36), nullable=True)
    proposed_action_id = Column(String(36), ForeignKey("proposed_actions.id", ondelete="SET NULL"), nullable=True)
    incident_id = Column(String(36), ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    event_type = Column(String(100), nullable=False)
    trust_level = Column(String(50), default="verified", nullable=False)
    risk_score = Column(Integer, default=0)
    summary = Column(Text, nullable=False)
    details = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    organization = relationship("Organization", back_populates="events")


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    severity = Column(String(50), default="medium", nullable=False)  # low, medium, high, critical
    status = Column(String(50), default="open", nullable=False)  # open, investigating, contained, resolved
    source_document_id = Column(String(36), nullable=True)
    affected_agents = Column(JSON, default=list)
    related_memories = Column(JSON, default=list)
    related_actions = Column(JSON, default=list)
    containment_recommendations = Column(JSON, default=list)
    investigation_notes = Column(JSON, default=list)
    resolution_details = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    organization = relationship("Organization", back_populates="incidents")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), nullable=False)
    actor_id = Column(String(100), nullable=False)
    action = Column(String(100), nullable=False)
    target_type = Column(String(100), nullable=False)
    target_id = Column(String(100), nullable=True)
    details = Column(JSON, default=dict)
    ip_address = Column(String(45), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class HindsightOperation(Base):
    __tablename__ = "hindsight_operations"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    organization_id = Column(String(36), nullable=False)
    bank_id = Column(String(100), nullable=False)
    agent_id = Column(String(36), nullable=True)
    operation_type = Column(String(50), nullable=False)  # create_bank, retain, recall, reflect
    status = Column(String(50), nullable=False)  # succeeded, failed
    document_id = Column(String(100), nullable=True)
    request_summary = Column(JSON, default=dict)
    response_summary = Column(JSON, default=dict)
    error_message = Column(Text, nullable=True)
    duration_ms = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

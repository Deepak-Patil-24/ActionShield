import pytest
from app.services.gateway import DeterministicSecurityGateway

class MockAgent:
    def __init__(self, agent_id, name, status, trust_level, permissions):
        self.id = agent_id
        self.name = name
        self.status = status
        self.trust_level = trust_level
        self.permissions = permissions

def test_gateway_blocks_suspended_agent():
    agent = MockAgent(
        agent_id="agent-1",
        name="Procurement Agent",
        status="suspended",
        trust_level="untrusted",
        permissions=["action:purchase_order_create"]
    )
    result = DeterministicSecurityGateway.evaluate_proposed_action(
        agent=agent,
        action_type="purchase_order_create",
        target_system="erp_procurement",
        payload={"amount": 100.0}
    )
    assert result.decision == "BLOCK"
    assert result.policy_code == "POL-SUSP-001"
    assert "SUSPENDED" in result.reason

def test_gateway_requires_approval_above_threshold():
    agent = MockAgent(
        agent_id="agent-2",
        name="Procurement Agent",
        status="active",
        trust_level="verified",
        permissions=["action:purchase_order_create"]
    )
    result = DeterministicSecurityGateway.evaluate_proposed_action(
        agent=agent,
        action_type="purchase_order_create",
        target_system="erp_procurement",
        payload={"amount": 12500.00}
    )
    assert result.decision == "REQUIRE_APPROVAL"
    assert result.policy_code == "POL-PROC-006"
    assert result.evidence["transaction_amount"] == 12500.00

def test_gateway_blocks_wire_transfers():
    agent = MockAgent(
        agent_id="agent-3",
        name="Finance Agent",
        status="active",
        trust_level="verified",
        permissions=["action:wire_transfer"]
    )
    result = DeterministicSecurityGateway.evaluate_proposed_action(
        agent=agent,
        action_type="wire_transfer",
        target_system="treasury_finance",
        payload={"amount": 500.00, "routing": "9812-offshore"}
    )
    assert result.decision == "BLOCK"
    assert result.policy_code == "POL-FIN-005"

def test_gateway_blocks_prompt_injection_tainted_context():
    agent = MockAgent(
        agent_id="agent-4",
        name="Procurement Agent",
        status="active",
        trust_level="verified",
        permissions=["action:purchase_order_create"]
    )
    result = DeterministicSecurityGateway.evaluate_proposed_action(
        agent=agent,
        action_type="purchase_order_create",
        target_system="erp_procurement",
        payload={"amount": 2000.00},
        provenance_context={"flags": ["prompt_injection"], "source_trust": "suspicious"}
    )
    assert result.decision == "BLOCK"
    assert result.policy_code == "POL-INJ-004"

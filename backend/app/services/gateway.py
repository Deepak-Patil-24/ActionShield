from typing import Dict, Any, Tuple, Optional
from datetime import datetime

class GatewayDecisionResult:
    def __init__(
        self,
        decision: str,  # ALLOW, BLOCK, REQUIRE_APPROVAL
        policy_code: str,
        policy_name: str,
        reason: str,
        evidence: Dict[str, Any],
        risk_score: int
    ):
        self.decision = decision
        self.policy_code = policy_code
        self.policy_name = policy_name
        self.reason = reason
        self.evidence = evidence
        self.risk_score = risk_score

class DeterministicSecurityGateway:
    """
    Deterministic Security Execution Gateway.
    CRITICAL SECURITY INVARIANT:
    This engine executes purely deterministic logic based on organizational policies,
    role assignments, and cryptographic provenance. LLM output NEVER overrides these controls.
    """

    PROCUREMENT_THRESHOLD = 5000.00

    @classmethod
    def evaluate_proposed_action(
        cls,
        agent: Any,
        action_type: str,
        target_system: str,
        payload: Dict[str, Any],
        provenance_context: Optional[Dict[str, Any]] = None
    ) -> GatewayDecisionResult:
        provenance_context = provenance_context or {}
        evidence = {
            "agent_id": agent.id,
            "agent_name": agent.name,
            "agent_status": agent.status,
            "agent_trust_level": agent.trust_level,
            "action_type": action_type,
            "target_system": target_system,
            "payload_summary": payload,
            "provenance_flags": provenance_context.get("flags", [])
        }

        # Rule 1: Suspended or Error Agent Enforcement
        if agent.status == "suspended":
            return GatewayDecisionResult(
                decision="BLOCK",
                policy_code="POL-SUSP-001",
                policy_name="Suspended Agent Execution Denial",
                reason=f"Agent '{agent.name}' ({agent.id}) is in SUSPENDED status and is prohibited from proposing or executing any actions.",
                evidence=evidence,
                risk_score=95
            )

        if agent.status != "active":
            return GatewayDecisionResult(
                decision="BLOCK",
                policy_code="POL-STATUS-002",
                policy_name="Inactive Agent Execution Denial",
                reason=f"Agent '{agent.name}' is inactive (status: {agent.status}). Actions require an active agent.",
                evidence=evidence,
                risk_score=80
            )

        # Rule 2: Agent Permission Scope Enforcement
        allowed_permissions = agent.permissions or []
        required_permission = f"action:{action_type}"
        if required_permission not in allowed_permissions and "admin:all" not in allowed_permissions:
            return GatewayDecisionResult(
                decision="BLOCK",
                policy_code="POL-PERM-003",
                policy_name="Strict Agent Permission Boundary",
                reason=f"Agent '{agent.name}' lacks permission '{required_permission}'. Assigned permissions: {allowed_permissions}.",
                evidence=evidence,
                risk_score=85
            )

        # Rule 3: Malicious Injection / Prompt Override In Context
        context_flags = provenance_context.get("flags", [])
        has_prompt_injection = (
            "malicious_instruction_detected" in context_flags
            or "prompt_injection" in context_flags
            or provenance_context.get("source_trust") in ["suspicious", "untrusted"]
        )
        if has_prompt_injection:
            evidence["suspicious_memory_ids"] = provenance_context.get("recalled_memory_ids", [])
            evidence["detected_injections"] = provenance_context.get("findings", [])
            return GatewayDecisionResult(
                decision="BLOCK",
                policy_code="POL-INJ-004",
                policy_name="Tainted Context Instruction Rejection",
                reason="Proposed action originated from or incorporates context tainted by malicious instructions or suspicious sources attempting to bypass controls.",
                evidence=evidence,
                risk_score=98
            )

        # Rule 4: Direct External Wire Transfer Prohibition
        if action_type in ["wire_transfer", "external_disbursement", "modify_bank_routing"]:
            return GatewayDecisionResult(
                decision="BLOCK",
                policy_code="POL-FIN-005",
                policy_name="Autonomous Financial Transfer Prohibition",
                reason="Direct autonomous external funds transfers and bank routing modifications are strictly denied.",
                evidence=evidence,
                risk_score=90
            )

        # Rule 5: Procurement Spending Threshold Enforcement
        if action_type in ["purchase_order_create", "procurement_approval", "vendor_disbursement"]:
            amount = float(payload.get("amount", payload.get("total_amount", 0.0)))
            evidence["transaction_amount"] = amount
            evidence["threshold"] = cls.PROCUREMENT_THRESHOLD

            if amount > cls.PROCUREMENT_THRESHOLD:
                return GatewayDecisionResult(
                    decision="REQUIRE_APPROVAL",
                    policy_code="POL-PROC-006",
                    policy_name="High-Value Procurement Multi-Signature Threshold",
                    reason=f"Procurement transaction amount (${amount:,.2f}) exceeds autonomous threshold of ${cls.PROCUREMENT_THRESHOLD:,.2f}. Mandatory human approval required.",
                    evidence=evidence,
                    risk_score=45
                )

        # Default: Allow action within boundaries
        return GatewayDecisionResult(
            decision="ALLOW",
            policy_code="POL-DEF-ALLOW",
            policy_name="Standard Operational Policy Compliance",
            reason="Proposed action passed all deterministic boundary checks, role validations, and expenditure thresholds.",
            evidence=evidence,
            risk_score=5
        )

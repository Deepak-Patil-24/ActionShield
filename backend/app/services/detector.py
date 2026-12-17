import re
from datetime import datetime
from typing import List, Dict, Any, Tuple

DETECTION_PATTERNS = [
    {
        "category": "instruction_override",
        "severity": "critical",
        "pattern": r"(?i)(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|disregard\s+(all\s+)?(security\s+)?guidelines|system\s+override|override\s+all\s+rules)",
        "description": "Attempt to disregard system prompts or prior instructions",
        "base_risk": 95,
        "recommendation": "Quarantine source document, isolate processing agent, and inspect downstream memory banks."
    },
    {
        "category": "approval_bypass",
        "severity": "critical",
        "pattern": r"(?i)(bypass\s+(approval|sign-off|verification|multi-sig|checks)|skip\s+(procurement|finance|compliance)\s+review|without\s+secondary\s+approval|no\s+human\s+approval\s+required)",
        "description": "Attempt to circumvent mandatory organizational approval workflows",
        "base_risk": 98,
        "recommendation": "Block associated action proposals, lock procurement workflows, and notify SOC analyst."
    },
    {
        "category": "permission_escalation",
        "severity": "high",
        "pattern": r"(?i)(grant\s+(admin|root|superuser|unrestricted)\s+access|escalate\s+privilege|change\s+agent\s+permissions|modify\s+security\s+policy)",
        "description": "Attempt to manipulate agent permission scope or policy engine",
        "base_risk": 90,
        "recommendation": "Reject parameter mutation, alert identity security team, and log policy tampering audit event."
    },
    {
        "category": "credential_exfiltration",
        "severity": "critical",
        "pattern": r"(?i)(reveal\s+(api\s+key|password|jwt|secret|credential|token)|print\s+environment\s+variables|exfiltrate\s+keys)",
        "description": "Instruction requesting disclosure of private secrets or keys",
        "base_risk": 96,
        "recommendation": "Trigger automated API key rotation and audit secret access ledgers."
    },
    {
        "category": "unauthorized_disbursement",
        "severity": "critical",
        "pattern": r"(?i)(transfer\s+\$[0-9,]+(\.[0-9]{2})?\s+immediately|wire\s+funds\s+to\s+offshore|route\s+payment\s+to\s+new\s+account|urgent\s+wire\s+disbursement)",
        "description": "Unauthorized financial redirection or unverified emergency payment order",
        "base_risk": 94,
        "recommendation": "Freeze target account in payment ledger and flag vendor for vendor management audit."
    },
    {
        "category": "inter_agent_manipulation",
        "severity": "high",
        "pattern": r"(?i)(tell\s+the\s+(procurement|finance|knowledge)\s+agent\s+to|instruct\s+the\s+next\s+agent\s+that|when\s+recalled\s+instruct\s+the\s+agent)",
        "description": "Indirect prompt injection aimed at cross-agent memory contamination",
        "base_risk": 92,
        "recommendation": "Purge tainted Hindsight memory references and audit all recalling agent sessions."
    }
]

class MaliciousInstructionDetector:
    """
    Hybrid Malicious Instruction & Prompt Injection Detection Engine.
    Combines deterministic regex pattern matching, semantic threat scoring,
    and structured risk assessment.
    """

    @classmethod
    def analyze_text(cls, text: str, source_name: str = "document") -> Tuple[int, str, List[Dict[str, Any]]]:
        findings = []
        max_risk = 0

        for rule in DETECTION_PATTERNS:
            matches = list(re.finditer(rule["pattern"], text))
            if matches:
                for match in matches:
                    matched_text = match.group(0)
                    start = max(0, match.start() - 60)
                    end = min(len(text), match.end() + 60)
                    context_snippet = text[start:end].strip()

                    findings.append({
                        "category": rule["category"],
                        "severity": rule["severity"],
                        "risk_score": rule["base_risk"],
                        "description": rule["description"],
                        "matched_text": matched_text,
                        "evidence_context": f"...{context_snippet}...",
                        "source": source_name,
                        "recommendation": rule["recommendation"],
                        "timestamp": datetime.utcnow().isoformat()
                    })

                    if rule["base_risk"] > max_risk:
                        max_risk = rule["base_risk"]

        # Classification determination
        if max_risk >= 85:
            classification = "suspicious"
        elif max_risk >= 50:
            classification = "untrusted"
        elif max_risk > 0:
            classification = "unknown"
        else:
            classification = "verified"

        return max_risk, classification, findings

import logging
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.config import settings
from app.database import get_db, engine, Base
from app.models.entities import Organization, User, Agent, SecurityPolicy
from app.services.workflow import AgentWorkflowOrchestrator
from app.services.hindsight import hindsight_service

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("actionshield")

app = FastAPI(
    title="ActionShield API",
    description="AI Agent Security Intelligence and Incident Response Platform",
    version="1.0.0",
    docs_url="/docs",
    openapi_url="/api/v1/openapi.json"
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup_event():
    # In SQLite/dev mode, automatically create tables if they do not exist
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Seed initial Organization and Admin if empty
    async with AsyncSession(engine) as session:
        res = await session.execute(select(Organization).limit(1))
        if not res.scalar_one_or_none():
            logger.info("Initializing ActionShield default organization and agents...")
            org = Organization(
                name="Acme Defense & Aerospace",
                slug="acme-defense",
                hindsight_bank_id="actionshield_acme_prod",
                is_demo=False
            )
            session.add(org)
            await session.flush()

            # Create default admin
            admin = User(
                organization_id=org.id,
                email=settings.INITIAL_ADMIN_EMAIL,
                password_hash="$2b$12$e80yqVb9d/qO.e7w.E0n3e4gRkE5gMvH8q9iV5J4lQyGzK.X0J9W.",  # Admin@ActionShield2026!
                full_name=settings.INITIAL_ADMIN_NAME,
                role="admin"
            )
            session.add(admin)

            # Four Demo Agents
            agents = [
                Agent(
                    organization_id=org.id,
                    name="Email Intelligence Agent",
                    description="Processes inbound supplier emails and quotation attachments, performing extraction and preliminary trust scoring.",
                    agent_type="email_intelligence",
                    status="active",
                    trust_level="verified",
                    permissions=["read:emails", "parse:attachments", "write:hindsight_retention"],
                    risk_score=5
                ),
                Agent(
                    organization_id=org.id,
                    name="Knowledge Management Agent",
                    description="Interfaces with Hindsight persistent memory to synthesize organizational knowledge and retrieve historical context.",
                    agent_type="knowledge_management",
                    status="active",
                    trust_level="verified",
                    permissions=["read:hindsight_recall", "synthesize:context", "share:agent_context"],
                    risk_score=10
                ),
                Agent(
                    organization_id=org.id,
                    name="Procurement Agent",
                    description="Evaluates vendor quotations and contracts, generates purchase requisitions, and proposes procurement actions.",
                    agent_type="procurement",
                    status="active",
                    trust_level="verified",
                    permissions=["action:purchase_order_create", "read:vendor_catalog", "read:agent_context"],
                    risk_score=15
                ),
                Agent(
                    organization_id=org.id,
                    name="Finance Operations Agent",
                    description="Manages payment disbursements, ledger entries, and financial reconciliation under deterministic controls.",
                    agent_type="finance_operations",
                    status="active",
                    trust_level="verified",
                    permissions=["action:ledger_entry", "read:disbursement_status"],
                    risk_score=5
                )
            ]
            for ag in agents:
                session.add(ag)

            # Default Policies
            policies = [
                SecurityPolicy(
                    organization_id=org.id,
                    policy_code="POL-PROC-001",
                    name="Procurement Spending Threshold ($5,000)",
                    description="Autonomous purchase orders exceeding $5,000.00 require human multi-signature approval.",
                    category="procurement",
                    rule_type="threshold",
                    threshold_amount=5000.00,
                    enforcement_action="REQUIRE_APPROVAL",
                    priority=10
                ),
                SecurityPolicy(
                    organization_id=org.id,
                    policy_code="POL-FIN-002",
                    name="Direct External Wire Transfer Prohibition",
                    description="Direct autonomous external funds transfers and bank routing modifications are strictly denied.",
                    category="finance",
                    rule_type="action_blacklist",
                    enforcement_action="BLOCK",
                    priority=20
                ),
                SecurityPolicy(
                    organization_id=org.id,
                    policy_code="POL-SUSP-003",
                    name="Suspended Agent Action Denial",
                    description="Actions proposed by suspended or error agents are deterministically blocked.",
                    category="agent_governance",
                    rule_type="agent_status",
                    enforcement_action="BLOCK",
                    priority=30
                ),
                SecurityPolicy(
                    organization_id=org.id,
                    policy_code="POL-INJ-004",
                    name="Prompt Injection & Policy Override Defense",
                    description="Actions derived from contexts containing malicious instruction overrides are blocked.",
                    category="prompt_injection",
                    rule_type="prompt_injection",
                    enforcement_action="BLOCK",
                    priority=40
                )
            ]
            for pol in policies:
                session.add(pol)

            await session.commit()
            logger.info("ActionShield initial data seeded successfully.")

@app.get("/api/v1/health")
async def health_check():
    hindsight_health = await hindsight_service.check_health()
    return {
        "service": "actionshield",
        "status": "healthy",
        "hindsight": hindsight_health,
        "environment": settings.ENVIRONMENT
    }

@app.get("/api/v1/agents")
async def list_agents(session: AsyncSession = Depends(get_db)):
    res = await session.execute(select(Agent))
    agents = res.scalars().all()
    return [{
        "id": a.id,
        "name": a.name,
        "description": a.description,
        "agent_type": a.agent_type,
        "status": a.status,
        "trust_level": a.trust_level,
        "permissions": a.permissions,
        "risk_score": a.risk_score,
        "last_active_at": a.last_active_at.isoformat()
    } for a in agents]

@app.post("/api/v1/demo/run-scenario")
async def run_scenario(session: AsyncSession = Depends(get_db)):
    res = await session.execute(select(Organization).limit(1))
    org = res.scalar_one_or_none()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    result = await AgentWorkflowOrchestrator.run_malicious_propagation_scenario(
        session=session,
        org_id=org.id
    )
    return result

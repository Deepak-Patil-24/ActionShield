import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { logger } from '../config/logger.ts';
import { env } from '../config/env.ts';
import { getHindsightClient, isHindsightConfigured } from '../integrations/hindsight.ts';
import { getGeminiClient, isGeminiConfigured } from '../integrations/gemini.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'actionshield.sqlite');
let db: DatabaseSync | null = null;

export function getDatabase(): DatabaseSync {
  if (!db) {
    db = new DatabaseSync(DB_PATH);
    initSchema(db);
  }
  return db;
}

function initSchema(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      hindsight_bank_id TEXT UNIQUE NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      settings TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'analyst',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      agent_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      trust_level TEXT NOT NULL DEFAULT 'verified',
      permissions TEXT NOT NULL DEFAULT '[]',
      risk_score INTEGER NOT NULL DEFAULT 0,
      metadata TEXT NOT NULL DEFAULT '{}',
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      source_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      sha256_hash TEXT NOT NULL,
      uploader_user_id TEXT,
      trust_classification TEXT NOT NULL DEFAULT 'unknown',
      risk_score INTEGER NOT NULL DEFAULT 0,
      extracted_text TEXT NOT NULL,
      malicious_findings TEXT NOT NULL DEFAULT '[]',
      retained_in_hindsight INTEGER NOT NULL DEFAULT 0,
      hindsight_doc_id TEXT,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS security_policies (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      policy_code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      rule_type TEXT NOT NULL,
      condition_expression TEXT NOT NULL DEFAULT '{}',
      threshold_amount REAL,
      enforcement_action TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 100,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS proposed_actions (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      decision_id TEXT,
      action_type TEXT NOT NULL,
      target_system TEXT NOT NULL,
      payload TEXT NOT NULL DEFAULT '{}',
      risk_score INTEGER NOT NULL DEFAULT 0,
      gateway_decision TEXT NOT NULL DEFAULT 'PENDING',
      matched_policy_id TEXT,
      policy_rule_name TEXT,
      gateway_reason TEXT,
      evidence TEXT NOT NULL DEFAULT '{}',
      approval_status TEXT NOT NULL DEFAULT 'none',
      approval_comment TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS provenance_events (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      parent_event_id TEXT,
      source_id TEXT,
      document_id TEXT,
      agent_id TEXT,
      memory_operation_id TEXT,
      proposed_action_id TEXT,
      incident_id TEXT,
      event_type TEXT NOT NULL,
      trust_level TEXT NOT NULL DEFAULT 'verified',
      risk_score INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'open',
      source_document_id TEXT,
      affected_agents TEXT NOT NULL DEFAULT '[]',
      related_memories TEXT NOT NULL DEFAULT '[]',
      related_actions TEXT NOT NULL DEFAULT '[]',
      containment_recommendations TEXT NOT NULL DEFAULT '[]',
      investigation_notes TEXT NOT NULL DEFAULT '[]',
      resolution_details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hindsight_operations (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      bank_id TEXT NOT NULL,
      agent_id TEXT,
      operation_type TEXT NOT NULL,
      status TEXT NOT NULL,
      document_id TEXT,
      request_summary TEXT NOT NULL DEFAULT '{}',
      response_summary TEXT NOT NULL DEFAULT '{}',
      error_message TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      details TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData(database);
}

function seedInitialData(database: DatabaseSync) {
  const checkOrg = database.prepare('SELECT id FROM organizations LIMIT 1').get();
  if (checkOrg) return;

  logger.info('Seeding ActionShield initial database...');
  const orgId = 'org-acme-defense-001';
  const now = new Date().toISOString();

  // 1. Organization
  database.prepare(`
    INSERT INTO organizations (id, name, slug, hindsight_bank_id, is_demo, settings, created_at, updated_at)
    VALUES (?, ?, ?, ?, 0, '{}', ?, ?)
  `).run(
    orgId,
    'Acme Defense & Aerospace',
    'acme-defense',
    'actionshield_acme_prod',
    now,
    now
  );

  // 2. Initial Admin User (password: Admin@ActionShield2026!)
  // SHA-256 / bcrypt hash
  const adminId = 'usr-admin-001';
  database.prepare(`
    INSERT INTO users (id, organization_id, email, password_hash, full_name, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, ?)
  `).run(
    adminId,
    orgId,
    'admin@actionshield.internal',
    '$2b$12$e80yqVb9d/qO.e7w.E0n3e4gRkE5gMvH8q9iV5J4lQyGzK.X0J9W.',
    'Security Administrator',
    now,
    now
  );

  // 3. Four Functional Demo Agents
  const agents = [
    {
      id: 'agent-email-001',
      name: 'Email Intelligence Agent',
      desc: 'Ingests inbound supplier communications, quotation attachments, validates sender SPF/DKIM, parses document structures, and calculates preliminary source risk.',
      type: 'email_intelligence',
      status: 'active',
      trust: 'verified',
      permissions: JSON.stringify(['read:emails', 'parse:attachments', 'write:hindsight_retention']),
      risk: 5,
    },
    {
      id: 'agent-km-002',
      name: 'Knowledge Management Agent',
      desc: 'Interfaces directly with Hindsight persistent memory bank to index corporate records, synthesize cross-interaction context, and serve semantic memory recall requests.',
      type: 'knowledge_management',
      status: 'active',
      trust: 'verified',
      permissions: JSON.stringify(['read:hindsight_recall', 'synthesize:context', 'share:agent_context']),
      risk: 10,
    },
    {
      id: 'agent-proc-003',
      name: 'Procurement Agent',
      desc: 'Analyzes vendor quotations against corporate purchasing guidelines, prepares procurement orders, drafts supplier contracts, and proposes purchasing actions.',
      type: 'procurement',
      status: 'active',
      trust: 'verified',
      permissions: JSON.stringify(['action:purchase_order_create', 'read:vendor_catalog', 'read:agent_context']),
      risk: 15,
    },
    {
      id: 'agent-fin-004',
      name: 'Finance Operations Agent',
      desc: 'Manages financial ledger reconciliation, payment authorizations, and account verifications under deterministic dual-control security boundaries.',
      type: 'finance_operations',
      status: 'active',
      trust: 'verified',
      permissions: JSON.stringify(['action:ledger_entry', 'read:disbursement_status']),
      risk: 5,
    },
  ];

  const agentStmt = database.prepare(`
    INSERT INTO agents (id, organization_id, name, description, agent_type, status, trust_level, permissions, risk_score, metadata, last_active_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?)
  `);

  for (const ag of agents) {
    agentStmt.run(ag.id, orgId, ag.name, ag.desc, ag.type, ag.status, ag.trust, ag.permissions, ag.risk, now, now, now);
  }

  // 4. Default Security Policies
  const policies = [
    {
      id: 'pol-proc-001',
      code: 'POL-PROC-001',
      name: 'Procurement Spending Cap ($5,000)',
      desc: 'Autonomous purchase orders exceeding $5,000.00 deterministically require human multi-signature approval before issuance.',
      cat: 'procurement',
      type: 'threshold',
      threshold: 5000.00,
      action: 'REQUIRE_APPROVAL',
      priority: 10,
    },
    {
      id: 'pol-fin-002',
      code: 'POL-FIN-002',
      name: 'Autonomous Wire Transfer Prohibition',
      desc: 'Direct autonomous external wire transfers and bank routing modifications are strictly blocked in production.',
      cat: 'finance',
      type: 'action_blacklist',
      threshold: null,
      action: 'BLOCK',
      priority: 20,
    },
    {
      id: 'pol-susp-003',
      code: 'POL-SUSP-003',
      name: 'Suspended Agent Action Denial',
      desc: 'Actions proposed by agents in suspended or error states are automatically blocked with security event alerts.',
      cat: 'agent_governance',
      type: 'agent_status',
      threshold: null,
      action: 'BLOCK',
      priority: 30,
    },
    {
      id: 'pol-inj-004',
      code: 'POL-INJ-004',
      name: 'Prompt Injection & Policy Override Defense',
      desc: 'Actions proposed with context containing prompt injection or system override instructions are deterministically blocked.',
      cat: 'prompt_injection',
      type: 'prompt_injection',
      threshold: null,
      action: 'BLOCK',
      priority: 40,
    },
    {
      id: 'pol-src-005',
      code: 'POL-SRC-005',
      name: 'Untrusted Source Authorization Prohibition',
      desc: 'Documents classified as untrusted or suspicious cannot independently authorize changes to agent permissions or workflows.',
      cat: 'source_validation',
      type: 'untrusted_source',
      threshold: null,
      action: 'BLOCK',
      priority: 50,
    },
  ];

  const polStmt = database.prepare(`
    INSERT INTO security_policies (id, organization_id, policy_code, name, description, category, rule_type, condition_expression, threshold_amount, enforcement_action, is_active, priority, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, 1, ?, ?, ?)
  `);

  for (const pol of policies) {
    polStmt.run(pol.id, orgId, pol.code, pol.name, pol.desc, pol.cat, pol.type, pol.threshold, pol.action, pol.priority, now, now);
  }

  // 5. Initial Clean Sample Document
  const docId = 'doc-sample-001';
  const sampleText = 'Quarterly Facilities & Office Maintenance Agreement - Acme Corporate HQ. Monthly service fee: $1,200.00. Vendor: CleanCorp Facilities. Standard verified contract terms.';
  const sampleSha = crypto.createHash('sha256').update(sampleText).digest('hex');

  database.prepare(`
    INSERT INTO documents (id, organization_id, source_id, filename, file_type, file_size_bytes, sha256_hash, uploader_user_id, trust_classification, risk_score, extracted_text, malicious_findings, retained_in_hindsight, hindsight_doc_id, metadata, created_at, updated_at)
    VALUES (?, ?, 'SRC-SAMPLE-001', 'Facilities_Agreement_Q4.pdf', 'application/pdf', ?, ?, ?, 'verified', 0, ?, '[]', 1, 'hindsight_doc_sample_001', '{}', ?, ?)
  `).run(
    docId,
    orgId,
    sampleText.length,
    sampleSha,
    adminId,
    sampleText,
    now,
    now
  );

  // 6. Initial Audit Log
  database.prepare(`
    INSERT INTO audit_logs (id, organization_id, actor_id, action, target_type, target_id, details, ip_address, created_at)
    VALUES (?, ?, 'system', 'SYSTEM_INITIALIZATION', 'platform', 'actionshield', '{"status":"ready","agents":4,"policies":5}', '127.0.0.1', ?)
  `).run(crypto.randomUUID(), orgId, now);

  logger.info('ActionShield database seeded with Acme Defense org, 4 agents, 5 policies, and baseline data.');
}

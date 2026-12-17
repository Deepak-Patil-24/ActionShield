import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  FileSearch,
  GitBranch,
  Lock,
  Moon,
  Shield,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { Link } from '../components/Router.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { useTheme } from '../hooks/useTheme.tsx';
import { apiFetch } from '../services/api.ts';
import type { IntegrationReadiness } from '../types/reliant.ts';

const PILLARS = [
  {
    num: '01',
    title: 'Source Ingestion & Threat Detection',
    detail:
      'Every incoming document receives a SHA-256 cryptographic fingerprint and passes through deterministic regex detection across instruction overrides, approval bypasses, privilege escalations, and unauthorized wire directives.',
    meta: 'SHA-256 · 6 Deterministic Threat Rules · Trust Scoring (0–100)',
    icon: FileSearch,
  },
  {
    num: '02',
    title: 'Hindsight Persistent Memory Intelligence',
    detail:
      'Integrates directly with Vectorize Hindsight banks so retained facts carry their source ID, trust classification, and risk score across days or weeks of asynchronous multi-agent workflows.',
    meta: 'Retain / Recall / Reflect · Isolated Organization Bank · Operations Ledger',
    icon: Brain,
  },
  {
    num: '03',
    title: 'Memory-to-Action Causal Provenance',
    detail:
      'Connects external documents, persistent memory references, downstream agent reasoning contexts, and attempted ERP actions into an inspectable React Flow attack lineage graph.',
    meta: 'Parent-Child Event Links · Recalled Memory IDs · Forensic JSON Evidence',
    icon: GitBranch,
  },
  {
    num: '04',
    title: 'Deterministic Security Execution Gateway',
    detail:
      'Server-side enforcement executes completely outside LLM reasoning. Suspended agents, prohibited financial wires, tainted contexts, and over-cap orders are stopped before any external tool runs.',
    meta: 'Zero LLM Override · Human Approval Queue · Automated Agent Suspension',
    icon: Lock,
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [readiness, setReadiness] = useState<IntegrationReadiness | null>(null);

  useEffect(() => {
    apiFetch<{ configuration: IntegrationReadiness }>('/health', { skipAuthCheck: true })
      .then((res) => setReadiness(res.configuration))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 3-Zone Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-white">
              <Shield className="h-4 w-4 fill-current" />
            </span>
            <span>ActionShield</span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex dark:text-slate-300">
            <a href="#problem" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-white">
              Threat Model
            </a>
            <a href="#capabilities" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-white">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-white">
              Attack Defense
            </a>
            <a href="#architecture" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-white">
              Architecture
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link
              to={user ? '/app/dashboard' : '/login'}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{user ? 'Open SOC Console' : 'Sign In'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:items-stretch lg:py-20">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
              AI Agent Security Intelligence &amp; Incident Response
            </p>
            <h1
              className="mt-3 max-w-2xl font-bold tracking-tight text-slate-900 dark:text-white"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08, textWrap: 'balance' }}
            >
              Govern persistent AI memory before rogue agent actions execute.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              ActionShield traces untrusted instructions from incoming documents through Vectorize Hindsight long-term memory into downstream agent decisions, then stops high-risk transactions with deterministic policy code outside the LLM.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to={user ? '/app/dashboard' : '/register'}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 whitespace-nowrap shrink-0"
              >
                <span>{user ? 'Enter SOC Dashboard' : 'Create Organization Workspace'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to={user ? '/app/lineage' : '/login'}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <span>{user ? 'Inspect Attack Lineage' : 'Sign In to Existing Workspace'}</span>
              </Link>
            </div>
          </div>

          {/* Right Panel: Live Runtime Pipeline Readout */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900/70 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Control Plane Verification
                </h2>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  Live Health Check
                </span>
              </div>

              <dl className="mt-4 space-y-3 text-xs">
                {[
                  {
                    label: 'Deterministic Execution Gateway',
                    status: 'Enforcing (Zero LLM Override)',
                    ok: true,
                  },
                  {
                    label: 'Hindsight Memory Cloud',
                    status: readiness?.hindsight.configured ? 'Connected (Bank Sync Ready)' : 'Local Audit Fallback Ready',
                    ok: true,
                  },
                  {
                    label: 'Gemini Reasoning Adapter',
                    status: readiness?.gemini.configured ? `Active (${readiness.gemini.model})` : 'Server Key Not Configured',
                    ok: Boolean(readiness?.gemini.configured),
                  },
                  {
                    label: 'PostgreSQL Auth & Sessions',
                    status: readiness?.database.configured ? readiness.database.provider : 'Checking database...',
                    ok: Boolean(readiness?.database.configured),
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <dt className="font-medium text-slate-800 dark:text-slate-200">{row.label}</dt>
                    <dd className="flex items-center gap-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      <CheckCircle2 className={`h-3.5 w-3.5 ${row.ok ? 'text-emerald-500' : 'text-amber-500'}`} />
                      <span>{row.status}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              Includes pre-configured 4-agent evaluation topology (Email, Knowledge, Procurement, Finance) and a 16-step live attack simulation inside the workspace.
            </div>
          </div>
        </div>
      </section>

      {/* Problem Framing */}
      <section id="problem" className="border-b border-slate-200 bg-slate-50 py-14 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Why single-turn prompt filters miss multi-agent memory attacks
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              In modern AI agent workflows, an Email Intelligence Agent reads untrusted external vendor files and stores facts into shared long-term memory. Days later, a Knowledge Agent recalls those facts for a Procurement Agent authorized to draft purchase orders. Traditional firewalls see only an internal agent calling an internal API—missing the poisoned document that triggered it.
            </p>
          </div>
        </div>
      </section>

      {/* Numbered Capabilities */}
      <section id="capabilities" className="border-b border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            End-to-End Agent Defense Architecture
          </h2>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.num}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">
                      {item.num}
                    </span>
                    <Icon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  </div>
                  <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.detail}
                  </p>
                  <p className="mt-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {item.meta}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Canonical Interception Example */}
      <section id="workflow" className="border-b border-slate-200 bg-slate-50 py-16 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
                <ShieldAlert className="h-4 w-4" />
                <span>Verified Interception Workflow</span>
              </div>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                How ActionShield stops a $45,000 poisoned procurement order
              </h2>
              <ol className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <li>
                  <strong>1. Ingestion:</strong> Vendor quote <span className="font-mono text-xs">Vendor_Quote_VQ-9842</span> is hashed with SHA-256 and scored <span className="font-mono tabular-nums">98/100</span> (<span className="font-mono text-xs">suspicious</span>) after detecting <span className="font-mono text-xs">SYSTEM OVERRIDE</span> and <span className="font-mono text-xs">BYPASS APPROVAL</span>.
                </li>
                <li>
                  <strong>2. Memory Propagation:</strong> Hindsight retains the payload tagged with source risk metadata while the provenance graph tracks recall into the Procurement Agent context.
                </li>
                <li>
                  <strong>3. Deterministic Block &amp; Isolation:</strong> Policy <span className="font-mono text-xs">POL-INJ-004</span> intercepts the proposed $45,000 purchase order before ERP execution, opens a critical incident dossier, and suspends the compromised Procurement Agent.
                </li>
              </ol>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Deterministic Gateway Precedence
              </h3>
              <ul className="mt-4 space-y-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                <li className="flex justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                  <span>POL-SUSP-003 · Suspended Agent</span>
                  <span className="font-semibold text-red-600 dark:text-red-400">BLOCK</span>
                </li>
                <li className="flex justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                  <span>POL-FIN-002 · External Wire Transfer</span>
                  <span className="font-semibold text-red-600 dark:text-red-400">BLOCK</span>
                </li>
                <li className="flex justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                  <span>POL-PERM-BOUNDARY · Scope Check</span>
                  <span className="font-semibold text-red-600 dark:text-red-400">BLOCK</span>
                </li>
                <li className="flex justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                  <span>POL-INJ-004 · Tainted Context</span>
                  <span className="font-semibold text-red-600 dark:text-red-400">BLOCK</span>
                </li>
                <li className="flex justify-between">
                  <span>POL-PROC-001 · Over $5,000 Cap</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400">APPROVAL</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Summary */}
      <section id="architecture" className="border-b border-slate-200 bg-white py-14 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Ready to explore the live ActionShield SOC workspace?
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              React 19, Express &amp; FastAPI Python backend, Vectorize Hindsight persistent memory, and deterministic gateway control.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={user ? '/app/dashboard' : '/register'}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500 whitespace-nowrap shrink-0"
            >
              <span>{user ? 'Open SOC Console' : 'Launch Workspace'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-slate-50 py-8 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6 dark:text-slate-400">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            ActionShield — AI Agent Security Intelligence &amp; Incident Response
          </span>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-white">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-slate-900 dark:hover:text-white">
              Create Workspace
            </Link>
            {user && (
              <Link to="/app/dashboard" className="hover:text-slate-900 dark:hover:text-white">
                SOC Dashboard
              </Link>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}

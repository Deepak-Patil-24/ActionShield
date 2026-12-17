import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Brain,
  CheckCircle2,
  Lock,
  Moon,
  Radio,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Link } from '../components/Router.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { useTheme } from '../hooks/useTheme.tsx';
import { apiFetch } from '../services/api.ts';
import type { IntegrationReadiness } from '../types/reliant.ts';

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
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* 3-Zone Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-sky-500 dark:text-zinc-950">
              <Activity className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight">RELIANT AI</span>
          </Link>

          <nav className="hidden items-center gap-7 text-xs font-medium text-slate-600 md:flex dark:text-zinc-400">
            <a href="#how-it-works" className="hover:text-slate-900 dark:hover:text-zinc-100">
              How it works
            </a>
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-zinc-100">
              Capabilities
            </a>
            <a href="#security" className="hover:text-slate-900 dark:hover:text-zinc-100">
              Security
            </a>
            <a href="#tiers" className="hover:text-slate-900 dark:hover:text-zinc-100">
              Plans
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <Link
                to="/app/dashboard"
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
              >
                Open Workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
                >
                  Get Started
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-24">
          <div className="lg:col-span-7">
            <p className="font-mono text-xs font-medium uppercase tracking-wider text-sky-700 dark:text-sky-400">
              Incident Intelligence &amp; Controlled Recovery
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl dark:text-zinc-50">
              An incident response agent that remembers what happened, learns what worked, and helps teams recover faster.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-zinc-400">
              Reliant AI combines continuous SSRF-safe service monitoring, structured Gemini root-cause investigation, Hindsight organizational long-term memory, and approval-gated recovery verification.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={user ? '/app/dashboard' : '/register'}
                className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
              >
                {user ? 'Go to Dashboard' : 'Create Organization Workspace'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to={user ? '/app/learning-lab' : '/login'}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Explore Memory Learning Lab
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-zinc-800">
                <span className="font-mono text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  PLATFORM INTEGRATIONS STATUS
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  Live /api/v1/health
                </span>
              </div>
              <dl className="mt-4 space-y-3 text-xs">
                {[
                  {
                    label: 'PostgreSQL Persistence',
                    ok: readiness?.database.configured,
                    detail: readiness?.database.configured ? readiness.database.provider : 'DATABASE_URL not set',
                  },
                  {
                    label: 'Gemini Structured Reasoning',
                    ok: readiness?.gemini.configured,
                    detail: readiness?.gemini.configured ? readiness.gemini.model : 'GEMINI_API_KEY not set',
                  },
                  {
                    label: 'Hindsight Memory Cloud',
                    ok: readiness?.hindsight.configured,
                    detail: readiness?.hindsight.configured ? readiness.hindsight.baseUrl : 'HINDSIGHT_API_KEY not set',
                  },
                  {
                    label: 'Background Queue',
                    ok: true,
                    detail: readiness?.redis.configured ? 'Redis connected' : 'PostgreSQL background_jobs',
                  },
                  {
                    label: 'Email Alerts (SMTP)',
                    ok: readiness?.email.configured,
                    detail: readiness?.email.configured ? 'Configured' : 'Not configured (in-app active)',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <dt className="font-medium text-slate-800 dark:text-zinc-200">{item.label}</dt>
                    <dd className="flex items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          item.ok ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      {item.detail}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
            Closed-Loop Architecture
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            How Reliant AI turns raw outages into institutional memory
          </h2>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: '01',
              title: 'Detect & Verify Signals',
              desc: 'Scheduled SSRF-safe probes and HMAC-signed webhooks monitor availability, TLS expiration, and latency thresholds before opening deduplicated incidents.',
            },
            {
              step: '02',
              title: 'Recall Past Experience',
              desc: 'Before AI investigation begins, Hindsight Recall retrieves similar historical failures, verified fixes, and failed mitigations from your organization bank.',
            },
            {
              step: '03',
              title: 'Evidence-Grounded AI',
              desc: 'Google Gemini evaluates live logs and recalled memories, strictly separating observed facts from inferences, hypotheses, and rollback plans.',
            },
            {
              step: '04',
              title: 'Approve, Verify & Retain',
              desc: 'Engineers approve gated actions, verify recovery via independent health probes, and retain verified outcomes into Hindsight for future responders.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-lg border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">
                STAGE {item.step}
              </span>
              <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {item.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities */}
      <section
        id="capabilities"
        className="border-y border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/40"
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="grid gap-6 md:grid-cols-2">
            {[
              {
                icon: Radio,
                title: 'Continuous HTTP, TLS & Webhook Monitoring',
                body: 'Configure per-target check intervals, failure and recovery hysteresis thresholds, expected status codes, body assertions, DNS TXT or HTML domain ownership verification, and HMAC-SHA256 webhook ingestion.',
              },
              {
                icon: Sparkles,
                title: 'Structured Gemini Root-Cause Investigation',
                body: 'Server-side Gemini Interactions API analysis outputs typed JSON distinguishing verified facts, alternative hypotheses, missing evidence, confidence explanations, and version-to-version investigation diffs.',
              },
              {
                icon: Brain,
                title: 'Hindsight Long-Term Memory (Recall · Reflect · Retain)',
                body: 'Organization-scoped memory banks prevent cross-tenant leakage. Quality guards block storing unverified resolutions as verified fixes, keeping long-term memory trustworthy over months of operations.',
              },
              {
                icon: ShieldCheck,
                title: 'Controlled Recovery & GitHub Isolated PRs',
                body: 'Catalog-typed diagnostics, explicitly labeled dry-run simulations, and isolated-branch GitHub remediation Pull Requests enforce role-based approval and independent post-action recovery verification.',
              },
            ].map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-6 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-sky-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-sky-400">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="text-base font-semibold">{cap.title}</h3>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    {cap.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Security & Architecture Guarantees */}
      <section id="security" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Lock className="h-3.5 w-3.5" />
              Defense-In-Depth Security
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">
              Built for production operations without blind trust
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Every integration credential is encrypted at rest using AES-256-GCM, every monitoring probe validates DNS resolutions against private/loopback/metadata IP ranges to prevent SSRF, and untrusted logs are isolated in structured prompt delimiters.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
            {[
              'Organization-scoped RBAC (Owner, Admin, Engineer, Viewer)',
              'SSRF DNS-pinning & private/metadata CIDR blocking on all probes',
              'HMAC-SHA256 webhook verification with replay timestamp & idempotency guard',
              'AES-256-GCM encrypted GitHub tokens & signing secrets (never exposed to browser)',
              'HttpOnly SameSite=None cookies + CSRF protection + scrypt password hashing',
              'Full immutable audit log for logins, target changes, approvals & memory writes',
            ].map((point) => (
              <div
                key={point}
                className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-white p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="text-slate-700 dark:text-zinc-300">{point}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing-Ready Tier Structure (No invented prices) */}
      <section
        id="tiers"
        className="border-t border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/30"
      >
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
              Workspace Tiers
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">
              Deployment &amp; plan structure ready for billing integration
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
              Tier entitlements are structured by workspace scope and operational controls. Commercial pricing is configured per deployment agreement.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              {
                name: 'Starter Workspace',
                audience: 'Small engineering teams validating reliability workflows',
                items: [
                  'Single organization & Hindsight memory bank',
                  'SSRF-safe HTTP/TLS monitoring & incident lifecycle',
                  'Gemini structured root-cause investigation',
                  'Memory Learning Lab sandbox access',
                ],
              },
              {
                name: 'Operations Team',
                audience: 'Production SRE and platform reliability teams',
                items: [
                  'Multiple organizations with strict RBAC roles',
                  'HMAC-signed webhook ingestion & outbound alert retries',
                  'GitHub isolated-branch remediation Pull Requests',
                  'Analytics exports (CSV/JSON) & domain ownership checks',
                ],
              },
              {
                name: 'Dedicated / Self-Hosted',
                audience: 'Regulated workloads with private infrastructure policies',
                items: [
                  'Bring-your-own PostgreSQL, Redis, Gemini & Hindsight keys',
                  'Horizontal dedicated worker nodes (SKIP LOCKED)',
                  'Full audit log retention & custom SMTP relay',
                  'Architecture & deployment documentation included',
                ],
              },
            ].map((tier) => (
              <div
                key={tier.name}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                    {tier.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{tier.audience}</p>
                  <p className="mt-4 border-y border-slate-100 py-2.5 font-mono text-xs text-slate-600 dark:border-zinc-800 dark:text-zinc-300">
                    Pricing configured at deployment
                  </p>
                  <ul className="mt-4 space-y-2.5 text-xs text-slate-700 dark:text-zinc-300">
                    {tier.items.map((line) => (
                      <li key={line} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/register"
                  className="mt-6 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  Create Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 dark:text-zinc-400">
          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-zinc-200">
            <Activity className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            Reliant AI Incident Intelligence Platform
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-zinc-100">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-slate-900 dark:hover:text-zinc-100">
              Register
            </Link>
            <a
              href="/api/v1/docs/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-900 dark:hover:text-zinc-100"
            >
              OpenAPI Spec
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

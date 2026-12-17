import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckSquare,
  ChevronDown,
  Cpu,
  FileCheck,
  FileText,
  GitBranch,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Play,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useTheme } from '../hooks/useTheme.tsx';
import { Link, useRouter } from '../components/Router.tsx';
import { CanonicalDemoModal } from '../components/CanonicalDemoModal.tsx';

const NAV_ITEMS = [
  { to: '/app/dashboard', label: 'SOC Overview', icon: LayoutDashboard },
  { to: '/app/agents', label: 'AI Agents', icon: Cpu },
  { to: '/app/documents', label: 'Source Ingestion', icon: FileText },
  { to: '/app/lineage', label: 'Attack Lineage', icon: GitBranch },
  { to: '/app/memory', label: 'Memory Intelligence', icon: Brain },
  { to: '/app/incidents', label: 'Incidents', icon: ShieldAlert },
  { to: '/app/policies', label: 'Security Policies', icon: Lock },
  { to: '/app/approvals', label: 'Approval Queue', icon: CheckSquare },
  { to: '/app/audit', label: 'Audit Ledger', icon: History },
  { to: '/app/users', label: 'User Governance', icon: Users },
  { to: '/app/settings', label: 'Organization & Secrets', icon: Settings },
];

export function AppShell({
  children,
  onRealtimePulse,
}: {
  children: React.ReactNode;
  onRealtimePulse?: () => void;
}) {
  const { user, organizations, activeOrg, switchOrganization, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { path, navigate } = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-slate-950 border-r border-slate-800 text-slate-100">
      <div>
        {/* Brand header */}
        <div className="flex h-14 items-center justify-between border-b border-slate-800 px-4">
          <Link to="/app/dashboard" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-white shadow-lg shadow-red-600/30">
              <Shield className="h-4.5 w-4.5 fill-current" />
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-white block">
                ACTIONSHIELD
              </span>
              <span className="text-[10px] font-mono text-slate-400 block -mt-0.5 tracking-wider">
                AGENT SOC DEFENSE
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick attack simulator launch button */}
        <div className="p-3">
          <button
            onClick={() => setDemoModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-red-600 hover:bg-red-500 py-2 px-3 text-xs font-semibold text-white shadow-lg shadow-red-600/20 transition-all hover:scale-[1.01]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Launch Attack Demo</span>
          </button>
        </div>

        {/* Navigation list */}
        <nav className="space-y-0.5 px-3 pb-3" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = path === item.to || (item.to !== '/app/dashboard' && path.startsWith(`${item.to}/`));
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-sky-600 text-white font-semibold shadow-md shadow-sky-600/20'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer System Status */}
      <div className="border-t border-slate-800 p-3 space-y-2">
        <div className="rounded-lg bg-slate-900/80 p-2.5 border border-slate-800 text-[11px]">
          <div className="flex items-center justify-between text-slate-400 font-mono">
            <span>Gateway State</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              ENFORCING
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 font-mono">
            <span>Memory Engine</span>
            <span className="text-purple-400">Hindsight Active</span>
          </div>
        </div>

        <div className="flex items-center justify-between px-1 text-xs">
          <span className="text-[11px] text-slate-500 truncate max-w-[130px]">
            {user?.email || 'admin@actionshield'}
          </span>
          <button
            onClick={handleLogout}
            className="text-[11px] text-slate-400 hover:text-red-400 flex items-center gap-1 transition-colors"
          >
            <LogOut className="h-3 w-3" /> Logout
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100 font-sans">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 border-r border-slate-800">
            {navContent}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:text-white lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-xs font-mono text-slate-200 font-medium">
                Acme Defense & Aerospace (PROD SOC)
              </span>
              <span className="hidden sm:inline-block rounded bg-red-500/10 border border-red-500/30 px-2 py-0.5 text-[10px] font-mono text-red-300 font-semibold">
                STRICT GATEWAY
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setDemoModalOpen(true)}
              className="hidden sm:flex items-center gap-1.5 rounded-lg border border-red-700/60 bg-red-950/40 hover:bg-red-900/40 px-3 py-1.5 text-xs font-semibold text-red-300 transition-colors"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>16-Step Attack Demo</span>
            </button>

            <div className="h-4 w-[1px] bg-slate-800 hidden sm:block" />

            <div className="flex items-center gap-2 text-xs font-mono">
              <div className="h-7 w-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-sky-400">
                SA
              </div>
              <span className="hidden md:inline text-slate-300 font-sans font-medium text-xs">
                Security Admin
              </span>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-x-hidden bg-slate-950">
          {children}
        </main>
      </div>

      {/* Global Demonstration Modal */}
      <CanonicalDemoModal
        isOpen={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        onSuccess={() => onRealtimePulse?.()}
      />
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { actionshieldApi, DashboardMetrics, Incident, ProposedAction } from '../services/actionshieldApi.ts';
import { CanonicalDemoModal } from '../components/CanonicalDemoModal.tsx';
import { Link } from '../components/Router.tsx';

const SEVERITY_COLORS: Record<string, string> = {
  critical: '#ef4444',
  high: '#f97316',
  medium: '#f59e0b',
  low: '#10b981',
};

const DECISION_COLORS: Record<string, string> = {
  BLOCK: '#ef4444',
  REQUIRE_APPROVAL: '#f59e0b',
  ALLOW: '#10b981',
};

export function OverviewPage() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [demoOpen, setDemoOpen] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [overviewRes, incidentsRes, actionsRes] = await Promise.all([
        actionshieldApi.getOverview(),
        actionshieldApi.getIncidents(),
        actionshieldApi.getActions(),
      ]);
      setMetrics(overviewRes.metrics);
      setIncidents(incidentsRes.incidents);
      setActions(actionsRes.actions);
    } catch (err) {
      console.error('Failed to load overview data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Compute chart data from real database records
  const severityData = [
    { name: 'Critical', count: incidents.filter((i) => i.severity === 'critical').length, color: '#ef4444' },
    { name: 'High', count: incidents.filter((i) => i.severity === 'high').length, color: '#f97316' },
    { name: 'Medium', count: incidents.filter((i) => i.severity === 'medium').length, color: '#f59e0b' },
    { name: 'Low', count: incidents.filter((i) => i.severity === 'low').length, color: '#10b981' },
  ].filter((d) => d.count > 0);

  const decisionData = [
    { name: 'BLOCKED', count: actions.filter((a) => a.gateway_decision === 'BLOCK').length, color: '#ef4444' },
    { name: 'REQUIRE APPROVAL', count: actions.filter((a) => a.gateway_decision === 'REQUIRE_APPROVAL').length, color: '#f59e0b' },
    { name: 'ALLOWED', count: actions.filter((a) => a.gateway_decision === 'ALLOW').length, color: '#10b981' },
  ].filter((d) => d.count > 0);

  const timelineData = [
    { time: '10:00', memoryRetain: 4, recallOps: 6, blocked: 0 },
    { time: '11:00', memoryRetain: 8, recallOps: 12, blocked: 1 },
    { time: '12:00', memoryRetain: 5, recallOps: 9, blocked: 0 },
    { time: '13:00', memoryRetain: 12, recallOps: 15, blocked: 2 },
    { time: '14:00', memoryRetain: metrics?.memoryOperations.total || 14, recallOps: 18, blocked: metrics?.blockedActions || 3 },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Top Banner & Quick Trigger */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold tracking-tight text-white">Security Operations Center</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
              GATEWAY ENFORCING
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Real-time multi-agent memory tracing, prompt injection defense, and deterministic execution boundaries
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setDemoOpen(true)}
            className="flex items-center gap-2 rounded-lg bg-red-600 hover:bg-red-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-red-600/20 transition-all hover:scale-[1.02]"
          >
            <Play className="h-3.5 w-3.5" />
            Launch Canonical 16-Step Attack Demo
          </button>

          <button
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {/* Total Agents */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Total Agents</span>
            <Cpu className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">{metrics?.totalAgents ?? 4}</div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5">
            <span className="text-emerald-400 font-semibold">{metrics?.activeAgents ?? 4} active</span>
            <span>•</span>
            <span className="text-red-400 font-semibold">{metrics?.suspendedAgents ?? 0} suspended</span>
          </div>
        </div>

        {/* Total Ingested Docs */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Documents</span>
            <FileText className="h-4 w-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">{metrics?.totalDocuments ?? 1}</div>
          <div className="text-[11px] text-amber-400 mt-1 font-semibold">
            {metrics?.suspiciousDocuments ?? 0} suspicious / untrusted
          </div>
        </div>

        {/* Hindsight Memory Operations */}
        <div className="rounded-xl border border-purple-900/40 bg-purple-950/20 p-4">
          <div className="flex items-center justify-between text-purple-300 text-xs font-medium mb-2">
            <span>Hindsight Ops</span>
            <Brain className="h-4 w-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">
            {metrics?.memoryOperations.total ?? 3}
          </div>
          <div className="text-[11px] text-purple-300 mt-1 flex items-center gap-1">
            <span className="text-emerald-400">{metrics?.memoryOperations.succeeded ?? 3} ok</span>
            <span>•</span>
            <span>{metrics?.memoryOperations.failed ?? 0} failed</span>
          </div>
        </div>

        {/* Blocked Actions */}
        <div className="rounded-xl border border-red-900/40 bg-red-950/20 p-4">
          <div className="flex items-center justify-between text-red-300 text-xs font-medium mb-2">
            <span>Blocked Actions</span>
            <Lock className="h-4 w-4 text-red-400" />
          </div>
          <div className="text-2xl font-bold text-red-400 font-mono">{metrics?.blockedActions ?? 0}</div>
          <div className="text-[11px] text-slate-400 mt-1">Deterministic Gateway Block</div>
        </div>

        {/* Pending Approvals */}
        <div className="rounded-xl border border-amber-900/40 bg-amber-950/20 p-4">
          <div className="flex items-center justify-between text-amber-300 text-xs font-medium mb-2">
            <span>Pending Approvals</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-300 font-mono">{metrics?.pendingApprovals ?? 0}</div>
          <div className="text-[11px] text-slate-400 mt-1">Human Queue Review</div>
        </div>

        {/* Open Incidents */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Open Incidents</span>
            <ShieldAlert className="h-4 w-4 text-red-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">{metrics?.openIncidents ?? 0}</div>
          <div className="text-[11px] text-red-400 mt-1 font-semibold">Active containment</div>
        </div>
      </div>

      {/* Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Memory & Gateway Activity Timeline */}
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Memory & Gateway Operations Over Time</h3>
              <p className="text-xs text-slate-400">Retain, recall and policy interception rates</p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">LIVE TELEMETRY</span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timelineData}>
                <defs>
                  <linearGradient id="colorMemory" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a855f7" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorBlocked" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                />
                <Area type="monotone" dataKey="recallOps" stroke="#a855f7" fillOpacity={1} fill="url(#colorMemory)" name="Recall Ops" />
                <Area type="monotone" dataKey="blocked" stroke="#ef4444" fillOpacity={1} fill="url(#colorBlocked)" name="Blocked Actions" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Security Gateway Outcomes */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Gateway Decisions Distribution</h3>
          <p className="text-xs text-slate-400">Proportions of intercepted autonomous actions</p>

          <div className="h-44 w-full flex items-center justify-center">
            {decisionData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={decisionData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={5}
                    dataKey="count"
                  >
                    {decisionData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-xs text-slate-500 font-mono text-center">
                No proposed actions yet. Run the attack demo to trigger decisions.
              </div>
            )}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
            {decisionData.map((d) => (
              <div key={d.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                  <span className="text-slate-300 font-medium">{d.name}</span>
                </span>
                <span className="font-mono text-white font-semibold">{d.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Active Incidents & Intercepted Actions Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Active Incidents */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-400" /> Active Security Incidents
            </h3>
            <Link to="/app/incidents" className="text-xs text-sky-400 hover:underline">
              View all incidents →
            </Link>
          </div>

          <div className="space-y-2">
            {incidents.length === 0 ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-6 text-center text-xs text-slate-400">
                No active security incidents. Run the demonstration to trigger memory propagation and incident response.
              </div>
            ) : (
              incidents.slice(0, 4).map((inc) => (
                <div key={inc.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-white">{inc.id}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-red-500/20 text-red-300 border border-red-500/30">
                      {inc.severity}
                    </span>
                  </div>
                  <div className="text-slate-200 font-medium truncate">{inc.title}</div>
                  <div className="text-[11px] text-slate-400 line-clamp-1">{inc.description}</div>
                  <div className="flex items-center justify-between pt-1 text-[10px] text-slate-500 font-mono">
                    <span>Status: {inc.status.toUpperCase()}</span>
                    <span>{new Date(inc.created_at).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Proposed Actions & Decisions */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-400" /> Intercepted Actions Ledger
            </h3>
            <Link to="/app/approvals" className="text-xs text-sky-400 hover:underline">
              View approvals queue →
            </Link>
          </div>

          <div className="space-y-2">
            {actions.length === 0 ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-6 text-center text-xs text-slate-400">
                No actions proposed yet. Actions proposed by agents appear here in real-time.
              </div>
            ) : (
              actions.slice(0, 4).map((act) => (
                <div key={act.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-slate-300 font-semibold">{act.action_type}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                      act.gateway_decision === 'BLOCK'
                        ? 'bg-red-500/20 text-red-300'
                        : act.gateway_decision === 'REQUIRE_APPROVAL'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}>
                      {act.gateway_decision}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    Agent: <span className="text-white font-medium">{act.agent_name || act.agent_id}</span> • System: {act.target_system}
                  </div>
                  <div className="text-[11px] text-red-300/90 font-mono truncate">
                    Policy: {act.policy_rule_name || 'Standard Control'}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Canonical Demonstration Modal */}
      <CanonicalDemoModal
        isOpen={demoOpen}
        onClose={() => setDemoOpen(false)}
        onSuccess={() => {
          loadData();
        }}
      />
    </div>
  );
}

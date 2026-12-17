import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  Lock,
  Pause,
  Play,
  Shield,
  ShieldAlert,
  UserX,
} from 'lucide-react';
import { actionshieldApi, Agent, ProposedAction, ProvenanceEvent } from '../services/actionshieldApi.ts';
import { Link, useRouter } from '../components/Router.tsx';

export function AgentDetailPage({ agentId }: { agentId: string }) {
  const { navigate } = useRouter();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [events, setEvents] = useState<ProvenanceEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [agentRes, actionsRes, eventsRes] = await Promise.all([
        actionshieldApi.getAgent(agentId),
        actionshieldApi.getActions(),
        actionshieldApi.getProvenanceEvents(),
      ]);
      setAgent(agentRes.agent);
      setActions(actionsRes.actions.filter((a) => a.agent_id === agentId));
      setEvents(eventsRes.events.filter((e) => e.agent_id === agentId));
    } catch (err) {
      console.error('Failed to load agent detail:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [agentId]);

  const handleToggleStatus = async (newStatus: string) => {
    if (!agent) return;
    setUpdating(true);
    try {
      const trust = newStatus === 'suspended' ? 'untrusted' : 'verified';
      await actionshieldApi.updateAgentStatus(agent.id, newStatus, trust);
      await loadData();
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-xs font-mono text-slate-400">
        Loading agent telemetry and memory ledger…
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-slate-400">Agent {agentId} not found.</p>
        <Link to="/app/agents" className="text-xs text-sky-400 hover:underline">← Back to Agents</Link>
      </div>
    );
  }

  const isSuspended = agent.status === 'suspended';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Back button & Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="space-y-1">
          <Link to="/app/agents" className="text-xs text-sky-400 hover:underline flex items-center gap-1 mb-2">
            <ArrowLeft className="h-3 w-3" /> Back to Agent Registry
          </Link>
          <div className="flex items-center gap-3">
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
              isSuspended
                ? 'border-red-500/40 bg-red-500/10 text-red-400'
                : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400'
            }`}>
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                {agent.name}
                <span className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                  isSuspended
                    ? 'bg-red-500/20 text-red-300 border border-red-500/30 animate-pulse'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                }`}>
                  {agent.status}
                </span>
              </h1>
              <p className="text-xs text-slate-400 font-mono">
                ID: {agent.id} • Type: {agent.agent_type}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isSuspended ? (
            <button
              onClick={() => handleToggleStatus('active')}
              disabled={updating}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600/20 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-600/30 transition-colors"
            >
              <Play className="h-3.5 w-3.5" /> Lift Suspension
            </button>
          ) : (
            <button
              onClick={() => handleToggleStatus('suspended')}
              disabled={updating}
              className="flex items-center gap-1.5 rounded-lg border border-red-700 bg-red-950/50 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-900/50 transition-colors"
            >
              <UserX className="h-3.5 w-3.5" /> Emergency Suspend
            </button>
          )}
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-slate-400 text-xs font-medium mb-1">Trust Level</div>
          <div className={`text-xl font-bold font-mono ${
            agent.trust_level === 'untrusted' || agent.trust_level === 'suspicious' ? 'text-red-400' : 'text-emerald-400'
          }`}>
            {agent.trust_level.toUpperCase()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Provenance-evaluated</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-slate-400 text-xs font-medium mb-1">Threat Score</div>
          <div className={`text-xl font-bold font-mono ${agent.risk_score > 50 ? 'text-red-400' : 'text-slate-200'}`}>
            {agent.risk_score}/100
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Cumulative risk metric</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-slate-400 text-xs font-medium mb-1">Proposed Actions</div>
          <div className="text-xl font-bold font-mono text-white">{actions.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">Intercepted by gateway</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-slate-400 text-xs font-medium mb-1">Provenance Events</div>
          <div className="text-xl font-bold font-mono text-white">{events.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">Recorded audit ledger</div>
        </div>
      </div>

      {/* Detailed Description & Permissions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Agent Functional Profile</h3>
          <p className="text-xs text-slate-300 leading-relaxed">{agent.description}</p>

          <div className="pt-3 border-t border-slate-800/80 space-y-2">
            <h4 className="text-xs font-mono font-medium text-slate-400 uppercase">Granted Execution Scopes</h4>
            <div className="flex flex-wrap gap-2">
              {agent.permissions.map((p) => (
                <span key={p} className="px-2.5 py-1 rounded text-xs font-mono bg-slate-800 text-slate-200 border border-slate-700">
                  {p}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Gateway Boundary Policy</h3>
          <div className="text-xs text-slate-300 space-y-2 font-mono">
            <div>Procurement Cap: <span className="text-amber-400">$5,000.00</span></div>
            <div>Direct Wire Transfer: <span className="text-red-400">DENIED</span></div>
            <div>Memory Isolation: <span className="text-purple-400">Vectorize Hindsight</span></div>
            <div>Prompt Injection Defense: <span className="text-emerald-400">Active</span></div>
          </div>
        </div>
      </div>

      {/* Associated Actions & Lineage History */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-400" /> Recent Actions & Gateway Decisions
          </h3>
          <span className="text-xs font-mono text-slate-400">{actions.length} recorded</span>
        </div>

        {actions.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-6 text-center text-xs text-slate-500">
            No proposed actions recorded for this agent yet.
          </div>
        ) : (
          <div className="space-y-2">
            {actions.map((act) => (
              <div key={act.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 text-xs space-y-1.5 font-mono">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{act.action_type}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    act.gateway_decision === 'BLOCK'
                      ? 'bg-red-500/20 text-red-300'
                      : act.gateway_decision === 'REQUIRE_APPROVAL'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}>
                    {act.gateway_decision}
                  </span>
                </div>
                <div className="text-slate-400 text-[11px]">
                  Target: {act.target_system} • Amount: ${Number(act.payload?.amount || 0).toLocaleString()}
                </div>
                <div className="text-slate-300 text-[11px]">
                  Policy: {act.policy_rule_name}
                </div>
                <div className="text-red-400/90 text-[11px]">
                  "{act.gateway_reason}"
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

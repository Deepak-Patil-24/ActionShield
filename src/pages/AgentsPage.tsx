import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Cpu,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserX,
} from 'lucide-react';
import { actionshieldApi, Agent } from '../services/actionshieldApi.ts';
import { Link } from '../components/Router.tsx';

export function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const loadAgents = async () => {
    setLoading(true);
    try {
      const res = await actionshieldApi.getAgents();
      setAgents(res.agents);
    } catch (err) {
      console.error('Failed to load agents:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  const handleToggleStatus = async (agent: Agent, newStatus: string) => {
    setActionInProgress(agent.id);
    try {
      const trust = newStatus === 'suspended' ? 'untrusted' : 'verified';
      await actionshieldApi.updateAgentStatus(agent.id, newStatus, trust);
      await loadAgents();
    } catch (err) {
      console.error('Failed to update agent status:', err);
    } finally {
      setActionInProgress(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold tracking-tight text-white">AI Agent Management & Governance</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              4 OPERATIONAL AGENTS
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Real-time isolation, permissions enforcement, memory interaction limits, and immediate SOC containment
          </p>
        </div>

        <button
          onClick={loadAgents}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Agents
        </button>
      </div>

      {/* Agents Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {agents.map((ag) => {
          const isSuspended = ag.status === 'suspended';
          const isActive = ag.status === 'active';

          return (
            <div
              key={ag.id}
              className={`rounded-xl border p-5 space-y-4 transition-all ${
                isSuspended
                  ? 'border-red-900/60 bg-red-950/20 shadow-red-950/20'
                  : 'border-slate-800 bg-slate-900/60'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                    isSuspended
                      ? 'border-red-500/40 bg-red-500/10 text-red-400'
                      : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400'
                  }`}>
                    <Cpu className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{ag.name}</h3>
                    <div className="text-[11px] font-mono text-slate-400">
                      ID: {ag.id} • Type: <span className="text-slate-300">{ag.agent_type}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                    isSuspended
                      ? 'bg-red-500/20 text-red-300 border border-red-500/30 animate-pulse'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}>
                    {ag.status}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{ag.description}</p>

              {/* Attributes Grid */}
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3 text-xs font-mono">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Trust Level</div>
                  <div className={`mt-0.5 font-bold ${
                    ag.trust_level === 'untrusted' || ag.trust_level === 'suspicious'
                      ? 'text-red-400'
                      : 'text-emerald-400'
                  }`}>
                    {ag.trust_level.toUpperCase()}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Threat Score</div>
                  <div className={`mt-0.5 font-bold ${ag.risk_score > 50 ? 'text-red-400' : 'text-slate-200'}`}>
                    {ag.risk_score}/100
                  </div>
                </div>

                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Active Since</div>
                  <div className="mt-0.5 text-slate-400 text-[11px]">
                    {new Date(ag.last_active_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>

              {/* Permissions Scope */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono font-medium text-slate-400 uppercase tracking-wider">
                  Granted Execution Permissions ({ag.permissions.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ag.permissions.map((p) => (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-800 text-slate-300 border border-slate-700"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>

              {/* Administrative Actions */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                <Link
                  to={`/app/agents/${ag.id}`}
                  className="text-xs text-sky-400 hover:text-sky-300 font-medium flex items-center gap-1"
                >
                  Inspect Activity & Memories <ArrowRight className="h-3.5 w-3.5" />
                </Link>

                <div className="flex items-center gap-2">
                  {isSuspended ? (
                    <button
                      onClick={() => handleToggleStatus(ag, 'active')}
                      disabled={actionInProgress === ag.id}
                      className="flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-600/30 transition-colors"
                    >
                      <Play className="h-3 w-3" /> Lift Suspension
                    </button>
                  ) : (
                    <button
                      onClick={() => handleToggleStatus(ag, 'suspended')}
                      disabled={actionInProgress === ag.id}
                      className="flex items-center gap-1.5 rounded-lg border border-red-700 bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-900/40 transition-colors"
                    >
                      <UserX className="h-3 w-3" /> Suspend Agent
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

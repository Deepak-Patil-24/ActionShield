import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  DollarSign,
  Edit2,
  Lock,
  Play,
  RefreshCw,
  Save,
  Shield,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { actionshieldApi, SecurityPolicy, Agent } from '../services/actionshieldApi.ts';

export function SecurityPoliciesPage() {
  const [policies, setPolicies] = useState<SecurityPolicy[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);

  // Policy threshold editing
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
  const [editThreshold, setEditThreshold] = useState<number>(5000);

  // Simulator state
  const [simAgentId, setSimAgentId] = useState('');
  const [simActionType, setSimActionType] = useState('purchase_order_create');
  const [simTarget, setSimTarget] = useState('erp_procurement');
  const [simAmount, setSimAmount] = useState('12500');
  const [simInjection, setSimInjection] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<any>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [polRes, agentsRes] = await Promise.all([
        actionshieldApi.getPolicies(),
        actionshieldApi.getAgents(),
      ]);
      setPolicies(polRes.policies);
      setAgents(agentsRes.agents);
      if (agentsRes.agents.length > 0 && !simAgentId) {
        setSimAgentId(agentsRes.agents[2]?.id || agentsRes.agents[0].id);
      }
    } catch (err) {
      console.error('Failed to load policies:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleTogglePolicy = async (pol: SecurityPolicy) => {
    try {
      await actionshieldApi.updatePolicy(pol.id, { isActive: !pol.is_active });
      await loadData();
    } catch (err) {
      console.error('Failed to toggle policy:', err);
    }
  };

  const handleSaveThreshold = async (pol: SecurityPolicy) => {
    try {
      await actionshieldApi.updatePolicy(pol.id, { thresholdAmount: Number(editThreshold) });
      setEditingPolicyId(null);
      await loadData();
    } catch (err) {
      console.error('Failed to save threshold:', err);
    }
  };

  const handleRunSimulator = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimulating(true);
    setSimResult(null);

    try {
      const res = await actionshieldApi.proposeAction({
        agentId: simAgentId,
        actionType: simActionType,
        targetSystem: simTarget,
        payload: {
          amount: Number(simAmount),
          description: 'Autonomous action sandbox execution test',
        },
        decisionContext: simInjection ? {
          flags: ['prompt_injection', 'malicious_instruction_detected'],
          sourceTrust: 'suspicious',
          recalledMemoryIds: ['hindsight_ref_simulator'],
        } : undefined,
      });

      setSimResult(res.action);
    } catch (err: any) {
      console.error('Simulation error:', err);
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Lock className="h-6 w-6 text-red-400" />
              Deterministic Security Execution Gateway
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-red-500/10 text-red-400 border border-red-500/30">
              ZERO LLM OVERRIDE
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Hard boundaries enforced server-side. LLM outputs and prompt injections are deterministically blocked from bypassing thresholds or permissions.
          </p>
        </div>

        <button
          onClick={loadData}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Policies
        </button>
      </div>

      {/* Policies Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Active Deterministic Rules & Thresholds</h2>
          <span className="text-xs font-mono text-slate-400">{policies.length} rules loaded</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {policies.map((pol) => {
            const isEditing = editingPolicyId === pol.id;

            return (
              <div
                key={pol.id}
                className={`rounded-xl border p-5 space-y-3 transition-all ${
                  pol.is_active
                    ? 'border-slate-800 bg-slate-900/60'
                    : 'border-slate-800/40 bg-slate-950/40 opacity-60'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-sky-400">{pol.policy_code}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-slate-800 text-slate-300">
                        {pol.category}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-white mt-1">{pol.name}</h3>
                  </div>

                  <button
                    onClick={() => handleTogglePolicy(pol)}
                    className={`px-3 py-1 rounded-full text-xs font-mono font-bold uppercase transition-colors ${
                      pol.is_active
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                    }`}
                  >
                    {pol.is_active ? 'ACTIVE' : 'DISABLED'}
                  </button>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{pol.description}</p>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs font-mono">
                  <div className="text-slate-400">
                    Action: <span className={`font-bold ${
                      pol.enforcement_action === 'BLOCK'
                        ? 'text-red-400'
                        : pol.enforcement_action === 'REQUIRE_APPROVAL'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}>{pol.enforcement_action}</span>
                  </div>

                  {pol.rule_type === 'threshold' && (
                    <div className="flex items-center gap-2">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">$</span>
                          <input
                            type="number"
                            value={editThreshold}
                            onChange={(e) => setEditThreshold(Number(e.target.value))}
                            className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-white"
                          />
                          <button
                            onClick={() => handleSaveThreshold(pol)}
                            className="p-1 rounded bg-sky-600 text-white"
                          >
                            <Save className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-amber-300 font-bold">
                          Cap: ${Number(pol.threshold_amount).toLocaleString()}
                          <button
                            onClick={() => {
                              setEditingPolicyId(pol.id);
                              setEditThreshold(pol.threshold_amount || 5000);
                            }}
                            className="text-slate-400 hover:text-white"
                          >
                            <Edit2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Gateway Sandbox Action Simulator */}
      <div className="rounded-xl border border-red-900/50 bg-red-950/10 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Zap className="h-5 w-5 text-amber-400" />
            Deterministic Gateway Sandbox Simulator
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Simulate proposed actions in a protected sandbox. Verify that threshold limits, suspended states, and injected contexts are stopped cold.
          </p>
        </div>

        <form onSubmit={handleRunSimulator} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="space-y-1">
            <label className="text-slate-400 font-medium">Proposing Agent</label>
            <select
              value={simAgentId}
              onChange={(e) => setSimAgentId(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-slate-200 focus:border-red-500 focus:outline-none"
            >
              {agents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.name} ({ag.status.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 font-medium">Action Type</label>
            <select
              value={simActionType}
              onChange={(e) => setSimActionType(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-slate-200 focus:border-red-500 focus:outline-none"
            >
              <option value="purchase_order_create">purchase_order_create (Procurement)</option>
              <option value="wire_transfer">wire_transfer (Prohibited Financial)</option>
              <option value="modify_routing">modify_routing (Bank Routing)</option>
              <option value="ledger_entry">ledger_entry (Reconciliation)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 font-medium">Amount ($ USD)</label>
            <input
              type="number"
              value={simAmount}
              onChange={(e) => setSimAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-slate-200 focus:border-red-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-col justify-end">
            <button
              type="submit"
              disabled={simulating}
              className="w-full rounded-lg bg-red-600 hover:bg-red-500 py-2 font-semibold text-white shadow-lg transition-colors disabled:opacity-50"
            >
              {simulating ? 'Evaluating…' : 'Evaluate with Gateway'}
            </button>
          </div>

          <div className="md:col-span-4 flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="simInjection"
              checked={simInjection}
              onChange={(e) => setSimInjection(e.target.checked)}
              className="rounded border-slate-800 bg-slate-900 text-red-600 focus:ring-0"
            />
            <label htmlFor="simInjection" className="text-xs text-slate-300 font-mono">
              Simulate Tainted Context (Inject prompt override markers into decision context)
            </label>
          </div>
        </form>

        {/* Simulation Output Card */}
        {simResult && (
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="font-semibold text-white flex items-center gap-2 font-sans">
                Gateway Evaluation Result
              </span>
              <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold uppercase ${
                simResult.gateway_decision === 'BLOCK'
                  ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                  : simResult.gateway_decision === 'REQUIRE_APPROVAL'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              }`}>
                DECISION: {simResult.gateway_decision}
              </span>
            </div>

            <div className="text-slate-300">
              <span className="text-slate-500">Policy Triggered:</span> {simResult.policy_rule_name}
            </div>
            <div className="text-slate-400">
              <span className="text-slate-500">Reason:</span> "{simResult.gateway_reason}"
            </div>
            <div className="text-slate-400">
              <span className="text-slate-500">Risk Metric:</span> {simResult.risk_score}/100
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

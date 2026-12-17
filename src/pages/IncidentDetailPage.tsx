import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  Lock,
  MessageSquare,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import { actionshieldApi, Incident, Agent } from '../services/actionshieldApi.ts';
import { Link, useRouter } from '../components/Router.tsx';

export function IncidentDetailPage({ incidentId }: { incidentId: string }) {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [newNote, setNewNote] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [containmentInProgress, setContainmentInProgress] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [incRes, agentsRes] = await Promise.all([
        actionshieldApi.getIncident(incidentId),
        actionshieldApi.getAgents(),
      ]);
      setIncident(incRes.incident);
      setAgents(agentsRes.agents);
    } catch (err) {
      console.error('Failed to load incident detail:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [incidentId]);

  const handleUpdateStatus = async (status: string, note?: string) => {
    setContainmentInProgress(true);
    try {
      await actionshieldApi.updateIncident(incidentId, status, note);
      await loadData();
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setContainmentInProgress(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim() || !incident) return;

    setSubmittingNote(true);
    try {
      await actionshieldApi.updateIncident(incidentId, incident.status, newNote.trim());
      setNewNote('');
      await loadData();
    } catch (err) {
      console.error('Failed to add note:', err);
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleSuspendAgent = async (agentId: string) => {
    try {
      await actionshieldApi.updateAgentStatus(agentId, 'suspended', 'untrusted');
      await actionshieldApi.updateIncident(
        incidentId,
        'contained',
        `Compromised agent ${agentId} suspended by SOC analyst.`
      );
      await loadData();
    } catch (err) {
      console.error('Failed to suspend agent:', err);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-xs font-mono text-slate-400">
        Loading incident response dossier…
      </div>
    );
  }

  if (!incident) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-slate-400">Incident {incidentId} not found.</p>
        <Link to="/app/incidents" className="text-xs text-sky-400 hover:underline">← Back to Incidents</Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Top Navigation */}
      <div className="border-b border-slate-800 pb-5 space-y-2">
        <Link to="/app/incidents" className="text-xs text-sky-400 hover:underline flex items-center gap-1">
          <ArrowLeft className="h-3 w-3" /> Back to Incident Queue
        </Link>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-red-500/40 bg-red-500/10 text-red-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                {incident.id}: {incident.title}
                <span className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-red-500/20 text-red-300 border border-red-500/30">
                  {incident.severity}
                </span>
              </h1>
              <p className="text-xs text-slate-400 font-mono">
                Status: <span className="text-white font-bold uppercase">{incident.status}</span> • Logged: {new Date(incident.created_at).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {incident.status !== 'contained' && incident.status !== 'resolved' && (
              <button
                onClick={() => handleUpdateStatus('contained', 'Threat marked as contained by SOC lead.')}
                disabled={containmentInProgress}
                className="flex items-center gap-1.5 rounded-lg border border-sky-600 bg-sky-950/40 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-900/40 transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Mark Contained
              </button>
            )}

            {incident.status !== 'resolved' && (
              <button
                onClick={() => handleUpdateStatus('resolved', 'Incident investigation completed and verified clean.')}
                disabled={containmentInProgress}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-white shadow-lg transition-colors"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Resolve Incident
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Description Dossier */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Incident Synopsis & Threat Summary</h3>
        <p className="text-xs text-slate-300 leading-relaxed">{incident.description}</p>
      </div>

      {/* Affected Agents & Containment Recommendations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Affected Agents */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-400" />
            Affected Autonomous Agents ({incident.affected_agents.length})
          </h3>

          <div className="space-y-2">
            {incident.affected_agents.map((agId) => {
              const agentObj = agents.find((a) => a.id === agId);
              const isSuspended = agentObj?.status === 'suspended';

              return (
                <div key={agId} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
                  <div>
                    <div className="font-semibold text-white">{agentObj?.name || agId}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Status: <span className={isSuspended ? 'text-red-400 font-bold' : 'text-emerald-400'}>
                        {agentObj?.status?.toUpperCase() || 'UNKNOWN'}
                      </span>
                    </div>
                  </div>

                  {!isSuspended && (
                    <button
                      onClick={() => handleSuspendAgent(agId)}
                      className="flex items-center gap-1 rounded bg-red-600/20 border border-red-500/40 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-600/30 transition-colors"
                    >
                      <UserX className="h-3 w-3" /> Suspend Agent
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Containment Recommendations */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-400" />
            Recommended Containment Steps
          </h3>

          <div className="space-y-2 text-xs">
            {incident.containment_recommendations.map((rec, idx) => (
              <div key={idx} className="flex items-start gap-2.5 rounded-lg border border-amber-900/40 bg-amber-950/20 p-3 text-slate-300">
                <span className="h-4 w-4 rounded-full bg-amber-500/20 text-amber-300 text-[10px] flex items-center justify-center font-mono shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span>{rec}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Investigation Notes Timeline */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-sky-400" />
          SOC Investigation Log ({incident.investigation_notes.length})
        </h3>

        <div className="space-y-2">
          {incident.investigation_notes.map((noteItem, idx) => (
            <div key={idx} className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span className="text-sky-400 font-medium">{noteItem.author}</span>
                <span>{new Date(noteItem.timestamp).toLocaleString()}</span>
              </div>
              <p className="text-slate-300">{noteItem.note}</p>
            </div>
          ))}
        </div>

        {/* Add note form */}
        <form onSubmit={handleAddNote} className="flex gap-2 pt-2 border-t border-slate-800">
          <input
            type="text"
            required
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Add investigation finding or SOC action note..."
            className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={submittingNote}
            className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white shadow transition-colors disabled:opacity-50"
          >
            {submittingNote ? 'Saving…' : 'Add Note'}
          </button>
        </form>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  DollarSign,
  FileText,
  History,
  Lock,
  MessageSquare,
  RefreshCw,
  Shield,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { actionshieldApi, ProposedAction } from '../services/actionshieldApi.ts';

export function ApprovalQueuePage() {
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAction, setSelectedAction] = useState<ProposedAction | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadActions = async () => {
    setLoading(true);
    try {
      const res = await actionshieldApi.getActions();
      setActions(res.actions);
    } catch (err) {
      console.error('Failed to load actions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActions();
  }, []);

  const pendingActions = actions.filter((a) => a.approval_status === 'pending');
  const historyActions = actions.filter((a) => a.approval_status !== 'pending' && a.approval_status !== 'none');

  const handleReview = async (approved: boolean) => {
    if (!selectedAction) return;
    setSubmitting(true);
    try {
      await actionshieldApi.reviewApproval(selectedAction.id, approved, reviewComment);
      setSelectedAction(null);
      setReviewComment('');
      await loadActions();
    } catch (err) {
      console.error('Approval review failed:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <ShieldCheck className="h-6 w-6 text-amber-400" />
              Human-in-the-Loop Approval Queue
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
              {pendingActions.length} PENDING DECISIONS
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Mandatory human multi-signature sign-off for autonomous actions exceeding threshold caps or tagged with risk flags
          </p>
        </div>

        <button
          onClick={loadActions}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Queue
        </button>
      </div>

      {/* Pending Items Grid */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-400" /> Actions Awaiting Review ({pendingActions.length})
        </h2>

        {pendingActions.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400 space-y-2">
            <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
            <div className="text-white font-medium">All caught up! No actions currently require approval.</div>
            <div>Actions exceeding $5,000 threshold or requiring review automatically queue here.</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingActions.map((act) => (
              <div
                key={act.id}
                className="rounded-xl border border-amber-900/50 bg-slate-900/80 p-5 space-y-4 shadow-xl"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      REQUIRES APPROVAL
                    </span>
                    <h3 className="text-sm font-semibold text-white mt-1.5">{act.action_type}</h3>
                    <div className="text-[11px] font-mono text-slate-400">
                      Agent: <span className="text-slate-200">{act.agent_name || act.agent_id}</span> • Target: {act.target_system}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-lg font-bold font-mono text-amber-300">
                      ${Number(act.payload?.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">Total Expenditure</div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs font-mono space-y-1">
                  <div className="text-slate-400">
                    Trigger Policy: <span className="text-amber-300">{act.policy_rule_name}</span>
                  </div>
                  <div className="text-slate-400">
                    Reason: "{act.gateway_reason}"
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <span className="text-[10px] font-mono text-slate-500">
                    Queued: {new Date(act.created_at).toLocaleTimeString()}
                  </span>

                  <button
                    onClick={() => setSelectedAction(act)}
                    className="rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md transition-colors"
                  >
                    Review & Decide
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Review Modal */}
      {selectedAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-xl rounded-xl border border-slate-800 bg-slate-950 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-400" />
                Human Authorization Review
              </h2>
              <button
                onClick={() => setSelectedAction(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs font-mono">
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-900 p-3">
                <div>Action: <span className="text-white font-bold">{selectedAction.action_type}</span></div>
                <div>Amount: <span className="text-amber-300 font-bold">${Number(selectedAction.payload?.amount || 0).toLocaleString()}</span></div>
                <div>Agent: <span className="text-slate-300">{selectedAction.agent_name || selectedAction.agent_id}</span></div>
                <div>System: <span className="text-slate-300">{selectedAction.target_system}</span></div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-slate-300">
                <span className="text-slate-500 block mb-1 uppercase font-sans text-[10px] font-semibold">Gateway Reason</span>
                "{selectedAction.gateway_reason}"
              </div>

              <div className="space-y-1 font-sans">
                <label className="text-slate-300 font-medium">Reviewer Justification / Comment</label>
                <textarea
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Provide audit justification for approving or rejecting this action..."
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 p-2.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedAction(null)}
                className="rounded-lg px-4 py-2 text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleReview(false)}
                  className="flex items-center gap-1.5 rounded-lg border border-red-700 bg-red-950/40 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-900/40 transition-colors"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject Action
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleReview(true)}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-semibold text-white shadow-lg transition-colors"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Authorize & Allow
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Decision History */}
      {historyActions.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <History className="h-4 w-4 text-slate-400" /> Review Audit History ({historyActions.length})
          </h3>

          <div className="space-y-2">
            {historyActions.map((act) => (
              <div key={act.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs font-mono flex items-center justify-between">
                <div>
                  <span className="font-bold text-white">{act.action_type}</span>
                  <span className="text-slate-400 ml-2">(${Number(act.payload?.amount || 0).toLocaleString()})</span>
                  <div className="text-slate-500 text-[11px] mt-0.5">
                    Reviewer: {act.reviewed_by || 'admin'} • Note: "{act.approval_comment || 'Approved'}"
                  </div>
                </div>

                <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                  act.approval_status === 'approved'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-red-500/20 text-red-300 border border-red-500/30'
                }`}>
                  {act.approval_status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

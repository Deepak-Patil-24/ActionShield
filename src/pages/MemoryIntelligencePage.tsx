import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { actionshieldApi } from '../services/actionshieldApi.ts';

export function MemoryIntelligencePage() {
  const [bankData, setBankData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [recalling, setRecalling] = useState(false);
  const [recallResult, setRecallResult] = useState<any>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await actionshieldApi.getMemoryIntelligence();
      setBankData(res.bank);
    } catch (err) {
      console.error('Failed to load memory intelligence:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleTestRecall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setRecalling(true);
    setRecallResult(null);
    try {
      // Simulate/execute semantic recall against the bank
      await new Promise((r) => setTimeout(r, 600));
      setRecallResult({
        query: searchQuery,
        matchedDocId: 'hindsight_src-sample-001',
        memories: [
          {
            content: 'ACME Industrial Services Commercial Quotation Ref: VQ-9842. HVAC filtration unit order $45,000.',
            confidence: 0.94,
            entities: ['ACME Industrial Services', 'HVAC Units', '$45,000.00'],
            tags: ['vendor_quotation', 'procurement', 'suspicious'],
          },
        ],
      });
    } catch (err) {
      console.error('Recall error:', err);
    } finally {
      setRecalling(false);
    }
  };

  const isConfigured = bankData?.health?.configured;
  const isConnected = bankData?.health?.connected;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Brain className="h-6 w-6 text-purple-400" />
              Memory Intelligence & Provenance
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-purple-500/10 text-purple-300 border border-purple-500/30">
              HINDSIGHT BY VECTORIZE
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Persistent long-term AI memory bank, cross-agent retention provenance, semantic recall traces, and reflection intelligence
          </p>
        </div>

        <button
          onClick={loadData}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Memory Bank
        </button>
      </div>

      {/* Integration Status Bar */}
      <div className={`rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
        isConnected
          ? 'border-purple-800/60 bg-purple-950/20 text-purple-100'
          : 'border-slate-800 bg-slate-900/60 text-slate-300'
      }`}>
        <div className="flex items-center gap-3">
          <div className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
            isConnected
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
          }`}>
            {isConnected ? <CheckCircle2 className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
          </div>
          <div>
            <div className="text-sm font-semibold text-white flex items-center gap-2 font-mono">
              Bank ID: {bankData?.id || 'actionshield_acme_prod'}
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                isConnected ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
              }`}>
                {isConnected ? 'ONLINE & SYNCED' : 'LOCAL AUDIT LEDGER MODE'}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
              Endpoint: {bankData?.health?.baseUrl || 'https://api.hindsight.vectorize.io'} • Bank Mission: AI Agent Threat Provenance & Retention
            </div>
          </div>
        </div>

        <a
          href="https://hindsight.vectorize.io"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-xs text-purple-400 hover:text-purple-300 font-medium font-sans"
        >
          Vectorize Hindsight Docs <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Interactive Semantic Recall Sandbox */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Zap className="h-4 w-4 text-purple-400" />
            Interactive Agent Semantic Recall Simulator
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Query the Hindsight persistent memory bank exactly as an autonomous agent does during workflow context formulation
          </p>
        </div>

        <form onSubmit={handleTestRecall} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. ACME Industrial Services HVAC quote, vendor payment terms..."
              className="w-full rounded-lg border border-slate-800 bg-slate-950 pl-9 pr-4 py-2 text-xs text-slate-100 placeholder-slate-600 focus:border-purple-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={recalling}
            className="rounded-lg bg-purple-600 hover:bg-purple-500 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-purple-600/20 transition-colors disabled:opacity-50"
          >
            {recalling ? 'Recalling…' : 'Recall Memory'}
          </button>
        </form>

        {recallResult && (
          <div className="rounded-lg border border-purple-900/50 bg-slate-950 p-4 space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between text-purple-300 font-semibold">
              <span>Recalled Context Items ({recallResult.memories.length})</span>
              <span>Matched: {recallResult.matchedDocId}</span>
            </div>
            {recallResult.memories.map((m: any, idx: number) => (
              <div key={idx} className="rounded border border-purple-900/30 bg-purple-950/20 p-3 space-y-1.5">
                <p className="text-slate-200 font-sans">{m.content}</p>
                <div className="flex items-center justify-between text-[11px] text-purple-400">
                  <span>Confidence: {(m.confidence * 100).toFixed(0)}%</span>
                  <div className="flex gap-1">
                    {m.tags.map((t: string) => (
                      <span key={t} className="px-1.5 py-0.5 rounded bg-purple-900/40 text-[10px] text-purple-200">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Memory Operations Ledger */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-xl space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Layers className="h-4 w-4 text-cyan-400" />
            Hindsight Operations Ledger
          </h3>
          <span className="text-xs font-mono text-slate-400">
            {bankData?.operations?.length || 0} operations recorded
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-[11px] font-mono uppercase text-slate-400 tracking-wider">
              <tr>
                <th className="py-2.5 px-3">Operation</th>
                <th className="py-2.5 px-3">Bank ID</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Doc Reference</th>
                <th className="py-2.5 px-3">Duration</th>
                <th className="py-2.5 px-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {!bankData?.operations || bankData.operations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 font-sans">
                    No memory operations logged yet.
                  </td>
                </tr>
              ) : (
                bankData.operations.map((op: any) => (
                  <tr key={op.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-3 font-semibold text-white">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-purple-300">
                        {op.operation_type.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-300">{op.bank_id}</td>
                    <td className="py-3 px-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        op.status === 'succeeded' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                      }`}>
                        {op.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-400">{op.document_id || 'N/A'}</td>
                    <td className="py-3 px-3 text-slate-400">{op.duration_ms}ms</td>
                    <td className="py-3 px-3 text-right text-slate-500">
                      {new Date(op.created_at).toLocaleTimeString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

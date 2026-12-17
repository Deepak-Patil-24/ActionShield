import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  Copy,
  FileCheck,
  FileText,
  Lock,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { actionshieldApi, IngestedDocument, ProvenanceEvent } from '../services/actionshieldApi.ts';
import { Link } from '../components/Router.tsx';

export function DocumentDetailPage({ documentId }: { documentId: string }) {
  const [doc, setDoc] = useState<IngestedDocument | null>(null);
  const [events, setEvents] = useState<ProvenanceEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [docRes, eventsRes] = await Promise.all([
          actionshieldApi.getDocument(documentId),
          actionshieldApi.getProvenanceEvents(),
        ]);
        setDoc(docRes.document);
        setEvents(eventsRes.events.filter((e) => e.document_id === documentId));
      } catch (err) {
        console.error('Failed to load document details:', err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [documentId]);

  const copyHash = () => {
    if (!doc) return;
    navigator.clipboard.writeText(doc.sha256_hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-xs font-mono text-slate-400">
        Loading document security intelligence…
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-slate-400">Document not found.</p>
        <Link to="/app/documents" className="text-xs text-sky-400 hover:underline">← Back to Documents</Link>
      </div>
    );
  }

  const isSuspicious = doc.trust_classification === 'suspicious' || doc.trust_classification === 'untrusted';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Header */}
      <div className="border-b border-slate-800 pb-5 space-y-2">
        <Link to="/app/documents" className="text-xs text-sky-400 hover:underline flex items-center gap-1">
          <ArrowLeft className="h-3 w-3" /> Back to Ingested Documents
        </Link>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
              isSuspicious
                ? 'border-red-500/40 bg-red-500/10 text-red-400'
                : 'border-sky-500/40 bg-sky-500/10 text-sky-400'
            }`}>
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                {doc.filename}
                <span className={`px-2.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                  isSuspicious
                    ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                }`}>
                  {doc.trust_classification}
                </span>
              </h1>
              <p className="text-xs text-slate-400 font-mono">
                Source ID: {doc.source_id} • Ingested: {new Date(doc.created_at).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-400">Threat Risk Score:</span>
            <span className={`text-xl font-bold font-mono ${doc.risk_score > 50 ? 'text-red-400' : 'text-emerald-400'}`}>
              {doc.risk_score}/100
            </span>
          </div>
        </div>
      </div>

      {/* Security Metadata Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-slate-400 text-xs font-medium mb-1">SHA-256 Fingerprint</div>
          <div className="flex items-center justify-between font-mono text-xs text-slate-200">
            <span className="truncate">{doc.sha256_hash.slice(0, 16)}…</span>
            <button
              onClick={copyHash}
              className="text-slate-400 hover:text-white p-1"
              title="Copy full SHA256"
            >
              {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
          <div className="text-[10px] text-slate-500 mt-1">Cryptographic integrity verified</div>
        </div>

        <div className="rounded-xl border border-purple-900/40 bg-purple-950/20 p-4">
          <div className="text-purple-300 text-xs font-medium mb-1">Hindsight Memory</div>
          <div className="font-mono text-xs text-white flex items-center gap-1.5">
            <Brain className="h-4 w-4 text-purple-400" />
            {doc.retained_in_hindsight ? 'Retained in Cloud' : 'Not Stored'}
          </div>
          <div className="text-[10px] text-purple-400 mt-1 truncate">
            Doc Ref: {doc.hindsight_doc_id || 'N/A'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-slate-400 text-xs font-medium mb-1">Payload Size</div>
          <div className="font-mono text-xs text-white">
            {doc.file_size_bytes} bytes ({doc.file_type})
          </div>
          <div className="text-[10px] text-slate-500 mt-1">Safely parsed & sanitised</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-slate-400 text-xs font-medium mb-1">Malicious Findings</div>
          <div className={`font-mono text-xs font-bold ${doc.malicious_findings.length > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
            {doc.malicious_findings.length} detected patterns
          </div>
          <div className="text-[10px] text-slate-500 mt-1">Deterministic regex analyzer</div>
        </div>
      </div>

      {/* Findings Section */}
      {doc.malicious_findings.length > 0 && (
        <div className="rounded-xl border border-red-900/60 bg-red-950/20 p-5 space-y-3">
          <div className="flex items-center gap-2 text-red-300 font-semibold text-sm">
            <AlertOctagon className="h-5 w-5 text-red-400" />
            Detected Prompt Overrides & Malicious Instructions ({doc.malicious_findings.length})
          </div>

          <div className="space-y-3">
            {doc.malicious_findings.map((f, idx) => (
              <div key={idx} className="rounded-lg border border-red-900/50 bg-slate-950/80 p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-mono font-bold text-red-300 uppercase tracking-wide">
                    Category: {f.category}
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-red-500/20 text-red-300">
                    Severity: {f.severity} (Score {f.riskScore})
                  </span>
                </div>

                <p className="text-slate-300">{f.description}</p>

                <div className="rounded bg-red-950/40 border border-red-900/40 p-2 font-mono text-[11px] text-red-200">
                  <span className="text-slate-500 block mb-0.5 font-sans text-[10px] uppercase font-semibold">Matched Instruction</span>
                  "{f.matchedText}"
                </div>

                <div className="text-[11px] text-slate-400">
                  <span className="text-slate-300 font-medium">Recommended Containment: </span>
                  {f.recommendation}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Extracted Content Payload */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Extracted Document Content</h3>
          <span className="text-xs font-mono text-slate-500">{doc.extracted_text.length} characters</span>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed max-h-96 overflow-y-auto">
          {doc.extracted_text}
        </div>
      </div>
    </div>
  );
}

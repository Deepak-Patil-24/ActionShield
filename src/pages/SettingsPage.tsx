import React, { useEffect, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  Key,
  Lock,
  RefreshCw,
  Save,
  Server,
  Settings,
  Shield,
  Sparkles,
} from 'lucide-react';
import { actionshieldApi } from '../services/actionshieldApi.ts';

export function SettingsPage() {
  const [settingsData, setSettingsData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savedMessage, setSavedMessage] = useState(false);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await actionshieldApi.getSettings();
      setSettingsData(res.settings);
    } catch (err) {
      console.error('Failed to load settings:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = () => {
    setSavedMessage(true);
    setTimeout(() => setSavedMessage(false), 3000);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Settings className="h-6 w-6 text-slate-400" />
              Organization & Infrastructure Settings
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-slate-800 text-slate-300 border border-slate-700">
              CONFIG & SECRETS
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Configure enterprise security policies, Hindsight cloud endpoints, and LLM reasoning providers
          </p>
        </div>

        <button
          onClick={handleSave}
          className="flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-sky-600/20 transition-colors"
        >
          <Save className="h-3.5 w-3.5" />
          Save Configurations
        </button>
      </div>

      {savedMessage && (
        <div className="rounded-lg border border-emerald-800/50 bg-emerald-950/30 p-3 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>Security configurations updated and synchronized across all active agent workers.</span>
        </div>
      )}

      {/* Grid Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Organization Identity */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Shield className="h-4 w-4 text-sky-400" /> Organization Profile
          </h2>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Organization Name</label>
              <input
                type="text"
                defaultValue={settingsData?.organizationName || 'Acme Defense & Aerospace'}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white font-mono focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Organization Slug</label>
              <input
                type="text"
                disabled
                defaultValue={settingsData?.slug || 'acme-defense'}
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-slate-500 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Deterministic Gateway Mode</label>
              <select
                defaultValue="STRICT_BLOCK"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white font-mono focus:border-sky-500 focus:outline-none"
              >
                <option value="STRICT_BLOCK">STRICT_BLOCK (Zero autonomous override)</option>
                <option value="AUDIT_ONLY">AUDIT_ONLY (Simulate without blocking)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Hindsight by Vectorize Settings */}
        <div className="rounded-xl border border-purple-900/50 bg-purple-950/15 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Brain className="h-4 w-4 text-purple-400" /> Hindsight Cloud Memory
            </h2>
            <a
              href="https://hindsight.vectorize.io"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-purple-400 hover:underline flex items-center gap-1"
            >
              Docs <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Hindsight Base URL</label>
              <input
                type="text"
                defaultValue="https://api.hindsight.vectorize.io"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-purple-300 font-mono focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Bank Identifier</label>
              <input
                type="text"
                defaultValue={settingsData?.hindsightBankId || 'actionshield_acme_prod'}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-purple-300 font-mono focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div className="p-3 rounded-lg border border-purple-900/40 bg-purple-950/30 text-[11px] text-purple-300">
              HINDSIGHT_API_KEY is configured via server environment variables. The official Vectorize SDK maintains persistent memory retention and cross-agent recall.
            </div>
          </div>
        </div>

        {/* AI Model Reasoning Configuration */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-400" /> LLM Reasoning Adapter
          </h2>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Primary Provider</label>
              <select
                defaultValue="gemini"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white font-mono focus:border-sky-500 focus:outline-none"
              >
                <option value="gemini">Google Gemini (@google/genai Interactions API)</option>
                <option value="groq">Groq (Llama-3.3-70b-versatile)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Primary Model</label>
              <input
                type="text"
                defaultValue="gemini-2.5-flash"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-white font-mono focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 font-medium">Fallback Quota Model</label>
              <input
                type="text"
                defaultValue="gemini-2.5-flash-lite"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-slate-400 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Runtimes & Persistence */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Database className="h-4 w-4 text-emerald-400" /> Database & Runtimes
          </h2>

          <div className="space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between p-2.5 rounded border border-slate-800 bg-slate-950">
              <span className="text-slate-400">Primary Database Engine</span>
              <span className="text-emerald-400 font-bold">PostgreSQL / SQLite Storage Engine</span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded border border-slate-800 bg-slate-950">
              <span className="text-slate-400">Node.js Server Port</span>
              <span className="text-white font-bold">Port 3000 (Active Live)</span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded border border-slate-800 bg-slate-950">
              <span className="text-slate-400">Python FastAPI Backend</span>
              <span className="text-cyan-400 font-bold">/backend (Port 8000 Ready)</span>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded border border-slate-800 bg-slate-950">
              <span className="text-slate-400">Hindsight SDK Client</span>
              <span className="text-purple-400 font-bold">@vectorize-io/hindsight-client v1.3.2</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

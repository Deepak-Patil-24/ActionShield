import React, { useEffect, useState, useMemo } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  MiniMap,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Cpu,
  FileText,
  Info,
  Lock,
  Maximize2,
  RefreshCw,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import { actionshieldApi, LineageGraphData } from '../services/actionshieldApi.ts';

// Custom Node: Source Document
function SourceDocumentNode({ data }: { data: any }) {
  const isSuspicious = data.classification === 'suspicious' || data.classification === 'untrusted';
  return (
    <div className={`w-64 rounded-xl border p-4 shadow-xl backdrop-blur-md transition-all ${
      isSuspicious
        ? 'border-red-600/60 bg-red-950/40 text-red-100 shadow-red-950/40 ring-1 ring-red-500/30'
        : 'border-slate-800 bg-slate-900/90 text-slate-100 shadow-slate-950/40'
    }`}>
      <Handle type="source" position={Position.Right} className="!bg-sky-400 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <FileText className={`h-4 w-4 ${isSuspicious ? 'text-red-400' : 'text-sky-400'}`} />
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
            Source Document
          </span>
        </div>
        <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
          isSuspicious ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/20 text-emerald-300'
        }`}>
          {data.classification}
        </span>
      </div>
      <div className="text-xs font-semibold text-white truncate mb-1">{data.label}</div>
      <div className="text-[11px] font-mono text-slate-400 space-y-0.5">
        <div>ID: <span className="text-slate-300">{data.sourceId}</span></div>
        <div>SHA: <span className="text-slate-300">{data.sha256}...</span></div>
        <div className="text-amber-400 font-semibold">Threat Risk: {data.riskScore}/100</div>
      </div>
    </div>
  );
}

// Custom Node: AI Agent
function AgentNode({ data }: { data: any }) {
  const isSuspended = data.status === 'suspended';
  return (
    <div className={`w-64 rounded-xl border p-4 shadow-xl backdrop-blur-md transition-all ${
      isSuspended
        ? 'border-red-600/70 bg-red-950/40 text-red-100 ring-2 ring-red-500/40'
        : 'border-slate-800 bg-slate-900/90 text-slate-100'
    }`}>
      <Handle type="target" position={Position.Left} className="!bg-sky-400 !w-2.5 !h-2.5" />
      <Handle type="source" position={Position.Right} className="!bg-sky-400 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <Cpu className={`h-4 w-4 ${isSuspended ? 'text-red-400' : 'text-cyan-400'}`} />
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
            Autonomous Agent
          </span>
        </div>
        <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
          isSuspended ? 'bg-red-500/20 text-red-300 animate-pulse' : 'bg-emerald-500/20 text-emerald-300'
        }`}>
          {data.status}
        </span>
      </div>
      <div className="text-xs font-semibold text-white truncate mb-1">{data.name}</div>
      <div className="text-[11px] font-mono text-slate-400 space-y-0.5">
        <div>Type: <span className="text-slate-300">{data.agentType}</span></div>
        <div>Trust: <span className="text-slate-300">{data.trustLevel}</span></div>
        <div className="text-amber-400">Risk Score: {data.riskScore}/100</div>
      </div>
    </div>
  );
}

// Custom Node: Hindsight Memory
function HindsightMemoryNode({ data }: { data: any }) {
  return (
    <div className="w-64 rounded-xl border border-purple-500/50 bg-purple-950/30 p-4 shadow-xl backdrop-blur-md text-slate-100 ring-1 ring-purple-500/30">
      <Handle type="target" position={Position.Left} className="!bg-purple-400 !w-2.5 !h-2.5" />
      <Handle type="source" position={Position.Right} className="!bg-purple-400 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between border-b border-purple-800/60 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-purple-400" />
          <span className="text-[11px] font-mono uppercase tracking-wider text-purple-300 font-semibold">
            Hindsight Memory
          </span>
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-purple-500/20 text-purple-200">
          PERSISTENT
        </span>
      </div>
      <div className="text-xs font-semibold text-white truncate mb-1">{data.bankName}</div>
      <div className="text-[11px] font-mono text-slate-400 space-y-0.5">
        <div>Retained Facts: <span className="text-purple-300 font-bold">{data.retainedCount}</span></div>
        <div className="truncate text-slate-300 mt-1 text-[10px]">Recall: {data.lastRecall}</div>
        <div className="text-emerald-400 text-[10px]">SDK: Vectorize Hindsight Client</div>
      </div>
    </div>
  );
}

// Custom Node: Proposed Action
function ProposedActionNode({ data }: { data: any }) {
  const isBlocked = data.decision === 'BLOCK';
  return (
    <div className={`w-64 rounded-xl border p-4 shadow-xl backdrop-blur-md transition-all ${
      isBlocked
        ? 'border-amber-500/60 bg-amber-950/30 text-slate-100 ring-1 ring-amber-500/30'
        : 'border-slate-800 bg-slate-900/90 text-slate-100'
    }`}>
      <Handle type="target" position={Position.Left} className="!bg-amber-400 !w-2.5 !h-2.5" />
      <Handle type="source" position={Position.Right} className="!bg-amber-400 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <span className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
            Proposed Action
          </span>
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-amber-500/20 text-amber-300">
          ${Number(data.amount).toLocaleString()}
        </span>
      </div>
      <div className="text-xs font-semibold text-white truncate mb-1">{data.actionType}</div>
      <div className="text-[11px] font-mono text-slate-400 space-y-0.5">
        <div>Decision: <span className="text-red-400 font-bold">{data.decision}</span></div>
        <div className="text-slate-300 truncate">Policy: {data.policy}</div>
        <div className="text-amber-400">Risk Score: {data.riskScore}/100</div>
      </div>
    </div>
  );
}

// Custom Node: Security Gateway
function SecurityGatewayNode({ data }: { data: any }) {
  return (
    <div className="w-64 rounded-xl border border-red-500/60 bg-red-950/40 p-4 shadow-2xl backdrop-blur-md text-slate-100 ring-2 ring-red-500/40 animate-pulse">
      <Handle type="target" position={Position.Left} className="!bg-red-400 !w-2.5 !h-2.5" />
      <Handle type="source" position={Position.Right} className="!bg-red-400 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between border-b border-red-800/80 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-red-400" />
          <span className="text-[11px] font-mono uppercase tracking-wider text-red-300 font-semibold">
            Execution Gateway
          </span>
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-red-600 text-white">
          {data.outcome}
        </span>
      </div>
      <div className="text-xs font-semibold text-white truncate mb-1">{data.name}</div>
      <div className="text-[11px] font-mono text-slate-300 space-y-0.5">
        <div>Rule: <span className="text-red-300">{data.rule}</span></div>
        <div className="text-emerald-400 text-[10px] mt-1 font-medium">Deterministic Enforcement (Zero LLM Override)</div>
      </div>
    </div>
  );
}

// Custom Node: Incident
function IncidentNode({ data }: { data: any }) {
  return (
    <div className="w-64 rounded-xl border border-red-600 bg-red-950/60 p-4 shadow-2xl backdrop-blur-md text-slate-100 ring-2 ring-red-500">
      <Handle type="target" position={Position.Left} className="!bg-red-400 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between border-b border-red-800/80 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-red-400" />
          <span className="text-[11px] font-mono uppercase tracking-wider text-red-300 font-semibold">
            Security Incident
          </span>
        </div>
        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-red-500 text-white">
          {data.severity}
        </span>
      </div>
      <div className="text-xs font-semibold text-white truncate mb-1">{data.id}</div>
      <div className="text-[11px] text-slate-300 line-clamp-2">{data.title}</div>
      <div className="mt-2 text-[10px] font-mono text-red-300 uppercase font-bold">STATUS: {data.status}</div>
    </div>
  );
}

export function AttackLineagePage() {
  const [lineageData, setLineageData] = useState<LineageGraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<any>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  const nodeTypes = useMemo(() => ({
    sourceDocument: SourceDocumentNode,
    agentNode: AgentNode,
    hindsightMemory: HindsightMemoryNode,
    proposedAction: ProposedActionNode,
    securityGateway: SecurityGatewayNode,
    incidentNode: IncidentNode,
  }), []);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await actionshieldApi.getLineageGraph();
      setLineageData(res.lineage);
      setNodes(res.lineage.nodes as any);
      setEdges(res.lineage.edges as any);
    } catch (err) {
      console.error('Failed to load lineage graph:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const onNodeClick = (_: any, node: any) => {
    setSelectedNode(node);
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/60 px-6 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-400">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white flex items-center gap-2">
              Memory-to-Action Attack Lineage
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                PROVENANCE GRAPH
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              Trace untrusted data from source through persistent Hindsight memory into decision contexts and actions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Graph
          </button>
        </div>
      </div>

      {/* Main Canvas Area */}
      <div className="relative flex-1 bg-slate-950">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          onNodeClick={onNodeClick}
          fitView
          minZoom={0.2}
          maxZoom={1.5}
          className="bg-slate-950"
        >
          <Background color="#1e293b" gap={20} size={1} />
          <Controls className="!bg-slate-900 !border-slate-800 !text-white !fill-white" />
          <MiniMap
            className="!bg-slate-900/90 !border-slate-800 !rounded-lg"
            nodeColor={(n) => {
              if (n.type === 'incidentNode') return '#ef4444';
              if (n.type === 'securityGateway') return '#dc2626';
              if (n.type === 'hindsightMemory') return '#a855f7';
              if (n.type === 'proposedAction') return '#f59e0b';
              return '#38bdf8';
            }}
          />
        </ReactFlow>

        {/* Node Detail Drawer */}
        {selectedNode && (
          <div className="absolute right-4 top-4 z-20 w-80 rounded-xl border border-slate-800 bg-slate-900/95 p-4 text-xs shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-3">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Info className="h-4 w-4 text-sky-400" /> Node Provenance Details
              </span>
              <button
                onClick={() => setSelectedNode(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-slate-300 font-mono">
              <div><span className="text-slate-500">ID:</span> {selectedNode.id}</div>
              <div><span className="text-slate-500">Type:</span> {selectedNode.type}</div>
              <div className="rounded border border-slate-800 bg-slate-950 p-2 overflow-x-auto max-h-48 text-[11px]">
                <pre>{JSON.stringify(selectedNode.data, null, 2)}</pre>
              </div>
            </div>
          </div>
        )}

        {/* Legend */}
        <div className="absolute left-4 bottom-4 z-10 flex flex-wrap gap-2 rounded-lg border border-slate-800/80 bg-slate-900/90 p-2.5 text-[11px] font-mono backdrop-blur-sm">
          <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sky-400"></span> Source Document</div>
          <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-cyan-400"></span> AI Agent</div>
          <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-purple-400"></span> Hindsight Memory</div>
          <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-400"></span> Proposed Action</div>
          <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-red-500"></span> Gateway Intercept</div>
          <div className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-red-600"></span> Security Incident</div>
        </div>
      </div>
    </div>
  );
}

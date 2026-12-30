import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { ReactFlow, Background, Controls, MarkerType } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Network, Search, ArrowRight, FileCode2, Folder, LayoutList, Share2 } from 'lucide-react';
import { AstCustomNode } from './AstCustomNode';
import { AstNodeDrawer } from './AstNodeDrawer';

const nodeTypes = { astNode: AstCustomNode };

const LAYER_LABELS = {
  entry: { label: 'App Entry', color: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30' },
  routes: { label: 'API Routes', color: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30' },
  middlewares: { label: 'Middleware', color: 'text-amber-300 bg-amber-500/15 border-amber-500/30' },
  controllers: { label: 'Controllers', color: 'text-sky-300 bg-sky-500/15 border-sky-500/30' },
  services: { label: 'Services', color: 'text-purple-300 bg-purple-500/15 border-purple-500/30' },
  models: { label: 'Database Models', color: 'text-rose-300 bg-rose-500/15 border-rose-500/30' },
  shared: { label: 'Helpers / Config', color: 'text-zinc-300 bg-zinc-800 border-zinc-700' },
};

const getTopFolder = (filePath = '') => {
  const parts = String(filePath).replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length > 1 ? parts[0] : 'root';
};

export const View2AstGraph = ({ nodesData = [], edgesData = [] }) => {
  const [viewMode, setViewMode] = useState('explorer'); // 'explorer' | 'graph'
  const [selectedNodeId, setSelectedNodeId] = useState(nodesData?.[0]?.id || '');
  const [folderFilter, setFolderFilter] = useState('ALL');
  const [layerFilter, setLayerFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const folders = useMemo(() => {
    const set = new Set((nodesData || []).map((n) => getTopFolder(n.filePath)));
    return [...set].sort();
  }, [nodesData]);

  const filteredNodes = useMemo(() => {
    return (nodesData || []).filter((n) => {
      if (folderFilter !== 'ALL' && getTopFolder(n.filePath) !== folderFilter) return false;
      if (layerFilter !== 'ALL' && n.layer !== layerFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${n.label || ''} ${n.filePath || ''} ${(n.routes || []).map((r) => `${r.method} ${r.path}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [nodesData, folderFilter, layerFilter, search]);

  useEffect(() => {
    if (filteredNodes.length > 0 && !filteredNodes.some((n) => n.id === selectedNodeId)) {
      const preferred = filteredNodes.find((n) => n.layer === 'routes') || filteredNodes[0];
      setSelectedNodeId(preferred.id);
    }
  }, [filteredNodes, selectedNodeId]);

  const selectedNode = useMemo(
    () => (nodesData || []).find((n) => n.id === selectedNodeId) || filteredNodes[0] || null,
    [nodesData, filteredNodes, selectedNodeId]
  );

  const nodeById = useMemo(() => {
    const m = new Map();
    for (const n of nodesData || []) m.set(n.id, n);
    return m;
  }, [nodesData]);

  // Direct incoming ("Called By") and outgoing ("Uses") neighbors of selected file
  const { incomingNodes, outgoingNodes, focusNeighborIds } = useMemo(() => {
    if (!selectedNode) return { incomingNodes: [], outgoingNodes: [], focusNeighborIds: new Set() };
    const inc = [];
    const out = [];
    const ids = new Set([selectedNode.id]);
    for (const e of edgesData || []) {
      if (e.target === selectedNode.id && nodeById.has(e.source)) {
        inc.push(nodeById.get(e.source));
        ids.add(e.source);
      }
      if (e.source === selectedNode.id && nodeById.has(e.target)) {
        out.push(nodeById.get(e.target));
        ids.add(e.target);
      }
    }
    return { incomingNodes: inc, outgoingNodes: out, focusNeighborIds: ids };
  }, [selectedNode, edgesData, nodeById]);

  // React Flow Graph nodes/edges with Focus Highlighting (dims unrelated spaghetti)
  const flowNodes = useMemo(() => {
    const layerX = {
      entry: 40, routes: 320, middlewares: 600, controllers: 880, services: 1160, models: 1440, shared: 1720,
    };
    const counters = {};
    return filteredNodes.map((node) => {
      const idx = counters[node.layer] || 0;
      counters[node.layer] = idx + 1;
      const inFocus = !selectedNode || focusNeighborIds.has(node.id);
      return {
        id: node.id,
        type: 'astNode',
        position: { x: layerX[node.layer] ?? 320, y: 40 + idx * 130 },
        data: node,
        selected: node.id === selectedNode?.id,
        style: { opacity: inFocus ? 1 : 0.18, transition: 'opacity 0.2s' },
      };
    });
  }, [filteredNodes, selectedNode, focusNeighborIds]);

  const flowEdges = useMemo(() => {
    const visibleIds = new Set(filteredNodes.map((n) => n.id));
    return (edgesData || [])
      .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
      .map((e, idx) => {
        const connected = selectedNode && (e.source === selectedNode.id || e.target === selectedNode.id);
        return {
          id: e.id || `edge-${idx}`,
          source: e.source,
          target: e.target,
          animated: Boolean(connected),
          style: {
            stroke: connected ? '#818CF8' : '#3F3F46',
            strokeWidth: connected ? 2.2 : 1,
            opacity: !selectedNode || connected ? 0.95 : 0.12,
          },
          markerEnd: { type: MarkerType.ArrowClosed, color: connected ? '#818CF8' : '#3F3F46' },
        };
      });
  }, [edgesData, filteredNodes, selectedNode]);

  const onNodeClick = useCallback((_event, node) => setSelectedNodeId(node.id), []);

  const routesCount = (nodesData || []).reduce((s, n) => s + (n.routes?.length || 0), 0);

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Friendly Header & Controls */}
      <div className="border-b border-zinc-800 bg-zinc-950 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-zinc-100 flex items-center space-x-2">
            <Network size={15} className="text-indigo-400" />
            <span>Code Map</span>
            <span className="text-xs font-normal text-zinc-400">
              ({nodesData.length} files · {routesCount} API endpoints)
            </span>
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Pick any file to see what calls it, what endpoints it defines, and which files it depends on.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search file or /api/route..."
              className="bg-zinc-900 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 w-48 focus:outline-none focus:border-zinc-600"
            />
          </div>

          {/* Folder filter (great for monorepos like Project-IMS!) */}
          {folders.length > 1 && (
            <select
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600 cursor-pointer"
            >
              <option value="ALL">All folders ({nodesData.length})</option>
              {folders.map((f) => (
                <option key={f} value={f}>
                  Folder: {f}
                </option>
              ))}
            </select>
          )}

          {/* Layer filter */}
          <select
            value={layerFilter}
            onChange={(e) => setLayerFilter(e.target.value)}
            className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600 cursor-pointer"
          >
            <option value="ALL">All file types</option>
            {Object.entries(LAYER_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          {/* Clean View Toggle */}
          <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('explorer')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center space-x-1 font-medium transition-colors ${
                viewMode === 'explorer' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LayoutList size={12} />
              <span>Simple View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('graph')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center space-x-1 font-medium transition-colors ${
                viewMode === 'graph' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Share2 size={12} />
              <span>Graph</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {nodesData.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
          No scanned files yet. Open Repos and click Scan on your repository.
        </div>
      ) : viewMode === 'explorer' ? (
        <div className="flex-1 flex overflow-hidden">
          {/* Left: Clean Scrollable File List */}
          <div className="w-80 border-r border-zinc-800 bg-zinc-950 overflow-y-auto divide-y divide-zinc-800/60 shrink-0">
            {filteredNodes.map((n) => {
              const meta = LAYER_LABELS[n.layer] || LAYER_LABELS.shared;
              const isSelected = selectedNode?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedNodeId(n.id)}
                  className={`w-full text-left px-4 py-3 transition-colors ${
                    isSelected ? 'bg-zinc-800/70' : 'hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-100 truncate">{n.label}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border shrink-0 ${meta.color}`}>
                      {meta.label}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                    {n.filePath}
                  </div>
                  {(n.routes?.length || 0) > 0 && (
                    <div className="text-[10px] text-emerald-400 mt-1">
                      {n.routes.length} API endpoint{n.routes.length > 1 ? 's' : ''}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right: Crystal-Clear Connection Flow for the Selected File */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-zinc-950">
            {selectedNode && (
              <>
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center space-x-2">
                      <FileCode2 size={16} className="text-indigo-400" />
                      <h2 className="text-base font-bold text-zinc-100">{selectedNode.label}</h2>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full border ${(LAYER_LABELS[selectedNode.layer] || LAYER_LABELS.shared).color}`}>
                        {(LAYER_LABELS[selectedNode.layer] || LAYER_LABELS.shared).label}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-zinc-400 mt-1">{selectedNode.filePath}</p>
                  </div>
                  <div className="flex items-center space-x-3 text-xs text-zinc-400">
                    <span>{selectedNode.lines || 0} lines</span>
                    <span>·</span>
                    <span>{incomingNodes.length} incoming</span>
                    <span>·</span>
                    <span>{outgoingNodes.length} outgoing</span>
                  </div>
                </div>

                {/* Visual 3-Column Dependency Chain */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                  {/* Column 1: Called By */}
                  <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-zinc-200 flex items-center justify-between">
                      <span>Called By (Imports This)</span>
                      <span className="text-zinc-500">{incomingNodes.length}</span>
                    </div>
                    {incomingNodes.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-3">Top-level entry file (no other files import this).</p>
                    ) : (
                      incomingNodes.map((inc) => (
                        <button
                          key={inc.id}
                          type="button"
                          onClick={() => setSelectedNodeId(inc.id)}
                          className="w-full text-left p-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 transition-colors"
                        >
                          <div className="text-xs font-medium text-zinc-200 truncate">{inc.label}</div>
                          <div className="text-[10px] font-mono text-zinc-500 truncate">{inc.filePath}</div>
                        </button>
                      ))
                    )}
                  </div>

                  {/* Column 2: Selected File API Endpoints & Env Vars */}
                  <div className="bg-indigo-950/20 border border-indigo-500/30 rounded-xl p-4 space-y-3">
                    <div className="text-xs font-semibold text-indigo-300 flex items-center space-x-1.5">
                      <Folder size={13} />
                      <span>Inside This File</span>
                    </div>

                    {(selectedNode.routes?.length || 0) > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-[11px] text-zinc-400">API Endpoints Defined:</div>
                        {selectedNode.routes.map((r, i) => (
                          <div key={i} className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-[11px] flex items-center space-x-2">
                            <span className="text-emerald-400 font-bold shrink-0">{r.method}</span>
                            <span className="text-zinc-200 truncate">{r.path}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-zinc-400">
                        No direct HTTP endpoints here — this file handles logic, middleware, or database models.
                      </p>
                    )}

                    {(selectedNode.exports?.length || 0) > 0 && (
                      <div className="space-y-1">
                        <div className="text-[11px] text-zinc-400">Exported Functions:</div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedNode.exports.slice(0, 8).map((fn) => (
                            <span key={fn} className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-[10px] text-zinc-300">
                              {fn}()
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Column 3: Uses / Calls */}
                  <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-zinc-200 flex items-center justify-between">
                      <span>Uses (Depends On)</span>
                      <span className="text-zinc-500">{outgoingNodes.length}</span>
                    </div>
                    {outgoingNodes.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-3">Does not import any other local backend files.</p>
                    ) : (
                      outgoingNodes.map((out) => (
                        <button
                          key={out.id}
                          type="button"
                          onClick={() => setSelectedNodeId(out.id)}
                          className="w-full text-left p-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-200 truncate">{out.label}</div>
                            <div className="text-[10px] font-mono text-zinc-500 truncate">{out.filePath}</div>
                          </div>
                          <ArrowRight size={12} className="text-zinc-500 shrink-0" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden relative">
          <div className="flex-1 h-full bg-zinc-950 relative">
            <div className="absolute top-3 left-3 z-10 bg-zinc-900/95 border border-zinc-800 px-3 py-1.5 rounded-lg text-[11px] text-zinc-300 pointer-events-none">
              Click any box to highlight only its direct connections (unrelated lines fade out).
            </div>
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              onNodeClick={onNodeClick}
              fitView
              fitViewOptions={{ padding: 0.18 }}
              minZoom={0.25}
              maxZoom={1.5}
              proOptions={{ hideAttribution: true }}
            >
              <Background color="#27272A" gap={20} size={1} />
              <Controls className="!bg-zinc-900 !border-zinc-800 !fill-zinc-300" />
            </ReactFlow>
          </div>
          <AstNodeDrawer node={selectedNode} />
        </div>
      )}
    </div>
  );
};

import '@xyflow/react/dist/style.css';
import { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import { AlertTriangle, FlaskConical, GitFork, Maximize2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/StatePanels';
import {
  useDependenciesQuery,
  useGraphImpactQuery,
  useGraphQuery,
  useServicesQuery,
  useSimulateRetirementMutation,
} from '../hooks/useSunsetOpsQueries';
import { extractApiErrorMessage } from '../lib/sunsetopsApi';
import type { ReactFlowNodeData, RetirementSimulationResponse } from '../types/api';

function getNodeVisualStyle(data: ReactFlowNodeData, isSelected: boolean) {
  if (data.nodeKind === 'unknown_consumer' || !data.isRegistered) {
    return {
      border: '2px dashed #fb7185',
      background: '#1f1221',
      color: '#fecdd3',
      boxShadow: isSelected ? '0 0 0 2px #f43f5e' : undefined,
    };
  }

  switch (data.impactRole) {
    case 'target':
      return {
        border: '2px solid #f97316',
        background: '#2a160c',
        color: '#ffedd5',
        boxShadow: isSelected ? '0 0 0 2px #fb923c' : undefined,
      };
    case 'direct':
      return {
        border: '2px solid #f43f5e',
        background: '#281119',
        color: '#ffe4e6',
        boxShadow: isSelected ? '0 0 0 2px #fb7185' : undefined,
      };
    case 'indirect':
      return {
        border: '2px solid #f59e0b',
        background: '#261c0b',
        color: '#fef3c7',
        boxShadow: isSelected ? '0 0 0 2px #fbbf24' : undefined,
      };
    default:
      return {
        border: isSelected ? '2px solid #38bdf8' : '1px solid #334155',
        background: '#0f172a',
        color: '#e2e8f0',
      };
  }
}

function DependencyMapInner() {
  const { fitView } = useReactFlow();
  const [targetServiceId, setTargetServiceId] = useState<string>('');
  const [inspectedNode, setInspectedNode] = useState<ReactFlowNodeData | null>(null);
  const [excludedEdges, setExcludedEdges] = useState<
    Array<{ serviceId: string; dependencyId: string }>
  >([]);
  const [simulationResult, setSimulationResult] = useState<RetirementSimulationResponse | null>(
    null,
  );

  const { data: services = [] } = useServicesQuery();
  const { data: declaredDependencies = [] } = useDependenciesQuery();
  const graphQuery = useGraphQuery();
  const impactQuery = useGraphImpactQuery(targetServiceId || null);
  const simulateMutation = useSimulateRetirementMutation();

  const activeData =
    simulationResult && simulationResult.targetServiceId === targetServiceId
      ? simulationResult
      : targetServiceId && impactQuery.data
        ? impactQuery.data
        : graphQuery.data;
  const isLoading = graphQuery.isLoading || (Boolean(targetServiceId) && impactQuery.isLoading);
  const error = simulateMutation.error || impactQuery.error || graphQuery.error;

  const relevantDirectEdges = useMemo(
    () => declaredDependencies.filter((d) => d.dependencyId === targetServiceId),
    [declaredDependencies, targetServiceId],
  );

  const toggleExcludedEdge = (serviceId: string, dependencyId: string) => {
    setExcludedEdges((prev) => {
      const exists = prev.some((e) => e.serviceId === serviceId && e.dependencyId === dependencyId);
      if (exists) {
        return prev.filter((e) => !(e.serviceId === serviceId && e.dependencyId === dependencyId));
      }
      return [...prev, { serviceId, dependencyId }];
    });
  };

  const handleRunSimulation = async () => {
    if (!targetServiceId) return;
    const res = await simulateMutation.mutateAsync({
      serviceId: targetServiceId,
      excludeEdges: excludedEdges,
    });
    setSimulationResult(res);
  };

  const { rfNodes, rfEdges } = useMemo(() => {
    if (!activeData) {
      return { rfNodes: [] as Node[], rfEdges: [] as Edge[] };
    }

    const rfNodes: Node[] = activeData.reactFlow.nodes.map((node) => ({
      id: node.id,
      position: node.position,
      data: {
        ...node.data,
        label: (
          <div className="text-left">
            <div className="text-xs font-semibold leading-tight">{node.data.label}</div>
            <div className="mt-0.5 font-mono text-[10px] opacity-80">{node.data.serviceId}</div>
            {!node.data.isRegistered ? (
              <div className="mt-1 inline-block rounded bg-rose-500/20 px-1 py-0.5 text-[9px] font-semibold uppercase text-rose-200">
                Unknown Consumer
              </div>
            ) : node.data.impactRole !== 'neutral' ? (
              <div className="mt-1 inline-block rounded bg-slate-950/60 px-1.5 py-0.5 text-[9px] font-semibold uppercase">
                {node.data.impactRole}
                {node.data.distance !== null && node.data.distance > 0
                  ? ` · d=${node.data.distance}`
                  : ''}
              </div>
            ) : null}
          </div>
        ),
        rawNodeData: node.data,
      },
      style: {
        ...getNodeVisualStyle(node.data, inspectedNode?.serviceId === node.data.serviceId),
        borderRadius: '10px',
        padding: '10px 12px',
        width: 195,
      },
    }));

    const rfEdges: Edge[] = activeData.reactFlow.edges.map((edge) => {
      const kind = edge.data.edgeKind ?? 'declared';
      const stroke =
        kind === 'observed'
          ? '#38bdf8'
          : edge.data.isOnImpactPath
            ? '#f43f5e'
            : kind === 'declared_and_observed'
              ? '#10b981'
              : '#64748b';

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label,
        animated: edge.animated || kind === 'observed',
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        style: {
          stroke,
          strokeWidth: edge.data.isOnImpactPath ? 2.2 : 1.5,
          strokeDasharray: kind === 'observed' ? '5 4' : undefined,
        },
        labelStyle: { fill: '#cbd5e1', fontSize: 10 },
        labelBgStyle: { fill: '#0f172a', fillOpacity: 0.85 },
      };
    });

    return { rfNodes, rfEdges };
  }, [activeData, inspectedNode]);

  return (
    <div className="space-y-5">
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Dependency Map</h1>
          <p className="mt-1 text-sm text-slate-400">
            Interactive declared &amp; observed runtime dependency graph. Select a service to
            highlight removal impact.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="graph-target-select" className="sr-only">
            Select service to analyze impact
          </label>
          <select
            id="graph-target-select"
            value={targetServiceId}
            onChange={(e) => {
              setTargetServiceId(e.target.value);
              setInspectedNode(null);
              setExcludedEdges([]);
              setSimulationResult(null);
            }}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
          >
            <option value="">All Services (Neutral View)</option>
            {services.map((s) => (
              <option key={s.serviceId} value={s.serviceId}>
                Analyze removal: {s.serviceId}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!targetServiceId || simulateMutation.isPending}
            onClick={() => void handleRunSimulation()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sunset-500/40 bg-sunset-500/15 px-3 py-2 text-sm font-medium text-sunset-100 hover:bg-sunset-500/25 disabled:opacity-50"
          >
            <FlaskConical className="h-4 w-4 text-sunset-500" />
            <span>{simulateMutation.isPending ? 'Simulating...' : 'Simulate Retirement'}</span>
          </button>

          <button
            type="button"
            onClick={() => void fitView({ padding: 0.2, duration: 300 })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
          >
            <Maximize2 className="h-4 w-4" />
            <span>Fit View</span>
          </button>
        </div>
      </section>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-2.5 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border-2 border-sunset-500 bg-sunset-500/20" />
          Target
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border-2 border-rose-500 bg-rose-500/20" />
          Direct Dependent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border-2 border-amber-500 bg-amber-500/20" />
          Indirect Dependent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border-2 border-dashed border-rose-400 bg-rose-950" />
          Unknown Consumer
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-slate-400" />
          Declared Edge
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-sky-400" />
          Observed Edge
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-emerald-500" />
          Declared + Observed
        </span>
      </div>

      {isLoading ? <LoadingState label="Building dependency graph..." /> : null}
      {error ? <ErrorBanner message={extractApiErrorMessage(error)} /> : null}

      {!isLoading && activeData && rfNodes.length === 0 ? (
        <EmptyState
          title="Dependency graph is empty"
          description="Register services and dependencies or load the sample project from the Overview dashboard."
        />
      ) : null}

      {!isLoading && activeData && rfNodes.length > 0 ? (
        <>
          {targetServiceId ? (
            <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <FlaskConical className="h-4 w-4 text-sunset-500" />
                  <span>Non-Destructive Retirement Simulation ({targetServiceId})</span>
                </div>
                {simulationResult && simulationResult.targetServiceId === targetServiceId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSimulationResult(null);
                      setExcludedEdges([]);
                    }}
                    className="text-slate-400 hover:text-white underline"
                  >
                    Reset Simulation
                  </button>
                ) : null}
              </div>

              {relevantDirectEdges.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-400">What-if exclude direct edges:</span>
                  {relevantDirectEdges.map((edge) => {
                    const checked = excludedEdges.some(
                      (ex) =>
                        ex.serviceId === edge.serviceId && ex.dependencyId === edge.dependencyId,
                    );
                    return (
                      <label
                        key={`${edge.serviceId}->${edge.dependencyId}`}
                        className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExcludedEdge(edge.serviceId, edge.dependencyId)}
                        />
                        <span className="font-mono">
                          {edge.serviceId} &rarr; {edge.dependencyId}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="text-slate-400">
                  No direct declared edges point to {targetServiceId}. Click &ldquo;Simulate
                  Retirement&rdquo; to preview potential impact without modifying data.
                </p>
              )}

              {simulationResult && simulationResult.targetServiceId === targetServiceId ? (
                <div className="rounded-lg border border-sky-500/30 bg-sky-950/30 p-3 text-sky-100 space-y-1">
                  <p className="font-semibold">
                    Simulation Preview · Direct: {simulationResult.directDependents.length} ·
                    Indirect: {simulationResult.indirectDependents.length} · Unaffected:{' '}
                    {simulationResult.unaffectedRegisteredServices.length}
                  </p>
                  <p className="text-sky-200/80">{simulationResult.simulationDisclaimer}</p>
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
            <div className="lg:col-span-3 h-[520px] rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
              <ReactFlow
                nodes={rfNodes}
                edges={rfEdges}
                fitView
                onNodeClick={(_event, node) => {
                  const raw = (node.data as { rawNodeData?: ReactFlowNodeData }).rawNodeData;
                  if (raw) {
                    setInspectedNode(raw);
                  }
                }}
              >
                <Background color="#1e293b" gap={18} />
                <Controls />
                <MiniMap
                  nodeColor="#334155"
                  maskColor="rgba(2, 6, 23, 0.75)"
                  style={{ backgroundColor: '#0f172a' }}
                />
              </ReactFlow>
            </div>

            <aside className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <GitFork className="h-4 w-4 text-sunset-500" />
                  <span>Inspector</span>
                </h2>
                {inspectedNode ? (
                  <button
                    type="button"
                    onClick={() => setInspectedNode(null)}
                    className="text-slate-400 hover:text-white"
                    aria-label="Clear node selection"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              {inspectedNode ? (
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="text-slate-400">Service</p>
                    <p className="text-sm font-semibold text-white">{inspectedNode.label}</p>
                    <p className="font-mono text-slate-400">{inspectedNode.serviceId}</p>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Registered</span>
                    <span className="text-white">
                      {inspectedNode.isRegistered ? 'Yes' : 'No (Unknown)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Impact Role</span>
                    <span className="uppercase font-medium text-sunset-300">
                      {inspectedNode.impactRole}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Inbound Traffic</span>
                    <span className="font-mono text-white">
                      {inspectedNode.observedInboundRequests ?? 0} req
                    </span>
                  </div>
                  {inspectedNode.shortestPath ? (
                    <div>
                      <p className="text-slate-400 mb-1">Shortest Impact Path</p>
                      <p className="rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] text-slate-200">
                        {inspectedNode.shortestPath.join(' -> ')}
                      </p>
                    </div>
                  ) : null}
                  {inspectedNode.isRegistered ? (
                    <div className="pt-2 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => setTargetServiceId(inspectedNode.serviceId)}
                        className="w-full rounded-lg border border-sunset-500/40 bg-sunset-500/15 px-3 py-1.5 text-xs font-medium text-sunset-100 hover:bg-sunset-500/25"
                      >
                        Analyze Removal Impact
                      </button>
                      <Link
                        to={`/assessments?serviceId=${encodeURIComponent(inspectedNode.serviceId)}`}
                        className="w-full text-center rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                      >
                        Run Retirement Assessment
                      </Link>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Click any node in the graph to inspect its registration, impact path, and observed
                  inbound traffic.
                </p>
              )}

              {activeData.unknownRuntimeConsumers &&
              activeData.unknownRuntimeConsumers.length > 0 ? (
                <div className="pt-4 border-t border-slate-800 space-y-2">
                  <p className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Unknown Runtime Consumers</span>
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {activeData.unknownRuntimeConsumers.map((obs) => (
                      <li
                        key={`${obs.consumerId}->${obs.serviceId}`}
                        className="rounded border border-rose-500/30 bg-rose-950/30 px-2.5 py-1.5 font-mono text-[11px] text-rose-200"
                      >
                        {obs.consumerId} &rarr; {obs.serviceId} ({obs.requestCount} req)
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {activeData.cycles.length > 0 ? (
                <div className="pt-4 border-t border-slate-800 space-y-1.5">
                  <p className="text-xs font-semibold text-amber-300">Circular Dependencies</p>
                  {activeData.cycles.map((cycle, idx) => (
                    <p key={idx} className="font-mono text-[11px] text-amber-200">
                      {cycle.join(' -> ')}
                    </p>
                  ))}
                </div>
              ) : null}
            </aside>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function DependencyMapPage() {
  return (
    <ReactFlowProvider>
      <DependencyMapInner />
    </ReactFlowProvider>
  );
}

/**
 * Pure TypeScript dependency graph and removal-impact analysis module.
 *
 * Completely independent of Express, Mongoose, and MongoDB.
 *
 * Directed edge convention:
 *   A -> B  means  "service A depends on service B"
 *
 * When analyzing removal of target service B, we traverse the REVERSE
 * adjacency list (B -> [consumers]) using Breadth-First Search (BFS) so that:
 *   - Direct dependents (distance 1) are always discovered before indirect dependents (distance >= 2).
 *   - A service reachable both directly and indirectly is classified as direct and counted once.
 *   - Cycles and self-references terminate safely via a visited set.
 *   - Every affected service gets a deterministic shortest dependency path explaining impact.
 */

export interface GraphServiceInput {
  serviceId: string;
  name?: string;
  status?: string;
  owner?: string;
  environment?: string;
}

export interface GraphDependencyInput {
  serviceId: string;
  dependencyId: string;
  dependencyType?: string;
  declaredBy?: string;
  notes?: string;
}

export interface GraphEdgeRecord {
  id: string;
  source: string;
  target: string;
  dependencyType: string;
  declaredBy?: string;
  notes?: string;
  isSelfReference: boolean;
}

export interface DependencyGraph {
  servicesById: Map<string, GraphServiceInput>;
  registeredServiceIds: Set<string>;
  allNodeIds: Set<string>;
  unregisteredNodeIds: Set<string>;
  adjacencyList: Map<string, string[]>;
  reverseAdjacencyList: Map<string, string[]>;
  edges: GraphEdgeRecord[];
  selfReferences: string[];
  duplicateEdgeCount: number;
}

export type ImpactClassification = 'direct' | 'indirect';
export type NodeImpactRole = 'target' | 'direct' | 'indirect' | 'unaffected' | 'neutral';

export interface AffectedServiceDetail {
  serviceId: string;
  name: string;
  isRegistered: boolean;
  classification: ImpactClassification;
  distance: number;
  /** Consumer-to-target shortest path, e.g. ['D', 'A', 'B'] means D -> A -> B. */
  shortestPath: string[];
  explanation: string;
}

export interface RemovalImpactAnalysis {
  targetServiceId: string;
  targetExists: boolean;
  isRegisteredTarget: boolean;
  directDependents: AffectedServiceDetail[];
  indirectDependents: AffectedServiceDetail[];
  allAffectedDependents: AffectedServiceDetail[];
  unaffectedRegisteredServices: string[];
  cycles: string[][];
  selfReferences: string[];
  hasCircularDependency: boolean;
  hasTargetSelfReference: boolean;
  advisoryOnly: true;
  evidenceScope: 'declared_dependencies_only';
  disclaimer: string;
  summary: {
    registeredServiceCount: number;
    totalNodeCount: number;
    directDependentCount: number;
    indirectDependentCount: number;
    totalAffectedCount: number;
    unaffectedRegisteredCount: number;
    cycleCount: number;
    selfReferenceCount: number;
  };
}

export interface ObservedRuntimeEdge {
  consumerId: string;
  serviceId: string;
  requestCount: number;
}

export interface ReactFlowNodeData {
  serviceId: string;
  label: string;
  status?: string;
  owner?: string;
  environment?: string;
  isRegistered: boolean;
  nodeKind?: 'registered_service' | 'unknown_consumer';
  impactRole: NodeImpactRole;
  distance: number | null;
  shortestPath: string[] | null;
  inCycle: boolean;
  hasSelfReference: boolean;
  observedInboundRequests?: number;
}

export interface ReactFlowNode {
  id: string;
  type: 'service';
  position: { x: number; y: number };
  data: ReactFlowNodeData;
}

export interface ReactFlowEdgeData {
  dependencyType: string;
  edgeKind?: 'declared' | 'observed' | 'declared_and_observed';
  observedRequestCount?: number;
  isSelfReference: boolean;
  isInCycle: boolean;
  isOnImpactPath: boolean;
}

export interface ReactFlowEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  animated: boolean;
  data: ReactFlowEdgeData;
}

export interface ReactFlowGraph {
  nodes: ReactFlowNode[];
  edges: ReactFlowEdge[];
}

export interface SerializedDependencyGraph {
  adjacencyList: Record<string, string[]>;
  reverseAdjacencyList: Record<string, string[]>;
  registeredServices: string[];
  unregisteredNodes: string[];
  cycles: string[][];
  selfReferences: string[];
  summary: {
    registeredServiceCount: number;
    totalNodeCount: number;
    edgeCount: number;
    duplicateEdgeCount: number;
    cycleCount: number;
    selfReferenceCount: number;
  };
  reactFlow: ReactFlowGraph;
  advisoryOnly: true;
  evidenceScope: 'declared_dependencies_only';
  disclaimer: string;
}

const DECLARED_ONLY_DISCLAIMER =
  'Impact analysis reflects potential impact based strictly on declared service dependencies. ' +
  'Runtime API traffic, unknown consumers, and monitoring coverage must be reviewed separately before decommissioning.';

function ensureNodeEntry(
  allNodeIds: Set<string>,
  adjacencyList: Map<string, string[]>,
  reverseAdjacencyList: Map<string, string[]>,
  serviceId: string,
): void {
  if (!allNodeIds.has(serviceId)) {
    allNodeIds.add(serviceId);
  }
  if (!adjacencyList.has(serviceId)) {
    adjacencyList.set(serviceId, []);
  }
  if (!reverseAdjacencyList.has(serviceId)) {
    reverseAdjacencyList.set(serviceId, []);
  }
}

/**
 * Builds deterministic forward and reverse adjacency lists from registered services
 * and declared dependency edges (`serviceId -> dependencyId`).
 *
 * Time complexity:  O(V + E log d) where d is average out-degree (for deterministic sorting).
 * Space complexity: O(V + E).
 */
export function buildDependencyGraph(
  services: readonly GraphServiceInput[],
  dependencies: readonly GraphDependencyInput[],
): DependencyGraph {
  const servicesById = new Map<string, GraphServiceInput>();
  const registeredServiceIds = new Set<string>();
  const allNodeIds = new Set<string>();
  const adjacencyList = new Map<string, string[]>();
  const reverseAdjacencyList = new Map<string, string[]>();
  const seenEdgeKeys = new Set<string>();
  const edges: GraphEdgeRecord[] = [];
  const selfRefSet = new Set<string>();
  let duplicateEdgeCount = 0;

  for (const service of services) {
    const id = service.serviceId.trim();
    if (!id) {
      continue;
    }
    registeredServiceIds.add(id);
    servicesById.set(id, { ...service, serviceId: id });
    ensureNodeEntry(allNodeIds, adjacencyList, reverseAdjacencyList, id);
  }

  for (const dep of dependencies) {
    const source = dep.serviceId.trim();
    const target = dep.dependencyId.trim();
    if (!source || !target) {
      continue;
    }

    const edgeKey = `${source}\u0000${target}`;
    if (seenEdgeKeys.has(edgeKey)) {
      duplicateEdgeCount += 1;
      continue;
    }
    seenEdgeKeys.add(edgeKey);

    ensureNodeEntry(allNodeIds, adjacencyList, reverseAdjacencyList, source);
    ensureNodeEntry(allNodeIds, adjacencyList, reverseAdjacencyList, target);

    const isSelfReference = source === target;
    if (isSelfReference) {
      selfRefSet.add(source);
    }

    adjacencyList.get(source)!.push(target);
    reverseAdjacencyList.get(target)!.push(source);

    edges.push({
      id: `${source}->${target}`,
      source,
      target,
      dependencyType: dep.dependencyType ?? 'runtime',
      ...(dep.declaredBy ? { declaredBy: dep.declaredBy } : {}),
      ...(dep.notes ? { notes: dep.notes } : {}),
      isSelfReference,
    });
  }

  // Sort adjacency lists for deterministic traversal and shortest-path tie breaking.
  for (const neighbors of adjacencyList.values()) {
    neighbors.sort();
  }
  for (const consumers of reverseAdjacencyList.values()) {
    consumers.sort();
  }

  const unregisteredNodeIds = new Set<string>();
  for (const nodeId of allNodeIds) {
    if (!registeredServiceIds.has(nodeId)) {
      unregisteredNodeIds.add(nodeId);
    }
  }

  const selfReferences = Array.from(selfRefSet).sort();

  return {
    servicesById,
    registeredServiceIds,
    allNodeIds,
    unregisteredNodeIds,
    adjacencyList,
    reverseAdjacencyList,
    edges,
    selfReferences,
    duplicateEdgeCount,
  };
}

/**
 * Rotates a closed cycle array (without trailing repeated node) to its lexicographically
 * smallest starting node so duplicate discoveries of the same cycle canonicalize identically.
 */
function canonicalizeCycle(cycleNodes: string[]): string[] {
  if (cycleNodes.length === 0) {
    return [];
  }

  let minIndex = 0;
  for (let i = 1; i < cycleNodes.length; i += 1) {
    if (cycleNodes[i]! < cycleNodes[minIndex]!) {
      minIndex = i;
    }
  }

  const rotated = [...cycleNodes.slice(minIndex), ...cycleNodes.slice(0, minIndex)];
  rotated.push(rotated[0]!);
  return rotated;
}

/**
 * Detects circular dependencies (including self-references) using an iterative
 * 3-color Depth-First Search over the forward adjacency list.
 *
 * Iterative execution avoids JavaScript call-stack overflows on large deep graphs.
 *
 * Time complexity:  O(V + E) traversal (cycle canonicalization proportional to reported cycle lengths).
 * Space complexity: O(V) for color state, recursion stack, and active path tracking.
 */
export function detectCircularDependencies(graph: DependencyGraph): string[][] {
  // 0 = unvisited, 1 = on active path (visiting), 2 = fully explored (visited)
  const color = new Map<string, 0 | 1 | 2>();
  const pathIndexByNode = new Map<string, number>();
  const uniqueCycles = new Map<string, string[]>();
  const sortedNodes = Array.from(graph.allNodeIds).sort();

  for (const startNode of sortedNodes) {
    if ((color.get(startNode) ?? 0) !== 0) {
      continue;
    }

    const stack: Array<{ node: string; nextNeighborIndex: number }> = [
      { node: startNode, nextNeighborIndex: 0 },
    ];
    const activePath: string[] = [startNode];
    color.set(startNode, 1);
    pathIndexByNode.set(startNode, 0);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const neighbors = graph.adjacencyList.get(frame.node) ?? [];

      if (frame.nextNeighborIndex >= neighbors.length) {
        stack.pop();
        activePath.pop();
        pathIndexByNode.delete(frame.node);
        color.set(frame.node, 2);
        continue;
      }

      const neighbor = neighbors[frame.nextNeighborIndex]!;
      frame.nextNeighborIndex += 1;

      const neighborColor = color.get(neighbor) ?? 0;

      if (neighborColor === 0) {
        color.set(neighbor, 1);
        pathIndexByNode.set(neighbor, activePath.length);
        activePath.push(neighbor);
        stack.push({ node: neighbor, nextNeighborIndex: 0 });
      } else if (neighborColor === 1) {
        const cycleStartIndex = pathIndexByNode.get(neighbor);
        if (cycleStartIndex !== undefined) {
          const rawCycle = activePath.slice(cycleStartIndex);
          const canonical = canonicalizeCycle(rawCycle);
          const key = canonical.join('->');
          if (!uniqueCycles.has(key)) {
            uniqueCycles.set(key, canonical);
          }
        }
      }
    }
  }

  return Array.from(uniqueCycles.values()).sort((a, b) => a.join('->').localeCompare(b.join('->')));
}

function buildShortestPathToTarget(
  serviceId: string,
  parentTowardTarget: Map<string, string>,
): string[] {
  const path: string[] = [serviceId];
  let current = serviceId;

  while (parentTowardTarget.has(current)) {
    const next = parentTowardTarget.get(current)!;
    path.push(next);
    current = next;
  }

  return path;
}

function buildImpactExplanation(
  consumerId: string,
  targetServiceId: string,
  distance: number,
  shortestPath: string[],
  isRegistered: boolean,
): string {
  const unregisteredNote = isRegistered ? '' : ' (unregistered node referenced in dependencies)';
  if (distance === 1) {
    return `${consumerId} directly depends on ${targetServiceId} (distance 1): ${shortestPath.join(' -> ')}${unregisteredNote}.`;
  }

  const intermediate = shortestPath[1] ?? targetServiceId;
  return `${consumerId} indirectly depends on ${targetServiceId} via ${intermediate} (distance ${distance}): ${shortestPath.join(' -> ')}${unregisteredNote}.`;
}

/**
 * Analyzes the potential removal impact of `targetServiceId` by running Breadth-First
 * Search (BFS) over the reverse dependency graph.
 *
 * Guarantees:
 *   - Uses an index pointer queue (O(1) dequeue) for efficient traversal on large graphs.
 *   - Marks `visited` upon discovery so each service is visited and counted at most once.
 *   - Direct dependents (distance 1) are always classified before indirect dependents (distance >= 2).
 *   - Cycles and self-references never cause infinite loops.
 *
 * Time complexity:  O(V + E) for BFS traversal plus cycle detection.
 * Space complexity: O(V + E) for graph references, queue, visited set, and shortest-path parent pointers.
 */
export function analyzeRemovalImpact(
  graph: DependencyGraph,
  targetServiceId: string,
): RemovalImpactAnalysis {
  const normalizedTarget = targetServiceId.trim();
  const targetExists = graph.allNodeIds.has(normalizedTarget);
  const isRegisteredTarget = graph.registeredServiceIds.has(normalizedTarget);
  const cycles = detectCircularDependencies(graph);
  const selfReferences = graph.selfReferences;
  const hasTargetSelfReference = selfReferences.includes(normalizedTarget);

  if (!targetExists) {
    const unaffectedRegisteredServices = Array.from(graph.registeredServiceIds).sort();
    return {
      targetServiceId: normalizedTarget,
      targetExists: false,
      isRegisteredTarget: false,
      directDependents: [],
      indirectDependents: [],
      allAffectedDependents: [],
      unaffectedRegisteredServices,
      cycles,
      selfReferences,
      hasCircularDependency: cycles.length > 0,
      hasTargetSelfReference: false,
      advisoryOnly: true,
      evidenceScope: 'declared_dependencies_only',
      disclaimer: DECLARED_ONLY_DISCLAIMER,
      summary: {
        registeredServiceCount: graph.registeredServiceIds.size,
        totalNodeCount: graph.allNodeIds.size,
        directDependentCount: 0,
        indirectDependentCount: 0,
        totalAffectedCount: 0,
        unaffectedRegisteredCount: unaffectedRegisteredServices.length,
        cycleCount: cycles.length,
        selfReferenceCount: selfReferences.length,
      },
    };
  }

  const visited = new Set<string>([normalizedTarget]);
  const distanceByNode = new Map<string, number>([[normalizedTarget, 0]]);
  const parentTowardTarget = new Map<string, string>();
  const queue: string[] = [normalizedTarget];
  let head = 0;

  const directDependents: AffectedServiceDetail[] = [];
  const indirectDependents: AffectedServiceDetail[] = [];

  while (head < queue.length) {
    const current = queue[head]!;
    head += 1;
    const currentDistance = distanceByNode.get(current)!;
    const consumers = graph.reverseAdjacencyList.get(current) ?? [];

    for (const consumerId of consumers) {
      if (visited.has(consumerId)) {
        continue;
      }

      const distance = currentDistance + 1;
      visited.add(consumerId);
      distanceByNode.set(consumerId, distance);
      parentTowardTarget.set(consumerId, current);
      queue.push(consumerId);

      const shortestPath = buildShortestPathToTarget(consumerId, parentTowardTarget);
      const isRegistered = graph.registeredServiceIds.has(consumerId);
      const classification: ImpactClassification = distance === 1 ? 'direct' : 'indirect';
      const serviceMeta = graph.servicesById.get(consumerId);

      const detail: AffectedServiceDetail = {
        serviceId: consumerId,
        name: serviceMeta?.name ?? consumerId,
        isRegistered,
        classification,
        distance,
        shortestPath,
        explanation: buildImpactExplanation(
          consumerId,
          normalizedTarget,
          distance,
          shortestPath,
          isRegistered,
        ),
      };

      if (classification === 'direct') {
        directDependents.push(detail);
      } else {
        indirectDependents.push(detail);
      }
    }
  }

  directDependents.sort((a, b) => a.serviceId.localeCompare(b.serviceId));
  indirectDependents.sort(
    (a, b) => a.distance - b.distance || a.serviceId.localeCompare(b.serviceId),
  );

  const allAffectedDependents = [...directDependents, ...indirectDependents];
  const unaffectedRegisteredServices = Array.from(graph.registeredServiceIds)
    .filter((serviceId) => serviceId !== normalizedTarget && !visited.has(serviceId))
    .sort();

  return {
    targetServiceId: normalizedTarget,
    targetExists: true,
    isRegisteredTarget,
    directDependents,
    indirectDependents,
    allAffectedDependents,
    unaffectedRegisteredServices,
    cycles,
    selfReferences,
    hasCircularDependency: cycles.length > 0,
    hasTargetSelfReference,
    advisoryOnly: true,
    evidenceScope: 'declared_dependencies_only',
    disclaimer: DECLARED_ONLY_DISCLAIMER,
    summary: {
      registeredServiceCount: graph.registeredServiceIds.size,
      totalNodeCount: graph.allNodeIds.size,
      directDependentCount: directDependents.length,
      indirectDependentCount: indirectDependents.length,
      totalAffectedCount: allAffectedDependents.length,
      unaffectedRegisteredCount: unaffectedRegisteredServices.length,
      cycleCount: cycles.length,
      selfReferenceCount: selfReferences.length,
    },
  };
}

/**
 * Converts a DependencyGraph (and optional RemovalImpactAnalysis) into nodes and edges
 * directly compatible with React Flow. Assigns deterministic non-overlapping positions.
 */
export function toReactFlowGraph(
  graph: DependencyGraph,
  impact?: RemovalImpactAnalysis,
): ReactFlowGraph {
  const cycles = impact?.cycles ?? detectCircularDependencies(graph);
  const cycleNodeSet = new Set<string>();
  const cycleEdgeSet = new Set<string>();

  for (const cycle of cycles) {
    for (let i = 0; i < cycle.length - 1; i += 1) {
      const from = cycle[i]!;
      const to = cycle[i + 1]!;
      cycleNodeSet.add(from);
      cycleNodeSet.add(to);
      cycleEdgeSet.add(`${from}->${to}`);
    }
  }

  const selfRefSet = new Set(graph.selfReferences);
  const affectedById = new Map<string, AffectedServiceDetail>();
  const impactEdgeSet = new Set<string>();

  if (impact) {
    for (const detail of impact.allAffectedDependents) {
      affectedById.set(detail.serviceId, detail);
      for (let i = 0; i < detail.shortestPath.length - 1; i += 1) {
        impactEdgeSet.add(`${detail.shortestPath[i]!}->${detail.shortestPath[i + 1]!}`);
      }
    }
  }

  const sortedNodeIds = Array.from(graph.allNodeIds).sort();
  const columnBuckets = new Map<number, string[]>();

  const nodes: ReactFlowNode[] = sortedNodeIds.map((serviceId) => {
    const meta = graph.servicesById.get(serviceId);
    const affected = affectedById.get(serviceId);

    let impactRole: NodeImpactRole = 'neutral';
    let distance: number | null = null;
    let shortestPath: string[] | null = null;
    let column = 0;

    if (impact && impact.targetExists) {
      if (serviceId === impact.targetServiceId) {
        impactRole = 'target';
        distance = 0;
        shortestPath = [serviceId];
        column = 0;
      } else if (affected) {
        impactRole = affected.classification;
        distance = affected.distance;
        shortestPath = affected.shortestPath;
        column = affected.distance;
      } else {
        impactRole = 'unaffected';
        column = 4;
      }
    }

    if (!columnBuckets.has(column)) {
      columnBuckets.set(column, []);
    }
    const bucket = columnBuckets.get(column)!;
    const row = bucket.length;
    bucket.push(serviceId);

    const colSpacing = 260;
    const rowSpacing = 120;

    return {
      id: serviceId,
      type: 'service',
      position:
        impact && impact.targetExists
          ? { x: column * colSpacing, y: row * rowSpacing }
          : { x: (row % 4) * colSpacing, y: Math.floor(row / 4) * rowSpacing },
      data: {
        serviceId,
        label: meta?.name ?? serviceId,
        ...(meta?.status ? { status: meta.status } : {}),
        ...(meta?.owner ? { owner: meta.owner } : {}),
        ...(meta?.environment ? { environment: meta.environment } : {}),
        isRegistered: graph.registeredServiceIds.has(serviceId),
        impactRole,
        distance,
        shortestPath,
        inCycle: cycleNodeSet.has(serviceId),
        hasSelfReference: selfRefSet.has(serviceId),
      },
    };
  });

  const edges: ReactFlowEdge[] = graph.edges.map((edge) => {
    const isInCycle = cycleEdgeSet.has(edge.id);
    const isOnImpactPath = impactEdgeSet.has(edge.id);

    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.dependencyType,
      animated: isOnImpactPath || isInCycle,
      data: {
        dependencyType: edge.dependencyType,
        edgeKind: 'declared',
        observedRequestCount: 0,
        isSelfReference: edge.isSelfReference,
        isInCycle,
        isOnImpactPath,
      },
    };
  });

  return { nodes, edges };
}

/**
 * Overlays observed runtime edges from traffic telemetry onto an existing React Flow graph,
 * surfacing unknown runtime consumers and distinguishing declared vs. observed edges.
 */
export function mergeObservedEdgesIntoReactFlow(
  flow: ReactFlowGraph,
  registeredServiceIds: ReadonlySet<string>,
  observedEdges: readonly ObservedRuntimeEdge[],
  targetServiceId?: string,
): {
  reactFlow: ReactFlowGraph;
  unknownRuntimeConsumers: ObservedRuntimeEdge[];
} {
  const nodeMap = new Map<string, ReactFlowNode>();
  const inboundCounts = new Map<string, number>();

  for (const edge of observedEdges) {
    inboundCounts.set(edge.serviceId, (inboundCounts.get(edge.serviceId) ?? 0) + edge.requestCount);
  }

  for (const node of flow.nodes) {
    nodeMap.set(node.id, {
      ...node,
      data: {
        ...node.data,
        nodeKind: node.data.isRegistered ? 'registered_service' : 'unknown_consumer',
        observedInboundRequests: inboundCounts.get(node.id) ?? 0,
      },
    });
  }

  const edgeMap = new Map<string, ReactFlowEdge>();
  for (const edge of flow.edges) {
    edgeMap.set(edge.id, {
      ...edge,
      data: {
        ...edge.data,
        edgeKind: edge.data.edgeKind ?? 'declared',
        observedRequestCount: edge.data.observedRequestCount ?? 0,
      },
    });
  }

  const unknownRuntimeConsumers: ObservedRuntimeEdge[] = [];
  let extraUnknownIndex = 0;

  for (const obs of observedEdges) {
    const consumerId = obs.consumerId.trim();
    const serviceId = obs.serviceId.trim();
    if (!consumerId || !serviceId) {
      continue;
    }

    if (!registeredServiceIds.has(consumerId)) {
      unknownRuntimeConsumers.push(obs);
    }

    if (!nodeMap.has(consumerId)) {
      const isDirectToTarget = Boolean(targetServiceId && serviceId === targetServiceId);
      nodeMap.set(consumerId, {
        id: consumerId,
        type: 'service',
        position: { x: -260, y: extraUnknownIndex * 120 },
        data: {
          serviceId: consumerId,
          label: consumerId,
          isRegistered: registeredServiceIds.has(consumerId),
          nodeKind: registeredServiceIds.has(consumerId)
            ? 'registered_service'
            : 'unknown_consumer',
          impactRole: isDirectToTarget ? 'direct' : 'neutral',
          distance: isDirectToTarget ? 1 : null,
          shortestPath: isDirectToTarget ? [consumerId, serviceId] : null,
          inCycle: false,
          hasSelfReference: false,
          observedInboundRequests: inboundCounts.get(consumerId) ?? 0,
        },
      });
      extraUnknownIndex += 1;
    }

    if (!nodeMap.has(serviceId)) {
      nodeMap.set(serviceId, {
        id: serviceId,
        type: 'service',
        position: { x: 0, y: extraUnknownIndex * 120 },
        data: {
          serviceId,
          label: serviceId,
          isRegistered: registeredServiceIds.has(serviceId),
          nodeKind: registeredServiceIds.has(serviceId) ? 'registered_service' : 'unknown_consumer',
          impactRole: targetServiceId === serviceId ? 'target' : 'neutral',
          distance: targetServiceId === serviceId ? 0 : null,
          shortestPath: null,
          inCycle: false,
          hasSelfReference: false,
          observedInboundRequests: inboundCounts.get(serviceId) ?? 0,
        },
      });
      extraUnknownIndex += 1;
    }

    const edgeId = `${consumerId}->${serviceId}`;
    const existingEdge = edgeMap.get(edgeId);
    if (existingEdge) {
      edgeMap.set(edgeId, {
        ...existingEdge,
        label: `${existingEdge.data.dependencyType} (${obs.requestCount} req)`,
        data: {
          ...existingEdge.data,
          edgeKind: 'declared_and_observed',
          observedRequestCount: obs.requestCount,
        },
      });
    } else {
      const isRelevantToTarget = Boolean(targetServiceId && serviceId === targetServiceId);
      edgeMap.set(edgeId, {
        id: `observed:${edgeId}`,
        source: consumerId,
        target: serviceId,
        label: `observed (${obs.requestCount} req)`,
        animated: isRelevantToTarget,
        data: {
          dependencyType: 'observed_runtime',
          edgeKind: 'observed',
          observedRequestCount: obs.requestCount,
          isSelfReference: consumerId === serviceId,
          isInCycle: false,
          isOnImpactPath: isRelevantToTarget,
        },
      });
    }
  }

  return {
    reactFlow: {
      nodes: Array.from(nodeMap.values()),
      edges: Array.from(edgeMap.values()),
    },
    unknownRuntimeConsumers,
  };
}

function mapToRecord(map: Map<string, string[]>): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const keys = Array.from(map.keys()).sort();
  for (const key of keys) {
    result[key] = map.get(key) ?? [];
  }
  return result;
}

/**
 * Serializes a DependencyGraph into a JSON-ready API payload including adjacency lists,
 * cycle/self-reference analysis, and React Flow nodes/edges.
 */
export function serializeDependencyGraph(graph: DependencyGraph): SerializedDependencyGraph {
  const cycles = detectCircularDependencies(graph);
  const reactFlow = toReactFlowGraph(graph);

  return {
    adjacencyList: mapToRecord(graph.adjacencyList),
    reverseAdjacencyList: mapToRecord(graph.reverseAdjacencyList),
    registeredServices: Array.from(graph.registeredServiceIds).sort(),
    unregisteredNodes: Array.from(graph.unregisteredNodeIds).sort(),
    cycles,
    selfReferences: graph.selfReferences,
    summary: {
      registeredServiceCount: graph.registeredServiceIds.size,
      totalNodeCount: graph.allNodeIds.size,
      edgeCount: graph.edges.length,
      duplicateEdgeCount: graph.duplicateEdgeCount,
      cycleCount: cycles.length,
      selfReferenceCount: graph.selfReferences.length,
    },
    reactFlow,
    advisoryOnly: true,
    evidenceScope: 'declared_dependencies_only',
    disclaimer: DECLARED_ONLY_DISCLAIMER,
  };
}

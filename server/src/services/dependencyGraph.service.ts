import {
  analyzeRemovalImpact,
  buildDependencyGraph,
  mergeObservedEdgesIntoReactFlow,
  serializeDependencyGraph,
  toReactFlowGraph,
  type GraphDependencyInput,
  type GraphServiceInput,
  type ObservedRuntimeEdge,
  type ReactFlowGraph,
  type RemovalImpactAnalysis,
  type SerializedDependencyGraph,
} from '../analysis/dependencyGraph';
import { Dependency, Service, TrafficLog } from '../models';
import type { SimulateRetirementInput } from '../validation';

export interface GraphDataLoader {
  loadServices(): Promise<GraphServiceInput[]>;
  loadDependencies(): Promise<GraphDependencyInput[]>;
  loadObservedEdges?(): Promise<ObservedRuntimeEdge[]>;
}

export interface SerializedDependencyGraphWithObserved extends SerializedDependencyGraph {
  unknownRuntimeConsumers: ObservedRuntimeEdge[];
}

export interface ServiceImpactResponse extends RemovalImpactAnalysis {
  reactFlow: ReactFlowGraph;
  unknownRuntimeConsumers: ObservedRuntimeEdge[];
}

export interface RetirementSimulationResponse extends ServiceImpactResponse {
  simulated: true;
  nonDestructive: true;
  excludedEdgesCount: number;
  simulationDisclaimer: string;
}

/**
 * Default MongoDB loader fetching services, declared edges, and aggregated runtime edges
 * in three parallel batched queries to prevent per-node N+1 queries.
 */
export const mongooseGraphDataLoader: GraphDataLoader = {
  async loadServices(): Promise<GraphServiceInput[]> {
    const docs = await Service.find(
      { status: { $ne: 'archived' } },
      { _id: 0, serviceId: 1, name: 1, status: 1, owner: 1, environment: 1 },
    ).lean();

    return docs.map((doc) => ({
      serviceId: doc.serviceId,
      name: doc.name,
      status: doc.status,
      ...(doc.owner ? { owner: doc.owner } : {}),
      ...(doc.environment ? { environment: doc.environment } : {}),
    }));
  },

  async loadDependencies(): Promise<GraphDependencyInput[]> {
    const docs = await Dependency.find(
      {},
      { _id: 0, serviceId: 1, dependencyId: 1, dependencyType: 1, declaredBy: 1, notes: 1 },
    ).lean();

    return docs.map((doc) => ({
      serviceId: doc.serviceId,
      dependencyId: doc.dependencyId,
      dependencyType: doc.dependencyType,
      ...(doc.declaredBy ? { declaredBy: doc.declaredBy } : {}),
      ...(doc.notes ? { notes: doc.notes } : {}),
    }));
  },

  async loadObservedEdges(): Promise<ObservedRuntimeEdge[]> {
    const aggregated = await TrafficLog.aggregate<{
      consumerId: string;
      serviceId: string;
      requestCount: number;
    }>([
      {
        $group: {
          _id: {
            consumerId: { $ifNull: ['$consumerId', 'unknown'] },
            serviceId: '$serviceId',
          },
          requestCount: { $sum: '$requestCount' },
        },
      },
      {
        $project: {
          _id: 0,
          consumerId: '$_id.consumerId',
          serviceId: '$_id.serviceId',
          requestCount: 1,
        },
      },
    ]);

    return aggregated;
  },
};

export interface DependencyGraphService {
  getDependencyGraph(): Promise<SerializedDependencyGraphWithObserved>;
  getRemovalImpact(serviceId: string): Promise<ServiceImpactResponse>;
  simulateRetirement(input: SimulateRetirementInput): Promise<RetirementSimulationResponse>;
}

/**
 * Creates a dependency graph service backed by an injectable batched data loader.
 */
export function createDependencyGraphService(
  loader: GraphDataLoader = mongooseGraphDataLoader,
): DependencyGraphService {
  const loadRawData = async () => {
    const [services, dependencies, observedEdges] = await Promise.all([
      loader.loadServices(),
      loader.loadDependencies(),
      loader.loadObservedEdges ? loader.loadObservedEdges() : Promise.resolve([]),
    ]);
    return { services, dependencies, observedEdges };
  };

  return {
    async getDependencyGraph(): Promise<SerializedDependencyGraphWithObserved> {
      const { services, dependencies, observedEdges } = await loadRawData();
      const graph = buildDependencyGraph(services, dependencies);
      const serialized = serializeDependencyGraph(graph);
      const merged = mergeObservedEdgesIntoReactFlow(
        serialized.reactFlow,
        graph.registeredServiceIds,
        observedEdges,
      );

      return {
        ...serialized,
        reactFlow: merged.reactFlow,
        unknownRuntimeConsumers: merged.unknownRuntimeConsumers,
      };
    },

    async getRemovalImpact(serviceId: string): Promise<ServiceImpactResponse> {
      const { services, dependencies, observedEdges } = await loadRawData();
      const graph = buildDependencyGraph(services, dependencies);
      const impact = analyzeRemovalImpact(graph, serviceId);
      const baseFlow = toReactFlowGraph(graph, impact);
      const merged = mergeObservedEdgesIntoReactFlow(
        baseFlow,
        graph.registeredServiceIds,
        observedEdges,
        impact.targetServiceId,
      );

      return {
        ...impact,
        reactFlow: merged.reactFlow,
        unknownRuntimeConsumers: merged.unknownRuntimeConsumers.filter(
          (obs) => obs.serviceId === impact.targetServiceId,
        ),
      };
    },

    async simulateRetirement(
      input: SimulateRetirementInput,
    ): Promise<RetirementSimulationResponse> {
      const { services, dependencies, observedEdges } = await loadRawData();
      const excludedKeys = new Set(
        input.excludeEdges.map((edge) => `${edge.serviceId}\u0000${edge.dependencyId}`),
      );
      const effectiveDependencies = dependencies.filter(
        (dep) => !excludedKeys.has(`${dep.serviceId}\u0000${dep.dependencyId}`),
      );
      const excludedEdgesCount = dependencies.length - effectiveDependencies.length;

      const graph = buildDependencyGraph(services, effectiveDependencies);
      const impact = analyzeRemovalImpact(graph, input.serviceId);
      const baseFlow = toReactFlowGraph(graph, impact);
      const merged = mergeObservedEdgesIntoReactFlow(
        baseFlow,
        graph.registeredServiceIds,
        observedEdges,
        impact.targetServiceId,
      );

      return {
        ...impact,
        reactFlow: merged.reactFlow,
        unknownRuntimeConsumers: merged.unknownRuntimeConsumers.filter(
          (obs) => obs.serviceId === impact.targetServiceId,
        ),
        simulated: true,
        nonDestructive: true,
        excludedEdgesCount,
        simulationDisclaimer:
          'Non-destructive simulation preview only — no services, dependencies, or infrastructure were modified or deleted.',
      };
    },
  };
}

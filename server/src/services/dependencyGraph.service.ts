import {
  analyzeRemovalImpact,
  buildDependencyGraph,
  serializeDependencyGraph,
  toReactFlowGraph,
  type GraphDependencyInput,
  type GraphServiceInput,
  type ReactFlowGraph,
  type RemovalImpactAnalysis,
  type SerializedDependencyGraph,
} from '../analysis/dependencyGraph';
import { Dependency, Service } from '../models';

export interface GraphDataLoader {
  loadServices(): Promise<GraphServiceInput[]>;
  loadDependencies(): Promise<GraphDependencyInput[]>;
}

export interface ServiceImpactResponse extends RemovalImpactAnalysis {
  reactFlow: ReactFlowGraph;
}

/**
 * Default MongoDB loader fetching the full service catalog and declared edges
 * in exactly two batched `.lean()` queries to prevent per-node N+1 queries.
 */
export const mongooseGraphDataLoader: GraphDataLoader = {
  async loadServices(): Promise<GraphServiceInput[]> {
    const docs = await Service.find(
      {},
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
};

export interface DependencyGraphService {
  getDependencyGraph(): Promise<SerializedDependencyGraph>;
  getRemovalImpact(serviceId: string): Promise<ServiceImpactResponse>;
}

/**
 * Creates a dependency graph service backed by an injectable batched data loader.
 */
export function createDependencyGraphService(
  loader: GraphDataLoader = mongooseGraphDataLoader,
): DependencyGraphService {
  const loadGraph = async () => {
    const [services, dependencies] = await Promise.all([
      loader.loadServices(),
      loader.loadDependencies(),
    ]);
    return buildDependencyGraph(services, dependencies);
  };

  return {
    async getDependencyGraph(): Promise<SerializedDependencyGraph> {
      const graph = await loadGraph();
      return serializeDependencyGraph(graph);
    },

    async getRemovalImpact(serviceId: string): Promise<ServiceImpactResponse> {
      const graph = await loadGraph();
      const impact = analyzeRemovalImpact(graph, serviceId);
      const reactFlow = toReactFlowGraph(graph, impact);

      return {
        ...impact,
        reactFlow,
      };
    },
  };
}

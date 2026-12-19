import { describe, expect, it } from 'vitest';
import {
  analyzeRemovalImpact,
  buildDependencyGraph,
  detectCircularDependencies,
  serializeDependencyGraph,
  toReactFlowGraph,
  type GraphDependencyInput,
  type GraphServiceInput,
} from '../src/analysis/dependencyGraph';

describe('Dependency graph and removal impact analysis (pure module)', () => {
  it('handles an empty graph cleanly', () => {
    const graph = buildDependencyGraph([], []);
    const serialized = serializeDependencyGraph(graph);
    const impact = analyzeRemovalImpact(graph, 'auth-service');

    expect(serialized.summary).toEqual({
      registeredServiceCount: 0,
      totalNodeCount: 0,
      edgeCount: 0,
      duplicateEdgeCount: 0,
      cycleCount: 0,
      selfReferenceCount: 0,
    });
    expect(serialized.reactFlow).toEqual({ nodes: [], edges: [] });
    expect(impact.targetExists).toBe(false);
    expect(impact.directDependents).toEqual([]);
    expect(impact.indirectDependents).toEqual([]);
    expect(impact.unaffectedRegisteredServices).toEqual([]);
    expect(impact.advisoryOnly).toBe(true);
  });

  it('handles an isolated service with unaffected peers', () => {
    const services: GraphServiceInput[] = [
      { serviceId: 'svc-a', name: 'Service A' },
      { serviceId: 'svc-b', name: 'Service B' },
    ];
    const graph = buildDependencyGraph(services, []);
    const impact = analyzeRemovalImpact(graph, 'svc-a');

    expect(impact.targetExists).toBe(true);
    expect(impact.directDependents).toEqual([]);
    expect(impact.indirectDependents).toEqual([]);
    expect(impact.unaffectedRegisteredServices).toEqual(['svc-b']);
    expect(impact.hasCircularDependency).toBe(false);
  });

  it('identifies one direct dependency (A -> B means A depends on B)', () => {
    const services: GraphServiceInput[] = [
      { serviceId: 'A', name: 'API Gateway' },
      { serviceId: 'B', name: 'Auth Service' },
      { serviceId: 'U', name: 'Unrelated Worker' },
    ];
    const dependencies: GraphDependencyInput[] = [
      { serviceId: 'A', dependencyId: 'B', dependencyType: 'runtime' },
    ];

    const graph = buildDependencyGraph(services, dependencies);
    expect(graph.adjacencyList.get('A')).toEqual(['B']);
    expect(graph.reverseAdjacencyList.get('B')).toEqual(['A']);

    const impact = analyzeRemovalImpact(graph, 'B');
    expect(impact.directDependents).toHaveLength(1);
    expect(impact.directDependents[0]).toMatchObject({
      serviceId: 'A',
      classification: 'direct',
      distance: 1,
      shortestPath: ['A', 'B'],
    });
    expect(impact.directDependents[0]?.explanation).toContain('directly depends on B');
    expect(impact.indirectDependents).toEqual([]);
    expect(impact.unaffectedRegisteredServices).toEqual(['U']);
  });

  it('traverses multi-level dependencies and records shortest paths', () => {
    const services: GraphServiceInput[] = [
      { serviceId: 'web' },
      { serviceId: 'bff' },
      { serviceId: 'orders' },
      { serviceId: 'payments' },
      { serviceId: 'analytics' },
    ];
    // web -> bff -> orders -> payments
    const dependencies: GraphDependencyInput[] = [
      { serviceId: 'web', dependencyId: 'bff' },
      { serviceId: 'bff', dependencyId: 'orders' },
      { serviceId: 'orders', dependencyId: 'payments' },
    ];

    const graph = buildDependencyGraph(services, dependencies);
    const impact = analyzeRemovalImpact(graph, 'payments');

    expect(impact.directDependents.map((d) => d.serviceId)).toEqual(['orders']);
    expect(
      impact.indirectDependents.map((d) => ({
        id: d.serviceId,
        dist: d.distance,
        path: d.shortestPath,
      })),
    ).toEqual([
      { id: 'bff', dist: 2, path: ['bff', 'orders', 'payments'] },
      { id: 'web', dist: 3, path: ['web', 'bff', 'orders', 'payments'] },
    ]);
    expect(impact.unaffectedRegisteredServices).toEqual(['analytics']);
    expect(impact.summary.totalAffectedCount).toBe(3);
  });

  it('detects circular dependencies and prevents infinite BFS loops', () => {
    const services: GraphServiceInput[] = [
      { serviceId: 'A' },
      { serviceId: 'B' },
      { serviceId: 'C' },
      { serviceId: 'isolated' },
    ];
    // A -> B -> C -> A
    const dependencies: GraphDependencyInput[] = [
      { serviceId: 'A', dependencyId: 'B' },
      { serviceId: 'B', dependencyId: 'C' },
      { serviceId: 'C', dependencyId: 'A' },
    ];

    const graph = buildDependencyGraph(services, dependencies);
    const cycles = detectCircularDependencies(graph);
    expect(cycles).toEqual([['A', 'B', 'C', 'A']]);

    const impact = analyzeRemovalImpact(graph, 'B');
    expect(impact.hasCircularDependency).toBe(true);
    expect(impact.directDependents.map((d) => d.serviceId)).toEqual(['A']);
    expect(impact.indirectDependents.map((d) => d.serviceId)).toEqual(['C']);
    expect(impact.unaffectedRegisteredServices).toEqual(['isolated']);
    expect(impact.summary.totalAffectedCount).toBe(2);
  });

  it('deduplicates services reachable via multiple paths and preserves shortest path', () => {
    const services: GraphServiceInput[] = [
      { serviceId: 'D' },
      { serviceId: 'A' },
      { serviceId: 'C' },
      { serviceId: 'X' },
      { serviceId: 'B' },
    ];
    // Path 1 (length 2): D -> A -> B
    // Path 2 (length 3): D -> C -> X -> B
    // Duplicate edge D -> A included to verify edge deduplication
    const dependencies: GraphDependencyInput[] = [
      { serviceId: 'D', dependencyId: 'A' },
      { serviceId: 'D', dependencyId: 'A' },
      { serviceId: 'A', dependencyId: 'B' },
      { serviceId: 'D', dependencyId: 'C' },
      { serviceId: 'C', dependencyId: 'X' },
      { serviceId: 'X', dependencyId: 'B' },
    ];

    const graph = buildDependencyGraph(services, dependencies);
    expect(graph.duplicateEdgeCount).toBe(1);

    const impact = analyzeRemovalImpact(graph, 'B');
    expect(impact.summary.directDependentCount).toBe(2); // A, X
    expect(impact.summary.indirectDependentCount).toBe(2); // C, D
    const dImpact = impact.indirectDependents.find((d) => d.serviceId === 'D');
    expect(dImpact).toMatchObject({
      distance: 2,
      shortestPath: ['D', 'A', 'B'],
    });
  });

  it('handles self-references safely without infinite loops or false self-impact', () => {
    const services: GraphServiceInput[] = [{ serviceId: 'A' }, { serviceId: 'B' }];
    const dependencies: GraphDependencyInput[] = [
      { serviceId: 'A', dependencyId: 'A' },
      { serviceId: 'B', dependencyId: 'A' },
    ];

    const graph = buildDependencyGraph(services, dependencies);
    expect(graph.selfReferences).toEqual(['A']);

    const impact = analyzeRemovalImpact(graph, 'A');
    expect(impact.hasTargetSelfReference).toBe(true);
    expect(impact.hasCircularDependency).toBe(true);
    expect(impact.cycles).toEqual([['A', 'A']]);
    expect(impact.directDependents.map((d) => d.serviceId)).toEqual(['B']);
    expect(impact.indirectDependents).toEqual([]);
    expect(impact.unaffectedRegisteredServices).toEqual([]);
  });

  it('handles unknown target services cleanly', () => {
    const services: GraphServiceInput[] = [{ serviceId: 'svc-a' }, { serviceId: 'svc-b' }];
    const dependencies: GraphDependencyInput[] = [{ serviceId: 'svc-a', dependencyId: 'svc-b' }];

    const graph = buildDependencyGraph(services, dependencies);
    const impact = analyzeRemovalImpact(graph, 'missing-service');

    expect(impact.targetExists).toBe(false);
    expect(impact.isRegisteredTarget).toBe(false);
    expect(impact.directDependents).toEqual([]);
    expect(impact.indirectDependents).toEqual([]);
    expect(impact.unaffectedRegisteredServices).toEqual(['svc-a', 'svc-b']);
  });

  it('classifies a service that is both direct and indirect dependent as direct and counts it once', () => {
    const services: GraphServiceInput[] = [
      { serviceId: 'C' },
      { serviceId: 'A' },
      { serviceId: 'B' },
    ];
    // C -> B (direct, distance 1) AND C -> A -> B (indirect, distance 2)
    const dependencies: GraphDependencyInput[] = [
      { serviceId: 'C', dependencyId: 'B' },
      { serviceId: 'C', dependencyId: 'A' },
      { serviceId: 'A', dependencyId: 'B' },
    ];

    const graph = buildDependencyGraph(services, dependencies);
    const impact = analyzeRemovalImpact(graph, 'B');

    expect(impact.directDependents.map((d) => d.serviceId)).toEqual(['A', 'C']);
    expect(impact.indirectDependents).toEqual([]);
    expect(impact.summary.totalAffectedCount).toBe(2);

    const cImpact = impact.directDependents.find((d) => d.serviceId === 'C');
    expect(cImpact).toMatchObject({
      classification: 'direct',
      distance: 1,
      shortestPath: ['C', 'B'],
    });
  });

  it('scales efficiently on large dependency graphs without stack overflows', () => {
    const totalServices = 2000;
    const services: GraphServiceInput[] = [];
    const dependencies: GraphDependencyInput[] = [];

    for (let i = 0; i < totalServices; i += 1) {
      services.push({ serviceId: `svc-${i}` });
      if (i > 0) {
        dependencies.push({ serviceId: `svc-${i}`, dependencyId: `svc-${i - 1}` });
      }
      // Add cross-layer shortcut edges to create multiple paths
      if (i > 5 && i % 5 === 0) {
        dependencies.push({ serviceId: `svc-${i}`, dependencyId: `svc-${i - 5}` });
      }
    }

    // Add one cycle in the deep graph
    dependencies.push({ serviceId: 'svc-10', dependencyId: 'svc-20' });

    const start = performance.now();
    const graph = buildDependencyGraph(services, dependencies);
    const impact = analyzeRemovalImpact(graph, 'svc-0');
    const elapsedMs = performance.now() - start;

    expect(impact.targetExists).toBe(true);
    expect(impact.directDependents.map((d) => d.serviceId)).toEqual(['svc-1']);
    expect(impact.summary.totalAffectedCount).toBe(totalServices - 1);
    expect(impact.unaffectedRegisteredServices).toEqual([]);
    expect(impact.hasCircularDependency).toBe(true);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('produces React Flow compatible nodes and edges with impact roles', () => {
    const services: GraphServiceInput[] = [
      { serviceId: 'web', name: 'Web App' },
      { serviceId: 'api', name: 'Orders API' },
      { serviceId: 'db-proxy', name: 'DB Proxy' },
      { serviceId: 'cron', name: 'Nightly Cron' },
    ];
    const dependencies: GraphDependencyInput[] = [
      { serviceId: 'web', dependencyId: 'api', dependencyType: 'runtime' },
      { serviceId: 'api', dependencyId: 'db-proxy', dependencyType: 'data' },
    ];

    const graph = buildDependencyGraph(services, dependencies);
    const impact = analyzeRemovalImpact(graph, 'db-proxy');
    const flow = toReactFlowGraph(graph, impact);

    expect(flow.nodes).toHaveLength(4);
    expect(flow.edges).toHaveLength(2);

    const byId = new Map(flow.nodes.map((n) => [n.id, n]));
    expect(byId.get('db-proxy')?.data.impactRole).toBe('target');
    expect(byId.get('api')?.data.impactRole).toBe('direct');
    expect(byId.get('web')?.data.impactRole).toBe('indirect');
    expect(byId.get('cron')?.data.impactRole).toBe('unaffected');

    for (const node of flow.nodes) {
      expect(typeof node.position.x).toBe('number');
      expect(typeof node.position.y).toBe('number');
      expect(node.type).toBe('service');
    }

    expect(flow.edges.every((e) => e.data.isOnImpactPath && e.animated)).toBe(true);
  });
});

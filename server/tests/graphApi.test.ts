import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import type { GraphDataLoader } from '../src/services/dependencyGraph.service';

function createMockLoader(): GraphDataLoader & {
  loadServices: ReturnType<typeof vi.fn>;
  loadDependencies: ReturnType<typeof vi.fn>;
} {
  return {
    loadServices: vi.fn().mockResolvedValue([
      { serviceId: 'web', name: 'Web Frontend', status: 'active' },
      { serviceId: 'orders', name: 'Orders Service', status: 'active' },
      { serviceId: 'billing', name: 'Billing Service', status: 'deprecated' },
      { serviceId: 'docs', name: 'Docs Site', status: 'active' },
    ]),
    loadDependencies: vi.fn().mockResolvedValue([
      { serviceId: 'web', dependencyId: 'orders', dependencyType: 'runtime' },
      { serviceId: 'orders', dependencyId: 'billing', dependencyType: 'runtime' },
      { serviceId: 'web', dependencyId: 'billing', dependencyType: 'runtime' },
    ]),
  };
}

describe('Dependency graph REST API', () => {
  it('GET /api/graph returns serialized graph and loads data in a single batch', async () => {
    const loader = createMockLoader();
    const app = createApp({ environment: 'test', graphDataLoader: loader });

    const response = await request(app).get('/api/graph');

    expect(response.status).toBe(200);
    expect(loader.loadServices).toHaveBeenCalledTimes(1);
    expect(loader.loadDependencies).toHaveBeenCalledTimes(1);
    expect(response.body).toMatchObject({
      summary: {
        registeredServiceCount: 4,
        totalNodeCount: 4,
        edgeCount: 3,
        cycleCount: 0,
      },
      advisoryOnly: true,
      evidenceScope: 'declared_dependencies_only',
    });
    expect(response.body.reverseAdjacencyList.billing).toEqual(['orders', 'web']);
    expect(response.body.reactFlow.nodes).toHaveLength(4);
    expect(response.body.reactFlow.edges).toHaveLength(3);
  });

  it('GET /api/graph/impact/:serviceId returns direct, indirect, unaffected, and evidence', async () => {
    const loader = createMockLoader();
    const app = createApp({ environment: 'test', graphDataLoader: loader });

    const response = await request(app).get('/api/graph/impact/billing');

    expect(response.status).toBe(200);
    expect(loader.loadServices).toHaveBeenCalledTimes(1);
    expect(loader.loadDependencies).toHaveBeenCalledTimes(1);
    expect(response.body.targetServiceId).toBe('billing');
    expect(response.body.directDependents.map((d: { serviceId: string }) => d.serviceId)).toEqual([
      'orders',
      'web',
    ]);
    expect(response.body.indirectDependents).toEqual([]);
    expect(response.body.unaffectedRegisteredServices).toEqual(['docs']);
    expect(response.body.advisoryOnly).toBe(true);
    expect(response.body.reactFlow.nodes).toHaveLength(4);
  });

  it('GET /api/graph/impact/:serviceId returns 404 for unknown target service', async () => {
    const loader = createMockLoader();
    const app = createApp({ environment: 'test', graphDataLoader: loader });

    const response = await request(app).get('/api/graph/impact/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: {
        code: 'NOT_FOUND',
      },
    });
  });

  it('GET /api/graph/impact/:serviceId returns 400 when serviceId is whitespace only', async () => {
    const loader = createMockLoader();
    const app = createApp({ environment: 'test', graphDataLoader: loader });

    const response = await request(app).get('/api/graph/impact/%20%20');

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
      },
    });
  });
});

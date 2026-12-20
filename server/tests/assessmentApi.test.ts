import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { AssessmentSnapshotPayload } from '../src/analysis/assessmentEngine';
import { createApp } from '../src/app';
import { EvaluationSnapshot } from '../src/models';
import type { AssessmentSnapshotStore } from '../src/services/assessment.service';
import type { CoverageDataStore } from '../src/services/coverage.service';
import type { GraphDataLoader } from '../src/services/dependencyGraph.service';
import type { TrafficDataStore } from '../src/services/traffic.service';
import type { GraphDependencyInput, GraphServiceInput } from '../src/analysis/dependencyGraph';

function createMutableBackendHarness() {
  const services: GraphServiceInput[] = [
    { serviceId: 'legacy-billing', name: 'Legacy Billing', status: 'deprecated', owner: 'core' },
    { serviceId: 'orders-api', name: 'Orders API', status: 'active' },
  ];
  let dependencies: GraphDependencyInput[] = [
    { serviceId: 'orders-api', dependencyId: 'legacy-billing', dependencyType: 'runtime' },
  ];
  let totalRequests = 12;
  let coverageComplete = false;
  const snapshots = new Map<string, AssessmentSnapshotPayload>();

  const graphDataLoader: GraphDataLoader = {
    async loadServices() {
      return services.map((s) => ({ ...s }));
    },
    async loadDependencies() {
      return dependencies.map((d) => ({ ...d }));
    },
  };

  const trafficDataStore: TrafficDataStore = {
    async findExistingRequests() {
      return [];
    },
    async insertTrafficLogs() {},
    async insertCoverageRecords() {},
    async saveImportRecord(r) {
      return r;
    },
    async listImportRecords() {
      return [];
    },
    async findImportById() {
      return null;
    },
    async aggregateServiceTraffic() {
      return {
        totalRequests,
        totalErrors: 0,
        mostRecentRequestAt: totalRequests > 0 ? new Date('2026-12-10T12:00:00.000Z') : null,
        oldestRequestAt: totalRequests > 0 ? new Date('2026-12-02T12:00:00.000Z') : null,
        uniqueEndpointCount: totalRequests > 0 ? 1 : 0,
        perConsumer:
          totalRequests > 0
            ? [
                {
                  consumerId: 'orders-api',
                  requestCount: totalRequests,
                  errorCount: 0,
                  lastSeenAt: new Date('2026-12-10T12:00:00.000Z'),
                  methods: ['POST'],
                  endpoints: ['/v1/charges'],
                },
              ]
            : [],
        dailyTrends: [],
      };
    },
    async loadRegisteredServices() {
      return services.map((s) => ({ serviceId: s.serviceId, name: s.name ?? s.serviceId }));
    },
    async loadDeclaredConsumersForTarget(targetServiceId) {
      return dependencies.filter((d) => d.dependencyId === targetServiceId).map((d) => d.serviceId);
    },
  };

  const coverageDataStore: CoverageDataStore = {
    async loadCoverageForService(serviceId) {
      if (!coverageComplete) {
        return [];
      }
      return [
        {
          serviceId,
          project: 'core-platform',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: new Date('2026-12-01T00:00:00.000Z'),
          windowEnd: new Date('2026-12-16T00:00:00.000Z'),
          lastReportedAt: new Date('2026-12-16T05:00:00.000Z'),
          coveragePercent: 100,
          declaredBySource: true,
        },
      ];
    },
    async loadImportsForService() {
      return [];
    },
  };

  const assessmentSnapshotStore: AssessmentSnapshotStore = {
    async saveSnapshot(snapshot) {
      // Deep-clone on save so later mutations to external objects cannot touch stored history
      const frozen = structuredClone(snapshot);
      snapshots.set(frozen.assessmentId, frozen);
      return structuredClone(frozen);
    },
    async findSnapshotById(assessmentId) {
      const found = snapshots.get(assessmentId);
      return found ? structuredClone(found) : null;
    },
    async listSnapshots(query) {
      return Array.from(snapshots.values())
        .filter((s) => {
          if (query.serviceId && s.service.serviceId !== query.serviceId) return false;
          if (query.environment && s.environment !== query.environment) return false;
          if (query.project && s.project !== query.project) return false;
          if (query.status && s.status !== query.status) return false;
          return true;
        })
        .sort((a, b) => b.assessedAt.getTime() - a.assessedAt.getTime())
        .slice(0, query.limit)
        .map((s) => structuredClone(s));
    },
    async listOverlappingImportIds() {
      return coverageComplete ? ['imp-complete-1'] : [];
    },
  };

  return {
    app: createApp({
      environment: 'test',
      graphDataLoader,
      trafficDataStore,
      coverageDataStore,
      assessmentSnapshotStore,
      getNow: () => new Date('2026-12-16T06:00:00.000Z'),
    }),
    mutateToCleanState() {
      dependencies = [];
      totalRequests = 0;
      coverageComplete = true;
    },
  };
}

describe('Phase 5 Retirement Assessment REST API & Immutability', () => {
  it('runs, retrieves, lists, compares assessments, and preserves historical snapshots when data changes', async () => {
    const harness = createMutableBackendHarness();

    // 1. Run baseline assessment (BLOCKED + missing coverage)
    const firstRes = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-billing',
      project: 'core-platform',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-16T00:00:00.000Z',
    });

    expect(firstRes.status).toBe(201);
    expect(firstRes.body.assessment.status).toBe('BLOCKED');
    expect(firstRes.body.assessment.observedRequestCount).toBe(12);
    expect(firstRes.body.assessment.coverageLimitations).toHaveLength(1);
    const firstId = firstRes.body.assessment.assessmentId as string;

    // 2. Mutate underlying dependencies, traffic, and coverage
    harness.mutateToCleanState();

    // 3. Run second assessment (ELIGIBLE_FOR_REVIEW)
    const secondRes = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-billing',
      project: 'core-platform',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-16T00:00:00.000Z',
    });

    expect(secondRes.status).toBe(201);
    expect(secondRes.body.assessment.status).toBe('ELIGIBLE_FOR_REVIEW');
    expect(secondRes.body.assessment.advisoryOnly).toBe(true);
    expect(secondRes.body.assessment.requiresHumanReview).toBe(true);
    const secondId = secondRes.body.assessment.assessmentId as string;

    // 4. Historical snapshot #1 must remain completely unchanged
    const historicRes = await request(harness.app).get(`/api/assessments/${firstId}`);
    expect(historicRes.status).toBe(200);
    expect(historicRes.body.assessment.status).toBe('BLOCKED');
    expect(historicRes.body.assessment.observedRequestCount).toBe(12);
    expect(historicRes.body.assessment.directDependents).toHaveLength(1);

    // 5. History listing
    const listRes = await request(harness.app).get('/api/assessments?serviceId=legacy-billing');
    expect(listRes.status).toBe(200);
    expect(listRes.body.count).toBe(2);

    // 6. Compare two snapshots
    const compareRes = await request(harness.app).get(
      `/api/assessments/compare?baselineId=${firstId}&candidateId=${secondId}`,
    );
    expect(compareRes.status).toBe(200);
    expect(compareRes.body.comparison).toMatchObject({
      statusChanged: true,
      previousStatus: 'BLOCKED',
      currentStatus: 'ELIGIBLE_FOR_REVIEW',
      observedRequestDelta: -12,
      directDependentsResolved: ['orders-api'],
    });
  });

  it('prevents bypassing assessment rules via status overrides or snapshot modification endpoints', async () => {
    const harness = createMutableBackendHarness();

    // Attempt to pass status or advisoryOnly override directly
    const bypassStatus = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-billing',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-16T00:00:00.000Z',
      status: 'ELIGIBLE_FOR_REVIEW',
    });
    expect(bypassStatus.status).toBe(400);
    expect(bypassStatus.body.error.code).toBe('VALIDATION_ERROR');

    // Verify no PUT/PATCH/DELETE endpoints exist to mutate snapshots
    const patchRes = await request(harness.app)
      .patch('/api/assessments/some-id')
      .send({ status: 'ELIGIBLE_FOR_REVIEW' });
    expect(patchRes.status).toBe(404);

    const putRes = await request(harness.app)
      .put('/api/assessments/some-id')
      .send({ status: 'ELIGIBLE_FOR_REVIEW' });
    expect(putRes.status).toBe(404);

    // Verify Mongoose schema enforces immutability on status and advisory flags
    expect(EvaluationSnapshot.schema.path('status')?.options.immutable).toBe(true);
    expect(EvaluationSnapshot.schema.path('advisoryOnly')?.options.immutable).toBe(true);
    expect(EvaluationSnapshot.schema.path('snapshot')?.options.immutable).toBe(true);
  });

  it('returns 404 when assessing an unregistered service or comparing non-existent snapshots', async () => {
    const harness = createMutableBackendHarness();

    const missingService = await request(harness.app).post('/api/assessments').send({
      serviceId: 'non-existent',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-16T00:00:00.000Z',
    });
    expect(missingService.status).toBe(404);

    const missingCompare = await request(harness.app).get(
      '/api/assessments/compare?baselineId=missing-a&candidateId=missing-b',
    );
    expect(missingCompare.status).toBe(404);
  });
});

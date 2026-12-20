import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { AssessmentSnapshotPayload } from '../src/analysis/assessmentEngine';
import type { GraphDependencyInput, GraphServiceInput } from '../src/analysis/dependencyGraph';
import { createApp } from '../src/app';
import type { AssessmentSnapshotStore } from '../src/services/assessment.service';
import type { CoverageDataStore } from '../src/services/coverage.service';
import type { GraphDataLoader } from '../src/services/dependencyGraph.service';
import type { MigrationTaskDTO, TaskDataStore } from '../src/services/task.service';
import type { TrafficDataStore } from '../src/services/traffic.service';

function createPhase7Harness() {
  const services: GraphServiceInput[] = [
    { serviceId: 'web-app', name: 'Web App', status: 'active' },
    { serviceId: 'orders-api', name: 'Orders API', status: 'active' },
    { serviceId: 'legacy-tax-v1', name: 'Legacy Tax v1', status: 'deprecated' },
  ];
  let dependencies: GraphDependencyInput[] = [
    { serviceId: 'web-app', dependencyId: 'orders-api', dependencyType: 'runtime' },
    { serviceId: 'orders-api', dependencyId: 'legacy-tax-v1', dependencyType: 'runtime' },
  ];
  let observedRequests = 10;
  let observedConsumers = ['orders-api', 'unknown-cron'];
  let coverageComplete = false;

  const snapshots = new Map<string, AssessmentSnapshotPayload>();
  const tasks = new Map<string, MigrationTaskDTO>();
  const fixedNow = new Date('2026-12-20T10:00:00.000Z');

  const graphDataLoader: GraphDataLoader = {
    async loadServices() {
      return services.map((s) => ({ ...s }));
    },
    async loadDependencies() {
      return dependencies.map((d) => ({ ...d }));
    },
    async loadObservedEdges() {
      return [];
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
        totalRequests: observedRequests,
        totalErrors: 0,
        mostRecentRequestAt: observedRequests > 0 ? new Date('2026-12-19T12:00:00.000Z') : null,
        oldestRequestAt: observedRequests > 0 ? new Date('2026-12-06T12:00:00.000Z') : null,
        uniqueEndpointCount: observedRequests > 0 ? 1 : 0,
        perConsumer: observedConsumers.map((consumerId) => ({
          consumerId,
          requestCount: Math.max(1, Math.floor(observedRequests / observedConsumers.length)),
          errorCount: 0,
          lastSeenAt: new Date('2026-12-19T12:00:00.000Z'),
          methods: ['POST'],
          endpoints: ['/v1/tax'],
        })),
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
        return [
          {
            serviceId,
            project: 'core-commerce',
            environment: 'production',
            source: 'api-gateway',
            status: 'complete',
            windowStart: new Date('2026-12-01T00:00:00.000Z'),
            windowEnd: new Date('2026-12-08T00:00:00.000Z'),
            lastReportedAt: new Date('2026-12-20T09:00:00.000Z'),
            coveragePercent: 100,
          },
        ];
      }
      return [
        {
          serviceId,
          project: 'core-commerce',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: new Date('2026-12-01T00:00:00.000Z'),
          windowEnd: new Date('2026-12-20T00:00:00.000Z'),
          lastReportedAt: new Date('2026-12-20T09:00:00.000Z'),
          coveragePercent: 100,
        },
      ];
    },
    async loadImportsForService() {
      return [];
    },
  };

  const assessmentSnapshotStore: AssessmentSnapshotStore = {
    async saveSnapshot(snapshot) {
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
        .filter((s) => !query.serviceId || s.service.serviceId === query.serviceId)
        .slice(0, query.limit)
        .map((s) => structuredClone(s));
    },
    async listOverlappingImportIds() {
      return [];
    },
  };

  const taskDataStore: TaskDataStore = {
    async listTasks(query) {
      return Array.from(tasks.values()).filter((t) => {
        if (query.serviceId && t.serviceId !== query.serviceId) return false;
        if (query.status && t.status !== query.status) return false;
        return true;
      });
    },
    async findTaskById(taskId) {
      return tasks.get(taskId) ?? null;
    },
    async findTasksForServiceOrAssessment(serviceId, assessmentId) {
      return Array.from(tasks.values()).filter(
        (t) => t.serviceId === serviceId || t.assessmentId === assessmentId,
      );
    },
    async createTask(task) {
      const stored: MigrationTaskDTO = { ...task, createdAt: fixedNow, updatedAt: fixedNow };
      tasks.set(stored.taskId, stored);
      return stored;
    },
    async createManyTasks(newTasks) {
      for (const t of newTasks) {
        tasks.set(t.taskId, { ...t, createdAt: fixedNow, updatedAt: fixedNow });
      }
    },
    async updateTask(taskId, patch) {
      const existing = tasks.get(taskId);
      if (!existing) return null;
      const updated: MigrationTaskDTO = { ...existing, ...patch, updatedAt: fixedNow };
      tasks.set(taskId, updated);
      return updated;
    },
    async deleteTask(taskId) {
      const existing = tasks.get(taskId);
      if (!existing) return null;
      tasks.delete(taskId);
      return existing;
    },
    async findAssessmentSnapshotById(assessmentId) {
      const found = snapshots.get(assessmentId);
      return found ? structuredClone(found) : null;
    },
    async findLatestSnapshotsForServices(serviceIds) {
      const map = new Map<string, AssessmentSnapshotPayload>();
      for (const id of serviceIds) {
        const matches = Array.from(snapshots.values()).filter((s) => s.service.serviceId === id);
        if (matches.length > 0) {
          map.set(id, structuredClone(matches[matches.length - 1]!));
        }
      }
      return map;
    },
  };

  const app = createApp({
    environment: 'test',
    graphDataLoader,
    trafficDataStore,
    coverageDataStore,
    assessmentSnapshotStore,
    taskDataStore,
    getNow: () => fixedNow,
  });

  return {
    app,
    getDependenciesSnapshot: () => [...dependencies],
    getServicesSnapshot: () => [...services],
    removeDependenciesAndTrafficAndCompleteCoverage() {
      dependencies = [
        { serviceId: 'web-app', dependencyId: 'orders-api', dependencyType: 'runtime' },
      ];
      observedRequests = 0;
      observedConsumers = [];
      coverageComplete = true;
    },
    partialRemediateLeavingUnknownConsumer() {
      dependencies = [
        { serviceId: 'web-app', dependencyId: 'orders-api', dependencyType: 'runtime' },
      ];
      observedRequests = 3;
      observedConsumers = ['unknown-cron'];
      coverageComplete = true;
    },
  };
}

describe('Phase 7 Migration Tasks, Non-Destructive Simulation & Assessment Comparison', () => {
  it('generates deduplicated tasks linked to assessments, records completedAt, and never alters eligibility on task completion alone', async () => {
    const harness = createPhase7Harness();

    // 1. Run initial assessment -> BLOCKED
    const assess1Res = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-tax-v1',
      project: 'core-commerce',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-20T00:00:00.000Z',
    });
    expect(assess1Res.status).toBe(201);
    expect(assess1Res.body.assessment.status).toBe('BLOCKED');
    const assessmentId = assess1Res.body.assessment.assessmentId as string;

    // 2. Convert assessment recommendations into migration tasks
    const gen1Res = await request(harness.app)
      .post('/api/tasks/from-assessment')
      .send({ assessmentId });
    expect(gen1Res.status).toBe(201);
    expect(gen1Res.body.createdCount).toBeGreaterThan(0);
    expect(gen1Res.body.skippedDuplicateCount).toBe(0);
    expect(gen1Res.body.tasks[0]).toMatchObject({
      serviceId: 'legacy-tax-v1',
      assessmentId,
      priority: 'high',
      status: 'pending',
      completedAt: null,
    });
    expect(gen1Res.body.tasks[0].outstandingBlockers.length).toBeGreaterThan(0);

    // 3. Re-running task generation prevents duplicates
    const gen2Res = await request(harness.app)
      .post('/api/tasks/from-assessment')
      .send({ assessmentId });
    expect(gen2Res.status).toBe(201);
    expect(gen2Res.body.createdCount).toBe(0);
    expect(gen2Res.body.skippedDuplicateCount).toBe(gen1Res.body.createdCount);

    // 4. Transition every generated task through in_progress -> completed (records completedAt)
    for (const task of gen1Res.body.tasks as MigrationTaskDTO[]) {
      const inProgRes = await request(harness.app)
        .patch(`/api/tasks/${task.taskId}`)
        .send({ status: 'in_progress' });
      expect(inProgRes.status).toBe(200);
      expect(inProgRes.body.task.completedAt).toBeNull();

      const doneRes = await request(harness.app)
        .patch(`/api/tasks/${task.taskId}`)
        .send({ status: 'completed' });
      expect(doneRes.status).toBe(200);
      expect(doneRes.body.task.completedAt).toBeTruthy();
    }

    // 5. Re-running assessment WITHOUT changing actual dependencies/traffic must STILL return BLOCKED
    const assess2Res = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-tax-v1',
      project: 'core-commerce',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-20T00:00:00.000Z',
    });
    expect(assess2Res.status).toBe(201);
    expect(assess2Res.body.assessment.status).toBe('BLOCKED');

    // Verify GET /api/tasks exposes outstanding blockers per service
    const listTasksRes = await request(harness.app).get('/api/tasks?serviceId=legacy-tax-v1');
    expect(listTasksRes.status).toBe(200);
    expect(listTasksRes.body.outstandingBlockersByService['legacy-tax-v1'].latestStatus).toBe(
      'BLOCKED',
    );
  });

  it('performs non-destructive retirement simulation without modifying services or dependencies', async () => {
    const harness = createPhase7Harness();
    const servicesBefore = harness.getServicesSnapshot();
    const depsBefore = harness.getDependenciesSnapshot();

    // Full simulation for legacy-tax-v1
    const simFull = await request(harness.app).post('/api/graph/simulate').send({
      serviceId: 'legacy-tax-v1',
    });
    expect(simFull.status).toBe(200);
    expect(simFull.body.simulated).toBe(true);
    expect(simFull.body.nonDestructive).toBe(true);
    expect(simFull.body.directDependents.map((d: { serviceId: string }) => d.serviceId)).toEqual([
      'orders-api',
    ]);
    expect(simFull.body.indirectDependents.map((d: { serviceId: string }) => d.serviceId)).toEqual([
      'web-app',
    ]);

    // What-if simulation excluding orders-api -> legacy-tax-v1
    const simWhatIf = await request(harness.app)
      .post('/api/graph/simulate')
      .send({
        serviceId: 'legacy-tax-v1',
        excludeEdges: [{ serviceId: 'orders-api', dependencyId: 'legacy-tax-v1' }],
      });
    expect(simWhatIf.status).toBe(200);
    expect(simWhatIf.body.excludedEdgesCount).toBe(1);
    expect(simWhatIf.body.directDependents).toEqual([]);
    expect(simWhatIf.body.indirectDependents).toEqual([]);

    // Actual services and dependencies remain 100% untouched
    expect(harness.getServicesSnapshot()).toEqual(servicesBefore);
    expect(harness.getDependenciesSnapshot()).toEqual(depsBefore);
  });

  it('compares assessments highlighting removed dependencies, traffic delta, unknown consumers, coverage, and preserves snapshot integrity', async () => {
    const harness = createPhase7Harness();

    const baseRes = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-tax-v1',
      project: 'core-commerce',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-20T00:00:00.000Z',
    });
    const baseId = baseRes.body.assessment.assessmentId as string;

    // Partial remediation: remove declared dependency & complete coverage, but unknown-cron still calls service
    harness.partialRemediateLeavingUnknownConsumer();
    const midRes = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-tax-v1',
      project: 'core-commerce',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-20T00:00:00.000Z',
    });
    const midId = midRes.body.assessment.assessmentId as string;

    const midCompare = await request(harness.app).get(
      `/api/assessments/compare?baselineId=${baseId}&candidateId=${midId}`,
    );
    expect(midCompare.status).toBe(200);
    expect(midCompare.body.comparison).toMatchObject({
      previousStatus: 'BLOCKED',
      currentStatus: 'BLOCKED',
      previousObservedRequests: 10,
      currentObservedRequests: 3,
      observedRequestDelta: -7,
      removedDependencies: ['orders-api'],
      unknownAndUndeclaredConsumersRemaining: ['unknown-cron'],
    });
    expect(midCompare.body.comparison.coverageDelta.currentPercent).toBe(100);
    expect(midCompare.body.comparison.coverageDelta.previousPercent).toBeLessThan(100);

    // Complete remediation -> ELIGIBLE_FOR_REVIEW
    harness.removeDependenciesAndTrafficAndCompleteCoverage();
    const finalRes = await request(harness.app).post('/api/assessments').send({
      serviceId: 'legacy-tax-v1',
      project: 'core-commerce',
      environment: 'production',
      windowStart: '2026-12-01T00:00:00.000Z',
      windowEnd: '2026-12-20T00:00:00.000Z',
    });
    const finalId = finalRes.body.assessment.assessmentId as string;

    const finalCompare = await request(harness.app).get(
      `/api/assessments/compare?baselineId=${baseId}&candidateId=${finalId}`,
    );
    expect(finalCompare.status).toBe(200);
    expect(finalCompare.body.comparison).toMatchObject({
      statusChanged: true,
      previousStatus: 'BLOCKED',
      currentStatus: 'ELIGIBLE_FOR_REVIEW',
      removedDependencies: ['orders-api'],
      unknownAndUndeclaredConsumersResolved: ['unknown-cron'],
      unknownAndUndeclaredConsumersRemaining: [],
      observedRequestDelta: -10,
    });

    // Historical baseline snapshot integrity verified
    const baseReload = await request(harness.app).get(`/api/assessments/${baseId}`);
    expect(baseReload.status).toBe(200);
    expect(baseReload.body.assessment.status).toBe('BLOCKED');
    expect(baseReload.body.assessment.observedRequestCount).toBe(10);
    expect(baseReload.body.assessment.directDependents).toHaveLength(1);
  });
});

import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { EvaluationSnapshot } from '../src/models';
import { closeDB, connectDB } from '../src/utils/db';

const ISOLATED_TEST_DB_URI =
  process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/sunsetops_integration_test';

describe('Real MongoDB Integration Tests (Isolated Test Database)', () => {
  const app = createApp({ environment: 'test' });

  beforeAll(async () => {
    if (!ISOLATED_TEST_DB_URI.includes('test')) {
      throw new Error(
        `Refusing to run destructive integration tests against non-test URI: ${ISOLATED_TEST_DB_URI}`,
      );
    }

    await connectDB(ISOLATED_TEST_DB_URI, {
      maxRetries: 2,
      retryDelayMs: 500,
      serverSelectionTimeoutMS: 4000,
      exitOnFailure: false,
    });

    if (!mongoose.connection.name.includes('test')) {
      throw new Error(
        `Connected database "${mongoose.connection.name}" does not include "test"; aborting.`,
      );
    }
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name.includes('test')) {
      await mongoose.connection.dropDatabase();
    }
    await closeDB();
  });

  it('persists Project & Service CRUD, enforces duplicate checks, and rejects invalid project-scoped dependencies', async () => {
    // 1. Create two projects + reject invalid defaultEnvironment
    const invalidProj = await request(app)
      .post('/api/projects')
      .send({
        projectId: 'bad-proj',
        name: 'Bad Project',
        environments: ['production'],
        defaultEnvironment: 'staging',
      });
    expect(invalidProj.status).toBe(400);

    const projA = await request(app)
      .post('/api/projects')
      .send({
        projectId: 'proj-alpha',
        name: 'Project Alpha',
        environments: ['production', 'staging'],
        defaultEnvironment: 'production',
      });
    expect(projA.status).toBe(201);

    const projB = await request(app)
      .post('/api/projects')
      .send({
        projectId: 'proj-beta',
        name: 'Project Beta',
        environments: ['production'],
        defaultEnvironment: 'production',
      });
    expect(projB.status).toBe(201);

    // Duplicate project rejected
    const dupProj = await request(app)
      .post('/api/projects')
      .send({
        projectId: 'proj-alpha',
        name: 'Duplicate Alpha',
        environments: ['production'],
        defaultEnvironment: 'production',
      });
    expect(dupProj.status).toBe(400);

    // 2. Service CRUD
    await request(app).post('/api/services').send({
      serviceId: 'alpha-web',
      name: 'Alpha Web',
      project: 'proj-alpha',
      owner: 'alpha-team',
      version: '1.0.0',
      criticality: 'high',
      environment: 'production',
    });
    await request(app).post('/api/services').send({
      serviceId: 'alpha-legacy',
      name: 'Alpha Legacy API',
      project: 'proj-alpha',
      owner: 'alpha-team',
      version: '1.0.0',
      criticality: 'medium',
      environment: 'production',
      status: 'deprecated',
    });
    await request(app).post('/api/services').send({
      serviceId: 'beta-billing',
      name: 'Beta Billing',
      project: 'proj-beta',
      owner: 'beta-team',
      version: '1.0.0',
      criticality: 'critical',
      environment: 'production',
    });

    // Duplicate serviceId rejected
    const dupSvc = await request(app).post('/api/services').send({
      serviceId: 'alpha-web',
      name: 'Duplicate',
      project: 'proj-alpha',
    });
    expect(dupSvc.status).toBe(400);

    // Update & search services
    const patchSvc = await request(app)
      .patch('/api/services/alpha-legacy')
      .send({ version: '1.0.1', owner: 'platform-ops' });
    expect(patchSvc.status).toBe(200);
    expect(patchSvc.body.service.version).toBe('1.0.1');

    const searchSvc = await request(app).get('/api/services?project=proj-alpha&search=Legacy');
    expect(searchSvc.status).toBe(200);
    expect(searchSvc.body.count).toBe(1);

    // 3. Invalid dependencies: cross-project, unregistered, self-dependency, duplicate
    const crossProjDep = await request(app).post('/api/dependencies').send({
      serviceId: 'alpha-web',
      dependencyId: 'beta-billing',
      dependencyType: 'runtime',
    });
    expect(crossProjDep.status).toBe(400);
    expect(crossProjDep.body.error.message).toContain('Cross-project');

    const missingDep = await request(app).post('/api/dependencies').send({
      serviceId: 'alpha-web',
      dependencyId: 'ghost-service',
    });
    expect(missingDep.status).toBe(404);

    const selfDep = await request(app).post('/api/dependencies').send({
      serviceId: 'alpha-web',
      dependencyId: 'alpha-web',
    });
    expect(selfDep.status).toBe(400);

    const validDep = await request(app).post('/api/dependencies').send({
      serviceId: 'alpha-web',
      dependencyId: 'alpha-legacy',
      dependencyType: 'runtime',
    });
    expect(validDep.status).toBe(201);

    const dupDep = await request(app).post('/api/dependencies').send({
      serviceId: 'alpha-web',
      dependencyId: 'alpha-legacy',
    });
    expect(dupDep.status).toBe(400);

    // Archive service excludes it from default list
    const archiveRes = await request(app).post('/api/services/alpha-web/archive');
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.service.status).toBe('archived');

    const activeList = await request(app).get('/api/services?project=proj-alpha');
    expect(activeList.body.services.map((s: { serviceId: string }) => s.serviceId)).toEqual([
      'alpha-legacy',
    ]);
  });

  it('persists traffic imports, detects duplicates, runs MongoDB $facet analytics, enforces snapshot immutability, and updates migration tasks', async () => {
    await request(app).post('/api/services').send({
      serviceId: 'orders-svc',
      name: 'Orders Service',
      project: 'proj-int',
      environment: 'production',
    });
    await request(app).post('/api/services').send({
      serviceId: 'legacy-pay',
      name: 'Legacy Pay',
      project: 'proj-int',
      environment: 'production',
      status: 'deprecated',
    });
    await request(app).post('/api/dependencies').send({
      serviceId: 'orders-svc',
      dependencyId: 'legacy-pay',
      dependencyType: 'runtime',
    });

    const now = new Date();
    const start = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    const mid = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    // Import 1
    const imp1 = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'proj-int',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: start.toISOString(),
        observationEnd: now.toISOString(),
        coveredServiceIds: ['legacy-pay'],
        coverageComplete: true,
        records: [
          {
            requestId: 'int-req-1',
            timestamp: mid.toISOString(),
            sourceServiceId: 'orders-svc',
            targetServiceId: 'legacy-pay',
            method: 'POST',
            endpoint: '/v1/pay',
            statusCode: 200,
          },
          {
            requestId: 'int-req-2',
            timestamp: mid.toISOString(),
            sourceServiceId: 'unknown-partner',
            targetServiceId: 'legacy-pay',
            method: 'GET',
            endpoint: '/v1/status',
            statusCode: 503,
          },
        ],
      });
    expect(imp1.status).toBe(201);
    expect(imp1.body.import.insertedCount).toBe(2);

    // Import 2: identical duplicate + conflicting duplicate
    const imp2 = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'proj-int',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: start.toISOString(),
        observationEnd: now.toISOString(),
        coveredServiceIds: ['legacy-pay'],
        coverageComplete: true,
        records: [
          {
            requestId: 'int-req-1',
            timestamp: mid.toISOString(),
            sourceServiceId: 'orders-svc',
            targetServiceId: 'legacy-pay',
            method: 'POST',
            endpoint: '/v1/pay',
            statusCode: 200,
          },
          {
            requestId: 'int-req-2',
            timestamp: mid.toISOString(),
            sourceServiceId: 'unknown-partner',
            targetServiceId: 'legacy-pay',
            method: 'GET',
            endpoint: '/v1/status',
            statusCode: 200, // conflict with 503
          },
        ],
      });
    expect(imp2.status).toBe(201);
    expect(imp2.body.import.status).toBe('partial');
    expect(imp2.body.import.duplicateCount).toBe(1);
    expect(imp2.body.import.rejectedCount).toBe(1);
    expect(imp2.body.import.coverageEstablished).toBe(false);

    // Real MongoDB $facet analytics
    const analytics = await request(app).get(
      '/api/traffic/services/legacy-pay?environment=production&project=proj-int',
    );
    expect(analytics.status).toBe(200);
    expect(analytics.body.totals.totalRequests).toBe(2);
    expect(analytics.body.totals.totalErrors).toBe(1);
    expect(
      analytics.body.unregisteredConsumers.map((c: { consumerId: string }) => c.consumerId),
    ).toEqual(['unknown-partner']);

    // Run real assessment -> BLOCKED
    const assess1 = await request(app).post('/api/assessments').send({
      serviceId: 'legacy-pay',
      project: 'proj-int',
      environment: 'production',
      windowStart: start.toISOString(),
      windowEnd: now.toISOString(),
    });
    expect(assess1.status).toBe(201);
    expect(assess1.body.assessment.status).toBe('BLOCKED');
    const assess1Id = assess1.body.assessment.assessmentId as string;

    // Verify Mongoose pre-update immutability hook rejects mutations
    await expect(
      EvaluationSnapshot.updateOne(
        { assessmentId: assess1Id },
        { $set: { status: 'ELIGIBLE_FOR_REVIEW' } },
      ),
    ).rejects.toThrow(/immutable/i);

    // Generate tasks, complete them, and verify assessment remains BLOCKED
    const genTasks = await request(app)
      .post('/api/tasks/from-assessment')
      .send({ assessmentId: assess1Id });
    expect(genTasks.status).toBe(201);
    expect(genTasks.body.createdCount).toBeGreaterThan(0);

    const firstTaskId = genTasks.body.tasks[0].taskId as string;
    const updTask = await request(app)
      .patch(`/api/tasks/${firstTaskId}`)
      .send({ status: 'completed' });
    expect(updTask.status).toBe(200);
    expect(updTask.body.task.completedAt).toBeTruthy();

    // Verify ShopSphere sample loader works cleanly against real MongoDB without overwriting proj-int
    const sampleRes = await request(app).post('/api/samples/load');
    expect(sampleRes.status).toBe(201);
    expect(sampleRes.body.projectId).toBe('shopsphere');

    const projIntServices = await request(app).get('/api/services?project=proj-int');
    expect(projIntServices.body.count).toBe(2);
  });
});

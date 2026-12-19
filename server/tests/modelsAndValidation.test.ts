import { describe, expect, it } from 'vitest';
import { Coverage, Dependency, EvaluationSnapshot, Service, TrafficLog } from '../src/models';
import {
  createCoverageSchema,
  createDependencySchema,
  createEvaluationSnapshotSchema,
  createServiceSchema,
  createTrafficLogSchema,
} from '../src/validation';

describe('Mongoose models and index definitions', () => {
  it('defines expected unique and compound indexes without errors', () => {
    const serviceIndexes = Service.schema.indexes();
    expect(serviceIndexes).toContainEqual([
      { serviceId: 1 },
      expect.objectContaining({ unique: true }),
    ]);

    const dependencyIndexes = Dependency.schema.indexes();
    expect(dependencyIndexes).toContainEqual([
      { serviceId: 1, dependencyId: 1 },
      expect.objectContaining({ unique: true }),
    ]);

    const trafficIndexes = TrafficLog.schema.indexes();
    expect(trafficIndexes).toContainEqual([{ serviceId: 1, timestamp: -1 }, expect.any(Object)]);

    const coverageIndexes = Coverage.schema.indexes();
    expect(coverageIndexes).toContainEqual([
      { serviceId: 1, source: 1, windowEnd: -1 },
      expect.any(Object),
    ]);

    const snapshotIndexes = EvaluationSnapshot.schema.indexes();
    expect(snapshotIndexes).toContainEqual([{ serviceId: 1, evaluatedAt: -1 }, expect.any(Object)]);
  });

  it('enforces advisory-only human review defaults on EvaluationSnapshot', () => {
    const snapshot = new EvaluationSnapshot({
      serviceId: 'billing-v1',
      verdict: 'blocked',
      summary: 'Active traffic remains',
      reasons: ['Observed 120 requests'],
      evidence: {
        declaredDependencyCount: 1,
        observedRequestCount: 120,
        unknownConsumerCount: 2,
        requiredCoverageComplete: true,
        missingCoverageSources: [],
      },
    });

    expect(snapshot.advisoryOnly).toBe(true);
    expect(snapshot.requiresHumanReview).toBe(true);
  });
});

describe('Zod request validation schemas', () => {
  it('validates valid Service payloads and rejects empty name', () => {
    expect(createServiceSchema.parse({ serviceId: 'svc-1', name: 'Payments API' })).toMatchObject({
      serviceId: 'svc-1',
      name: 'Payments API',
      environment: 'production',
      status: 'active',
    });

    expect(createServiceSchema.safeParse({ serviceId: 'svc-1', name: '' }).success).toBe(false);
  });

  it('rejects self-referencing dependencies', () => {
    expect(
      createDependencySchema.safeParse({
        serviceId: 'svc-1',
        dependencyId: 'svc-1',
      }).success,
    ).toBe(false);

    expect(
      createDependencySchema.safeParse({
        serviceId: 'svc-1',
        dependencyId: 'svc-2',
      }).success,
    ).toBe(true);
  });

  it('rejects negative traffic counts and invalid coverage ranges', () => {
    expect(
      createTrafficLogSchema.safeParse({
        serviceId: 'svc-1',
        timestamp: '2026-12-19T10:00:00Z',
        requestCount: -5,
        source: 'api_gateway',
      }).success,
    ).toBe(false);

    expect(
      createCoverageSchema.safeParse({
        serviceId: 'svc-1',
        source: 'api_gateway',
        coveragePercent: 105,
        windowStart: '2026-12-01T00:00:00Z',
        windowEnd: '2026-12-19T00:00:00Z',
        lastReportedAt: '2026-12-19T00:00:00Z',
        status: 'complete',
      }).success,
    ).toBe(false);

    expect(
      createCoverageSchema.safeParse({
        serviceId: 'svc-1',
        source: 'api_gateway',
        coveragePercent: 100,
        windowStart: '2026-12-19T00:00:00Z',
        windowEnd: '2026-12-01T00:00:00Z',
        lastReportedAt: '2026-12-19T00:00:00Z',
        status: 'complete',
      }).success,
    ).toBe(false);
  });

  it('enforces advisoryOnly and requiresHumanReview literals on EvaluationSnapshot schema', () => {
    const basePayload = {
      serviceId: 'svc-1',
      verdict: 'eligible_for_review',
      summary: 'No dependencies or traffic with full coverage',
      evidence: {
        declaredDependencyCount: 0,
        observedRequestCount: 0,
        unknownConsumerCount: 0,
        requiredCoverageComplete: true,
        missingCoverageSources: [],
      },
    };

    expect(createEvaluationSnapshotSchema.safeParse(basePayload).success).toBe(true);
    expect(
      createEvaluationSnapshotSchema.safeParse({ ...basePayload, advisoryOnly: false }).success,
    ).toBe(false);
    expect(
      createEvaluationSnapshotSchema.safeParse({
        ...basePayload,
        requiresHumanReview: false,
      }).success,
    ).toBe(false);
  });
});

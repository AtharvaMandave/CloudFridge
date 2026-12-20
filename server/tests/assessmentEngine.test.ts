import { describe, expect, it } from 'vitest';
import {
  compareAssessments,
  evaluateServiceRetirement,
  type EvaluateRetirementInput,
} from '../src/analysis/assessmentEngine';
import { analyzeRemovalImpact, buildDependencyGraph } from '../src/analysis/dependencyGraph';
import {
  analyzeMonitoringCoverage,
  COVERAGE_SOURCE_DISCLAIMER,
} from '../src/analysis/monitoringCoverage';
import type { ServiceTrafficAnalyticsResponse } from '../src/services/traffic.service';

const WINDOW_START = new Date('2026-12-01T00:00:00.000Z');
const WINDOW_END = new Date('2026-12-16T00:00:00.000Z'); // 15 days (>= 14 days default)
const AS_OF_DATE = new Date('2026-12-16T06:00:00.000Z');

function makeCleanTraffic(serviceId = 'legacy-billing'): ServiceTrafficAnalyticsResponse {
  return {
    serviceId,
    isRegisteredService: true,
    serviceName: 'Legacy Billing',
    project: 'core-platform',
    environment: 'production',
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
    totals: {
      totalRequests: 0,
      totalErrors: 0,
      mostRecentRequestAt: null,
      oldestRequestAt: null,
      uniqueEndpointCount: 0,
      uniqueConsumerCount: 0,
    },
    consumers: [],
    unregisteredConsumers: [],
    undeclaredConsumers: [],
    declaredConsumers: [],
    dailyTrends: [],
    evidenceNote: 'Observed traffic summary',
  };
}

function makeCompleteCoverage(serviceId = 'legacy-billing') {
  return analyzeMonitoringCoverage(
    {
      serviceId,
      project: 'core-platform',
      environment: 'production',
      windowStart: WINDOW_START,
      windowEnd: WINDOW_END,
      asOfDate: AS_OF_DATE,
      maxStalenessHours: 24,
    },
    [
      {
        serviceId,
        project: 'core-platform',
        environment: 'production',
        source: 'api-gateway',
        status: 'complete',
        windowStart: WINDOW_START,
        windowEnd: WINDOW_END,
        lastReportedAt: new Date('2026-12-16T05:00:00.000Z'),
      },
    ],
  );
}

function makeCleanBaseInput(): EvaluateRetirementInput {
  const graph = buildDependencyGraph([{ serviceId: 'legacy-billing', name: 'Legacy Billing' }], []);
  return {
    assessmentId: 'assess-base',
    assessedAt: AS_OF_DATE,
    project: 'core-platform',
    environment: 'production',
    windowStart: WINDOW_START,
    windowEnd: WINDOW_END,
    requiredObservationDays: 14,
    service: {
      serviceId: 'legacy-billing',
      name: 'Legacy Billing',
      isRegistered: true,
      status: 'deprecated',
      owner: 'payments-team',
    },
    dependencyImpact: analyzeRemovalImpact(graph, 'legacy-billing'),
    trafficAnalytics: makeCleanTraffic('legacy-billing'),
    coverageAnalysis: makeCompleteCoverage('legacy-billing'),
    trafficImportIds: ['imp-1'],
    dependencyEdgeCount: 0,
  };
}

describe('Retirement assessment decision engine (pure function)', () => {
  it('returns ELIGIBLE_FOR_REVIEW when zero blockers and complete valid coverage meet required period', () => {
    const result = evaluateServiceRetirement(makeCleanBaseInput());

    expect(result.status).toBe('ELIGIBLE_FOR_REVIEW');
    expect(result.blockingConditions).toEqual([]);
    expect(result.coverageLimitations).toEqual([]);
    expect(result.observedRequestCount).toBe(0);
    expect(result.directDependents).toEqual([]);
    expect(result.indirectDependents).toEqual([]);
    expect(result.advisoryOnly).toBe(true);
    expect(result.requiresHumanReview).toBe(true);
    expect(result.automaticShutdownAllowed).toBe(false);
    expect(result.observationWindow.meetsMinimumDuration).toBe(true);
    expect(result.coverageStatus.evidenceSourceDisclaimer).toBe(COVERAGE_SOURCE_DISCLAIMER);
    expect(result.suggestedNextActions.some((a) => a.toLowerCase().includes('human'))).toBe(true);
    expect(result.establishedVsUncertain.established.length).toBeGreaterThan(0);
    expect(result.establishedVsUncertain.uncertain.length).toBeGreaterThan(0);
    // Verify no arbitrary percentage safety score fields exist
    expect(result).not.toHaveProperty('safetyScore');
    expect(result).not.toHaveProperty('score');
  });

  it('returns BLOCKED when declared direct and indirect dependents remain, recording shortest paths', () => {
    const graph = buildDependencyGraph(
      [
        { serviceId: 'web-app', name: 'Web App' },
        { serviceId: 'orders-api', name: 'Orders API' },
        { serviceId: 'legacy-billing', name: 'Legacy Billing' },
      ],
      [
        { serviceId: 'web-app', dependencyId: 'orders-api' },
        { serviceId: 'orders-api', dependencyId: 'legacy-billing' },
      ],
    );

    const input = makeCleanBaseInput();
    input.dependencyImpact = analyzeRemovalImpact(graph, 'legacy-billing');

    const result = evaluateServiceRetirement(input);

    expect(result.status).toBe('BLOCKED');
    expect(result.blockingConditions.map((b) => b.code)).toEqual(['REMAINING_DIRECT_CONSUMERS']);
    expect(result.directDependents.map((d) => d.serviceId)).toEqual(['orders-api']);
    expect(result.indirectDependents.map((d) => d.serviceId)).toEqual(['web-app']);
    expect(result.dependencyPaths).toHaveLength(2);
    expect(result.suggestedNextActions[0]).toContain('orders-api');
  });

  it('returns BLOCKED when runtime requests are observed, including unregistered & undeclared consumers', () => {
    const input = makeCleanBaseInput();
    input.trafficAnalytics = {
      ...makeCleanTraffic('legacy-billing'),
      totals: {
        totalRequests: 17,
        totalErrors: 1,
        mostRecentRequestAt: new Date('2026-12-15T12:00:00.000Z'),
        oldestRequestAt: new Date('2026-12-10T08:00:00.000Z'),
        uniqueEndpointCount: 2,
        uniqueConsumerCount: 2,
      },
      consumers: [
        {
          consumerId: 'shadow-script',
          requestCount: 10,
          errorCount: 0,
          lastSeenAt: new Date('2026-12-15T12:00:00.000Z'),
          methods: ['GET'],
          endpoints: ['/v1/invoices'],
          classification: 'unregistered_consumer',
          isRegisteredService: false,
          hasDeclaredDependency: false,
          consumerName: null,
          explanation: 'Unknown caller',
        },
        {
          consumerId: 'reporting-api',
          requestCount: 7,
          errorCount: 1,
          lastSeenAt: new Date('2026-12-14T10:00:00.000Z'),
          methods: ['POST'],
          endpoints: ['/v1/export'],
          classification: 'undeclared_consumer',
          isRegisteredService: true,
          hasDeclaredDependency: false,
          consumerName: 'Reporting API',
          explanation: 'Undeclared registered caller',
        },
      ],
      unregisteredConsumers: [
        {
          consumerId: 'shadow-script',
          requestCount: 10,
          errorCount: 0,
          lastSeenAt: new Date('2026-12-15T12:00:00.000Z'),
          methods: ['GET'],
          endpoints: ['/v1/invoices'],
          classification: 'unregistered_consumer',
          isRegisteredService: false,
          hasDeclaredDependency: false,
          consumerName: null,
          explanation: 'Unknown caller',
        },
      ],
      undeclaredConsumers: [
        {
          consumerId: 'reporting-api',
          requestCount: 7,
          errorCount: 1,
          lastSeenAt: new Date('2026-12-14T10:00:00.000Z'),
          methods: ['POST'],
          endpoints: ['/v1/export'],
          classification: 'undeclared_consumer',
          isRegisteredService: true,
          hasDeclaredDependency: false,
          consumerName: 'Reporting API',
          explanation: 'Undeclared registered caller',
        },
      ],
    };

    const result = evaluateServiceRetirement(input);

    expect(result.status).toBe('BLOCKED');
    expect(result.blockingConditions.map((b) => b.code)).toEqual([
      'OBSERVED_RUNTIME_TRAFFIC',
      'ACTIVE_UNREGISTERED_CONSUMERS',
      'ACTIVE_UNDECLARED_CONSUMERS',
    ]);
    expect(result.observedRequestCount).toBe(17);
    expect(result.unknownAndUndeclaredConsumers.unregisteredConsumers).toHaveLength(1);
    expect(result.unknownAndUndeclaredConsumers.undeclaredConsumers).toHaveLength(1);
    expect(result.suggestedNextActions.some((a) => a.includes('shadow-script'))).toBe(true);
    expect(result.suggestedNextActions.some((a) => a.includes('reporting-api'))).toBe(true);
  });

  it('gives BLOCKED precedence over missing coverage while still exposing coverage limitations', () => {
    const graph = buildDependencyGraph(
      [{ serviceId: 'orders-api' }, { serviceId: 'legacy-billing' }],
      [{ serviceId: 'orders-api', dependencyId: 'legacy-billing' }],
    );

    const missingCoverage = analyzeMonitoringCoverage(
      {
        serviceId: 'legacy-billing',
        project: 'core-platform',
        environment: 'production',
        windowStart: WINDOW_START,
        windowEnd: new Date('2026-12-05T00:00:00.000Z'), // also too short (4 days)
        asOfDate: AS_OF_DATE,
      },
      [],
    );

    const input = makeCleanBaseInput();
    input.windowEnd = new Date('2026-12-05T00:00:00.000Z');
    input.dependencyImpact = analyzeRemovalImpact(graph, 'legacy-billing');
    input.coverageAnalysis = missingCoverage;

    const result = evaluateServiceRetirement(input);

    expect(result.status).toBe('BLOCKED');
    expect(result.blockingConditions).toHaveLength(1);
    expect(result.coverageLimitations.map((l) => l.code)).toEqual([
      'OBSERVATION_WINDOW_TOO_SHORT',
      'MISSING_MONITORING_COVERAGE',
    ]);
    expect(result.summary).toContain('coverage limitation');
  });

  it('returns INSUFFICIENT_EVIDENCE for missing, partial/gapped, outdated, failed-import, or too-short coverage', () => {
    // 1. Missing coverage
    const missingInput = makeCleanBaseInput();
    missingInput.coverageAnalysis = analyzeMonitoringCoverage(
      {
        serviceId: 'legacy-billing',
        environment: 'production',
        windowStart: WINDOW_START,
        windowEnd: WINDOW_END,
        asOfDate: AS_OF_DATE,
      },
      [],
    );
    expect(evaluateServiceRetirement(missingInput).status).toBe('INSUFFICIENT_EVIDENCE');

    // 2. Partial coverage with gap
    const partialInput = makeCleanBaseInput();
    partialInput.coverageAnalysis = analyzeMonitoringCoverage(
      {
        serviceId: 'legacy-billing',
        environment: 'production',
        windowStart: WINDOW_START,
        windowEnd: WINDOW_END,
        asOfDate: AS_OF_DATE,
      },
      [
        {
          serviceId: 'legacy-billing',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: WINDOW_START,
          windowEnd: new Date('2026-12-10T00:00:00.000Z'),
          lastReportedAt: new Date('2026-12-16T05:00:00.000Z'),
        },
      ],
    );
    const partialResult = evaluateServiceRetirement(partialInput);
    expect(partialResult.status).toBe('INSUFFICIENT_EVIDENCE');
    expect(partialResult.coverageLimitations.map((l) => l.code)).toContain(
      'INCOMPLETE_MONITORING_COVERAGE',
    );

    // 3. Outdated coverage
    const outdatedInput = makeCleanBaseInput();
    outdatedInput.coverageAnalysis = analyzeMonitoringCoverage(
      {
        serviceId: 'legacy-billing',
        environment: 'production',
        windowStart: WINDOW_START,
        windowEnd: WINDOW_END,
        asOfDate: new Date('2026-12-25T00:00:00.000Z'),
        maxStalenessHours: 24,
      },
      [
        {
          serviceId: 'legacy-billing',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: WINDOW_START,
          windowEnd: WINDOW_END,
          lastReportedAt: new Date('2026-12-16T00:00:00.000Z'),
        },
      ],
    );
    const outdatedResult = evaluateServiceRetirement(outdatedInput);
    expect(outdatedResult.status).toBe('INSUFFICIENT_EVIDENCE');
    expect(outdatedResult.coverageLimitations.map((l) => l.code)).toContain(
      'OUTDATED_MONITORING_COVERAGE',
    );

    // 4. Observation window shorter than requiredObservationDays
    const shortEnd = new Date('2026-12-08T00:00:00.000Z'); // 7 days < 14 days
    const shortInput = makeCleanBaseInput();
    shortInput.windowEnd = shortEnd;
    shortInput.coverageAnalysis = analyzeMonitoringCoverage(
      {
        serviceId: 'legacy-billing',
        environment: 'production',
        windowStart: WINDOW_START,
        windowEnd: shortEnd,
        asOfDate: new Date('2026-12-08T02:00:00.000Z'),
      },
      [
        {
          serviceId: 'legacy-billing',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: WINDOW_START,
          windowEnd: shortEnd,
          lastReportedAt: new Date('2026-12-08T01:00:00.000Z'),
        },
      ],
    );
    const shortResult = evaluateServiceRetirement(shortInput);
    expect(shortResult.status).toBe('INSUFFICIENT_EVIDENCE');
    expect(shortResult.observationWindow.meetsMinimumDuration).toBe(false);
    expect(shortResult.coverageLimitations.map((l) => l.code)).toContain(
      'OBSERVATION_WINDOW_TOO_SHORT',
    );

    // 5. Complete coverage window undermined by an overlapping partial import
    const badImportInput = makeCleanBaseInput();
    badImportInput.coverageAnalysis = analyzeMonitoringCoverage(
      {
        serviceId: 'legacy-billing',
        project: 'core-platform',
        environment: 'production',
        windowStart: WINDOW_START,
        windowEnd: WINDOW_END,
        asOfDate: AS_OF_DATE,
      },
      [
        {
          serviceId: 'legacy-billing',
          project: 'core-platform',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: WINDOW_START,
          windowEnd: WINDOW_END,
          lastReportedAt: new Date('2026-12-16T05:00:00.000Z'),
        },
      ],
      [
        {
          importId: 'imp-partial',
          project: 'core-platform',
          environment: 'production',
          monitoringSource: 'istio-mesh',
          observationStart: WINDOW_START,
          observationEnd: WINDOW_END,
          coveredServiceIds: ['legacy-billing'],
          coverageCompleteDeclared: true,
          coverageEstablished: false,
          status: 'partial',
        },
      ],
    );
    const badImportResult = evaluateServiceRetirement(badImportInput);
    expect(badImportResult.status).toBe('INSUFFICIENT_EVIDENCE');
    expect(badImportResult.coverageLimitations.map((l) => l.code)).toContain(
      'INCOMPLETE_OR_FAILED_IMPORTS',
    );
  });

  it('compares two assessments accurately across status, dependents, traffic, and coverage', () => {
    const graphWithDep = buildDependencyGraph(
      [{ serviceId: 'orders-api' }, { serviceId: 'legacy-billing' }],
      [{ serviceId: 'orders-api', dependencyId: 'legacy-billing' }],
    );
    const baselineInput = makeCleanBaseInput();
    baselineInput.assessmentId = 'assess-1';
    baselineInput.assessedAt = new Date('2026-12-01T00:00:00.000Z');
    baselineInput.dependencyImpact = analyzeRemovalImpact(graphWithDep, 'legacy-billing');
    baselineInput.trafficAnalytics = {
      ...makeCleanTraffic('legacy-billing'),
      totals: {
        totalRequests: 25,
        totalErrors: 0,
        mostRecentRequestAt: new Date('2026-11-30T23:00:00.000Z'),
        oldestRequestAt: new Date('2026-11-20T00:00:00.000Z'),
        uniqueEndpointCount: 1,
        uniqueConsumerCount: 1,
      },
    };

    const baseline = evaluateServiceRetirement(baselineInput);

    const candidateInput = makeCleanBaseInput();
    candidateInput.assessmentId = 'assess-2';
    candidateInput.assessedAt = AS_OF_DATE;
    const candidate = evaluateServiceRetirement(candidateInput);

    const comparison = compareAssessments(baseline, candidate);

    expect(comparison.statusChanged).toBe(true);
    expect(comparison.previousStatus).toBe('BLOCKED');
    expect(comparison.currentStatus).toBe('ELIGIBLE_FOR_REVIEW');
    expect(comparison.observedRequestDelta).toBe(-25);
    expect(comparison.directDependentsResolved).toEqual(['orders-api']);
    expect(comparison.directDependentsAdded).toEqual([]);
    expect(comparison.blockingConditionsResolved).toEqual([
      'OBSERVED_RUNTIME_TRAFFIC',
      'REMAINING_DIRECT_CONSUMERS',
    ]);
    expect(comparison.summary).toContain('BLOCKED to ELIGIBLE_FOR_REVIEW');
  });
});

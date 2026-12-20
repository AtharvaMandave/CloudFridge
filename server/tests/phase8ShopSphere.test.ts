import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createDemoApp } from '../../scripts/demo-traffic/demoService';
import { evaluateServiceRetirement } from '../src/analysis/assessmentEngine';
import { analyzeRemovalImpact, buildDependencyGraph } from '../src/analysis/dependencyGraph';
import { analyzeMonitoringCoverage } from '../src/analysis/monitoringCoverage';
import { evaluateTrafficImportRecords } from '../src/analysis/trafficImportValidation';
import { createApp } from '../src/app';
import type { CoverageDataStore } from '../src/services/coverage.service';
import type { GraphDataLoader } from '../src/services/dependencyGraph.service';
import type {
  CoverageInsertRecord,
  TrafficDataStore,
  TrafficImportRecordDTO,
  TrafficLogInsertRecord,
} from '../src/services/traffic.service';
import { trafficImportEnvelopeSchema } from '../src/validation';

const SHOPSPHERE_SERVICES = [
  { serviceId: 'checkout-web', name: 'Checkout Web BFF' },
  { serviceId: 'mobile-app-v1', name: 'Mobile App Backend v1' },
  { serviceId: 'refund-worker', name: 'Refund Processing Worker' },
  { serviceId: 'admin-dashboard', name: 'Merchant Admin Dashboard' },
  { serviceId: 'payment-v1', name: 'Payment Gateway v1' },
  { serviceId: 'payment-v2', name: 'Payment Gateway v2' },
  { serviceId: 'inventory-service', name: 'Inventory Reservation Service' },
  { serviceId: 'notification-service', name: 'Notification Service' },
];

const SHOPSPHERE_INITIAL_DEPS = [
  { serviceId: 'checkout-web', dependencyId: 'payment-v2' },
  { serviceId: 'mobile-app-v1', dependencyId: 'payment-v1' },
  { serviceId: 'refund-worker', dependencyId: 'payment-v1' },
  { serviceId: 'admin-dashboard', dependencyId: 'refund-worker' },
  { serviceId: 'checkout-web', dependencyId: 'inventory-service' },
];

describe('Phase 8 ShopSphere demonstration scenarios & demo Express service', () => {
  it('validates all ShopSphere sample JSON files against trafficImportEnvelopeSchema', async () => {
    const samplesDir = path.resolve(__dirname, '../../samples');
    const files = [
      'shopsphere-scenario-a-traffic.json',
      'shopsphere-scenario-b-incomplete.json',
      'shopsphere-scenario-c-complete-zero.json',
    ];

    for (const file of files) {
      const raw = JSON.parse(await fs.readFile(path.join(samplesDir, file), 'utf8'));
      const parsed = trafficImportEnvelopeSchema.safeParse(raw);
      expect(parsed.success, `Expected ${file} to satisfy trafficImportEnvelopeSchema`).toBe(true);
      if (parsed.success) {
        const evalResult = evaluateTrafficImportRecords(parsed.data, new Map());
        expect(evalResult.status).toBe('succeeded');
        expect(evalResult.rejectedCount).toBe(0);
      }
    }
  });

  it('calculates Scenario A (BLOCKED), Scenario B (INSUFFICIENT_EVIDENCE), and Scenario C (ELIGIBLE_FOR_REVIEW) using the real engine', async () => {
    const samplesDir = path.resolve(__dirname, '../../samples');
    const scenarioAJson = trafficImportEnvelopeSchema.parse(
      JSON.parse(
        await fs.readFile(path.join(samplesDir, 'shopsphere-scenario-a-traffic.json'), 'utf8'),
      ),
    );
    const scenarioBJson = trafficImportEnvelopeSchema.parse(
      JSON.parse(
        await fs.readFile(path.join(samplesDir, 'shopsphere-scenario-b-incomplete.json'), 'utf8'),
      ),
    );
    const scenarioCJson = trafficImportEnvelopeSchema.parse(
      JSON.parse(
        await fs.readFile(
          path.join(samplesDir, 'shopsphere-scenario-c-complete-zero.json'),
          'utf8',
        ),
      ),
    );

    const trafficLogs: TrafficLogInsertRecord[] = [];
    const coverageRecords: CoverageInsertRecord[] = [];
    const imports: TrafficImportRecordDTO[] = [];
    let currentDeps = [...SHOPSPHERE_INITIAL_DEPS];
    const currentNow = new Date();

    const graphDataLoader: GraphDataLoader = {
      async loadServices() {
        return SHOPSPHERE_SERVICES;
      },
      async loadDependencies() {
        return currentDeps;
      },
    };

    const trafficDataStore: TrafficDataStore = {
      async findExistingRequests(project, environment, requestIds) {
        const set = new Set(requestIds);
        return trafficLogs
          .filter(
            (l) => l.project === project && l.environment === environment && set.has(l.requestId),
          )
          .map((l) => ({
            requestId: l.requestId,
            timestamp: l.timestamp,
            sourceServiceId: l.consumerId,
            targetServiceId: l.serviceId,
            method: l.method,
            endpoint: l.endpoint,
            statusCode: l.statusCode,
          }));
      },
      async insertTrafficLogs(records) {
        trafficLogs.push(...records);
      },
      async insertCoverageRecords(records) {
        coverageRecords.push(...records);
      },
      async saveImportRecord(rec) {
        imports.push(rec);
        return rec;
      },
      async listImportRecords() {
        return imports;
      },
      async findImportById(importId) {
        return imports.find((i) => i.importId === importId) ?? null;
      },
      async aggregateServiceTraffic(serviceId, query) {
        const filtered = trafficLogs.filter((l) => {
          if (l.serviceId !== serviceId || l.environment !== query.environment) return false;
          if (query.windowStart && l.timestamp < query.windowStart) return false;
          if (query.windowEnd && l.timestamp > query.windowEnd) return false;
          return true;
        });

        const byConsumer = new Map<string, number>();
        let mostRecent: Date | null = null;
        for (const l of filtered) {
          byConsumer.set(l.consumerId, (byConsumer.get(l.consumerId) ?? 0) + 1);
          if (!mostRecent || l.timestamp > mostRecent) mostRecent = l.timestamp;
        }

        return {
          totalRequests: filtered.length,
          totalErrors: filtered.filter((l) => l.errorCount > 0).length,
          mostRecentRequestAt: mostRecent,
          oldestRequestAt: filtered[0]?.timestamp ?? null,
          uniqueEndpointCount: new Set(filtered.map((l) => l.endpoint)).size,
          perConsumer: Array.from(byConsumer.entries()).map(([consumerId, requestCount]) => ({
            consumerId,
            requestCount,
            errorCount: 0,
            lastSeenAt: mostRecent,
            methods: ['POST'],
            endpoints: ['/v1/payments'],
          })),
          dailyTrends: [],
        };
      },
      async loadRegisteredServices() {
        return SHOPSPHERE_SERVICES;
      },
      async loadDeclaredConsumersForTarget(targetServiceId) {
        return currentDeps
          .filter((d) => d.dependencyId === targetServiceId)
          .map((d) => d.serviceId);
      },
    };

    const coverageDataStore: CoverageDataStore = {
      async loadCoverageForService(serviceId) {
        return coverageRecords.filter((c) => c.serviceId === serviceId);
      },
      async loadImportsForService(serviceId) {
        return imports.filter((i) => i.coveredServiceIds.includes(serviceId));
      },
    };

    const app = createApp({
      environment: 'test',
      graphDataLoader,
      trafficDataStore,
      coverageDataStore,
      getNow: () => currentNow,
    });

    // Ingest Scenario A & Scenario B JSON files via API
    expect((await request(app).post('/api/traffic/imports').send(scenarioAJson)).status).toBe(201);
    expect((await request(app).post('/api/traffic/imports').send(scenarioBJson)).status).toBe(201);

    // Scenario A: payment-v1 -> BLOCKED (known consumers + external-partner-pos)
    const graphA = buildDependencyGraph(SHOPSPHERE_SERVICES, currentDeps);
    const impactA = analyzeRemovalImpact(graphA, 'payment-v1');
    const trafficA = await (
      await request(app).get(
        '/api/traffic/services/payment-v1?environment=production&windowStart=2026-12-05T00:00:00.000Z&windowEnd=2026-12-20T00:00:00.000Z',
      )
    ).body;
    const covA = analyzeMonitoringCoverage(
      {
        serviceId: 'payment-v1',
        project: 'shopsphere',
        environment: 'production',
        windowStart: new Date('2026-12-05T00:00:00.000Z'),
        windowEnd: new Date('2026-12-20T00:00:00.000Z'),
        asOfDate: currentNow,
      },
      await coverageDataStore.loadCoverageForService('payment-v1'),
      await coverageDataStore.loadImportsForService('payment-v1'),
    );

    const scenarioAResult = evaluateServiceRetirement({
      assessedAt: currentNow,
      project: 'shopsphere',
      environment: 'production',
      windowStart: new Date('2026-12-05T00:00:00.000Z'),
      windowEnd: new Date('2026-12-20T00:00:00.000Z'),
      service: { serviceId: 'payment-v1', name: 'Payment Gateway v1', isRegistered: true },
      dependencyImpact: impactA,
      trafficAnalytics: trafficA,
      coverageAnalysis: covA,
    });

    expect(scenarioAResult.status).toBe('BLOCKED');
    expect(scenarioAResult.directDependents.map((d) => d.serviceId)).toEqual([
      'mobile-app-v1',
      'refund-worker',
    ]);
    expect(scenarioAResult.indirectDependents.map((d) => d.serviceId)).toEqual(['admin-dashboard']);
    expect(
      scenarioAResult.unknownAndUndeclaredConsumers.unregisteredConsumers.map((c) => c.consumerId),
    ).toEqual(['external-partner-pos']);

    // Scenario B: notification-service -> INSUFFICIENT_EVIDENCE (0 deps, 0 requests, incomplete coverage)
    const impactB = analyzeRemovalImpact(graphA, 'notification-service');
    const trafficB = (
      await request(app).get(
        '/api/traffic/services/notification-service?environment=production&windowStart=2026-12-05T00:00:00.000Z&windowEnd=2026-12-20T00:00:00.000Z',
      )
    ).body;
    const covB = analyzeMonitoringCoverage(
      {
        serviceId: 'notification-service',
        project: 'shopsphere',
        environment: 'production',
        windowStart: new Date('2026-12-05T00:00:00.000Z'),
        windowEnd: new Date('2026-12-20T00:00:00.000Z'),
        asOfDate: currentNow,
      },
      await coverageDataStore.loadCoverageForService('notification-service'),
      await coverageDataStore.loadImportsForService('notification-service'),
    );

    const scenarioBResult = evaluateServiceRetirement({
      assessedAt: currentNow,
      project: 'shopsphere',
      environment: 'production',
      windowStart: new Date('2026-12-05T00:00:00.000Z'),
      windowEnd: new Date('2026-12-20T00:00:00.000Z'),
      service: {
        serviceId: 'notification-service',
        name: 'Notification Service',
        isRegistered: true,
      },
      dependencyImpact: impactB,
      trafficAnalytics: trafficB,
      coverageAnalysis: covB,
    });

    expect(scenarioBResult.status).toBe('INSUFFICIENT_EVIDENCE');
    expect(scenarioBResult.observedRequestCount).toBe(0);
    expect(scenarioBResult.directDependents).toEqual([]);

    // Scenario C: Migrate mobile-app-v1 & refund-worker off payment-v1, ingest clean 15-day zero-traffic window in staging
    currentDeps = currentDeps.filter((d) => d.dependencyId !== 'payment-v1');
    expect((await request(app).post('/api/traffic/imports').send(scenarioCJson)).status).toBe(201);

    const graphC = buildDependencyGraph(SHOPSPHERE_SERVICES, currentDeps);
    const impactC = analyzeRemovalImpact(graphC, 'payment-v1');
    const trafficC = (
      await request(app).get(
        '/api/traffic/services/payment-v1?environment=staging&windowStart=2026-12-05T00:00:00.000Z&windowEnd=2026-12-20T00:00:00.000Z',
      )
    ).body;
    const covC = analyzeMonitoringCoverage(
      {
        serviceId: 'payment-v1',
        project: 'shopsphere',
        environment: 'staging',
        windowStart: new Date('2026-12-05T00:00:00.000Z'),
        windowEnd: new Date('2026-12-20T00:00:00.000Z'),
        asOfDate: currentNow,
      },
      await coverageDataStore.loadCoverageForService('payment-v1'),
      await coverageDataStore.loadImportsForService('payment-v1'),
    );

    const scenarioCResult = evaluateServiceRetirement({
      assessedAt: currentNow,
      project: 'shopsphere',
      environment: 'staging',
      windowStart: new Date('2026-12-05T00:00:00.000Z'),
      windowEnd: new Date('2026-12-20T00:00:00.000Z'),
      service: { serviceId: 'payment-v1', name: 'Payment Gateway v1', isRegistered: true },
      dependencyImpact: impactC,
      trafficAnalytics: trafficC,
      coverageAnalysis: covC,
    });

    expect(scenarioCResult.status).toBe('ELIGIBLE_FOR_REVIEW');
    expect(scenarioCResult.advisoryOnly).toBe(true);
    expect(scenarioCResult.requiresHumanReview).toBe(true);
  });

  it('Express demo service captures real HTTP requests and exports SunsetOps-valid logs', async () => {
    const demoApp = createDemoApp();

    await request(demoApp)
      .post('/v1/payments/charge')
      .set('x-source-service', 'mobile-app-v1')
      .set('x-request-id', 'demo-test-1');

    await request(demoApp)
      .get('/v1/payments/reconcile')
      .set('x-source-service', 'external-partner-pos')
      .set('x-request-id', 'demo-test-2');

    const exportRes = await request(demoApp).get('/__demo/export-logs');
    expect(exportRes.status).toBe(200);

    const parsed = trafficImportEnvelopeSchema.safeParse(exportRes.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.project).toBe('shopsphere');
      expect(parsed.data.records).toHaveLength(2);
      const evalRes = evaluateTrafficImportRecords(parsed.data, new Map());
      expect(evalRes.status).toBe('succeeded');
      expect(evalRes.acceptedRecords.map((r) => r.sourceServiceId)).toEqual([
        'mobile-app-v1',
        'external-partner-pos',
      ]);
    }
  });
});

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { CoverageDataStore } from '../src/services/coverage.service';
import type {
  CoverageInsertRecord,
  TrafficDataStore,
  TrafficImportRecordDTO,
  TrafficLogInsertRecord,
} from '../src/services/traffic.service';

interface InMemoryHarnessOptions {
  registeredServices?: Array<{ serviceId: string; name: string }>;
  declaredConsumersByTarget?: Record<string, string[]>;
  asOfDate?: Date;
}

/**
 * In-memory behavioral store mirroring MongoDB persistence, unique requestId lookups,
 * coverage records, import history, and `$match` + `$facet` aggregation semantics.
 */
function createInMemoryStores(options: InMemoryHarnessOptions = {}): {
  trafficDataStore: TrafficDataStore;
  coverageDataStore: CoverageDataStore;
  trafficLogs: TrafficLogInsertRecord[];
  coverageRecords: CoverageInsertRecord[];
  imports: TrafficImportRecordDTO[];
} {
  const trafficLogs: TrafficLogInsertRecord[] = [];
  const coverageRecords: CoverageInsertRecord[] = [];
  const imports: TrafficImportRecordDTO[] = [];

  const registeredServices = options.registeredServices ?? [
    { serviceId: 'billing-v1', name: 'Billing Service' },
    { serviceId: 'orders-api', name: 'Orders API' },
    { serviceId: 'analytics-worker', name: 'Analytics Worker' },
  ];
  const declaredConsumersByTarget = options.declaredConsumersByTarget ?? {
    'billing-v1': ['orders-api'],
  };

  const trafficDataStore: TrafficDataStore = {
    async findExistingRequests(project, environment, requestIds) {
      const idSet = new Set(requestIds);
      return trafficLogs
        .filter(
          (log) =>
            log.project === project && log.environment === environment && idSet.has(log.requestId),
        )
        .map((log) => ({
          requestId: log.requestId,
          timestamp: log.timestamp,
          sourceServiceId: log.consumerId,
          targetServiceId: log.serviceId,
          method: log.method,
          endpoint: log.endpoint,
          statusCode: log.statusCode,
        }));
    },

    async insertTrafficLogs(records) {
      trafficLogs.push(...records);
    },

    async insertCoverageRecords(records) {
      coverageRecords.push(...records);
    },

    async saveImportRecord(record) {
      const stored = { ...record, createdAt: new Date() };
      imports.push(stored);
      return stored;
    },

    async listImportRecords(query) {
      return imports
        .filter((item) => {
          if (query.project && item.project !== query.project) return false;
          if (query.environment && item.environment !== query.environment) return false;
          if (query.monitoringSource && item.monitoringSource !== query.monitoringSource) {
            return false;
          }
          if (query.status && item.status !== query.status) return false;
          return true;
        })
        .slice(-query.limit)
        .reverse();
    },

    async findImportById(importId) {
      return imports.find((item) => item.importId === importId) ?? null;
    },

    async aggregateServiceTraffic(serviceId, query) {
      const filtered = trafficLogs.filter((log) => {
        if (log.serviceId !== serviceId) return false;
        if (log.environment !== query.environment) return false;
        if (query.project && log.project !== query.project) return false;
        if (query.windowStart && log.timestamp < query.windowStart) return false;
        if (query.windowEnd && log.timestamp > query.windowEnd) return false;
        return true;
      });

      let totalRequests = 0;
      let totalErrors = 0;
      let mostRecentRequestAt: Date | null = null;
      let oldestRequestAt: Date | null = null;
      const endpointSet = new Set<string>();
      const consumerMap = new Map<
        string,
        {
          consumerId: string;
          requestCount: number;
          errorCount: number;
          lastSeenAt: Date;
          methods: Set<string>;
          endpoints: Set<string>;
        }
      >();
      const dailyMap = new Map<string, { requestCount: number; errorCount: number }>();

      for (const log of filtered) {
        totalRequests += log.requestCount;
        totalErrors += log.errorCount;
        if (!mostRecentRequestAt || log.timestamp > mostRecentRequestAt) {
          mostRecentRequestAt = log.timestamp;
        }
        if (!oldestRequestAt || log.timestamp < oldestRequestAt) {
          oldestRequestAt = log.timestamp;
        }
        if (log.endpoint) {
          endpointSet.add(log.endpoint);
        }

        const consumerId = log.consumerId || 'unknown';
        const consumerBucket = consumerMap.get(consumerId) ?? {
          consumerId,
          requestCount: 0,
          errorCount: 0,
          lastSeenAt: log.timestamp,
          methods: new Set<string>(),
          endpoints: new Set<string>(),
        };
        consumerBucket.requestCount += log.requestCount;
        consumerBucket.errorCount += log.errorCount;
        if (log.timestamp > consumerBucket.lastSeenAt) {
          consumerBucket.lastSeenAt = log.timestamp;
        }
        if (log.method) consumerBucket.methods.add(log.method);
        if (log.endpoint) consumerBucket.endpoints.add(log.endpoint);
        consumerMap.set(consumerId, consumerBucket);

        const day = log.timestamp.toISOString().slice(0, 10);
        const dayBucket = dailyMap.get(day) ?? { requestCount: 0, errorCount: 0 };
        dayBucket.requestCount += log.requestCount;
        dayBucket.errorCount += log.errorCount;
        dailyMap.set(day, dayBucket);
      }

      const perConsumer = Array.from(consumerMap.values())
        .map((c) => ({
          consumerId: c.consumerId,
          requestCount: c.requestCount,
          errorCount: c.errorCount,
          lastSeenAt: c.lastSeenAt,
          methods: Array.from(c.methods).sort(),
          endpoints: Array.from(c.endpoints).sort(),
        }))
        .sort(
          (a, b) => b.requestCount - a.requestCount || a.consumerId.localeCompare(b.consumerId),
        );

      const dailyTrends = Array.from(dailyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, stats]) => ({ date, ...stats }));

      return {
        totalRequests,
        totalErrors,
        mostRecentRequestAt,
        oldestRequestAt,
        uniqueEndpointCount: endpointSet.size,
        perConsumer,
        dailyTrends,
      };
    },

    async loadRegisteredServices() {
      return registeredServices;
    },

    async loadDeclaredConsumersForTarget(targetServiceId) {
      return declaredConsumersByTarget[targetServiceId] ?? [];
    },
  };

  const coverageDataStore: CoverageDataStore = {
    async loadCoverageForService(serviceId) {
      return coverageRecords
        .filter((rec) => rec.serviceId === serviceId)
        .map((rec) => ({
          serviceId: rec.serviceId,
          project: rec.project,
          environment: rec.environment,
          source: rec.source,
          status: rec.status,
          windowStart: rec.windowStart,
          windowEnd: rec.windowEnd,
          lastReportedAt: rec.lastReportedAt,
          coveragePercent: rec.coveragePercent,
          declaredBySource: rec.declaredBySource,
          importId: rec.importId,
        }));
    },

    async loadImportsForService(serviceId) {
      return imports
        .filter((imp) => imp.coveredServiceIds.includes(serviceId))
        .map((imp) => ({
          importId: imp.importId,
          project: imp.project,
          environment: imp.environment,
          monitoringSource: imp.monitoringSource,
          observationStart: imp.observationStart,
          observationEnd: imp.observationEnd,
          coveredServiceIds: imp.coveredServiceIds,
          coverageCompleteDeclared: imp.coverageCompleteDeclared,
          coverageEstablished: imp.coverageEstablished,
          status: imp.status,
        }));
    },
  };

  return { trafficDataStore, coverageDataStore, trafficLogs, coverageRecords, imports };
}

describe('Phase 4 Traffic Import, Analytics & Coverage REST APIs', () => {
  it('imports valid traffic, detects unknown & undeclared consumers, and serves analytics & history', async () => {
    const stores = createInMemoryStores();
    const app = createApp({
      environment: 'test',
      trafficDataStore: stores.trafficDataStore,
      coverageDataStore: stores.coverageDataStore,
      getNow: () => new Date('2026-12-12T12:00:00.000Z'),
    });

    const importRes = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: '2026-12-10T00:00:00.000Z',
        observationEnd: '2026-12-12T00:00:00.000Z',
        coveredServiceIds: ['billing-v1'],
        coverageComplete: true,
        records: [
          {
            requestId: 'req-1',
            timestamp: '2026-12-10T08:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'POST',
            endpoint: '/v1/charges',
            statusCode: 201,
          },
          {
            requestId: 'req-2',
            timestamp: '2026-12-11T09:30:00.000Z',
            sourceServiceId: 'analytics-worker',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
          {
            requestId: 'req-3',
            timestamp: '2026-12-11T10:00:00.000Z',
            sourceServiceId: 'external-cron-job',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/healthz',
            statusCode: 502,
          },
        ],
      });

    expect(importRes.status).toBe(201);
    expect(importRes.body.import).toMatchObject({
      status: 'succeeded',
      coverageEstablished: true,
      totalRecords: 3,
      insertedCount: 3,
      duplicateCount: 0,
      rejectedCount: 0,
    });

    const importId = importRes.body.import.importId as string;

    const historyRes = await request(app).get('/api/traffic/imports?environment=production');
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.count).toBe(1);

    const detailRes = await request(app).get(`/api/traffic/imports/${importId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.import.importId).toBe(importId);

    const analyticsRes = await request(app).get(
      '/api/traffic/services/billing-v1?environment=production',
    );
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.totals).toMatchObject({
      totalRequests: 3,
      totalErrors: 1,
      uniqueEndpointCount: 3,
      uniqueConsumerCount: 3,
    });
    expect(analyticsRes.body.totals.mostRecentRequestAt).toBe('2026-12-11T10:00:00.000Z');
    expect(
      analyticsRes.body.declaredConsumers.map((c: { consumerId: string }) => c.consumerId),
    ).toEqual(['orders-api']);
    expect(
      analyticsRes.body.undeclaredConsumers.map((c: { consumerId: string }) => c.consumerId),
    ).toEqual(['analytics-worker']);
    expect(
      analyticsRes.body.unregisteredConsumers.map((c: { consumerId: string }) => c.consumerId),
    ).toEqual(['external-cron-job']);
    expect(analyticsRes.body.dailyTrends).toEqual([
      { date: '2026-12-10', requestCount: 1, errorCount: 0 },
      { date: '2026-12-11', requestCount: 2, errorCount: 1 },
    ]);
  });

  it('rejects malformed import envelopes with 400 and malformed/conflicting records cleanly', async () => {
    const stores = createInMemoryStores();
    const app = createApp({
      environment: 'test',
      trafficDataStore: stores.trafficDataStore,
      coverageDataStore: stores.coverageDataStore,
    });

    // Malformed envelope: observationEnd before observationStart
    const badEnvelope = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: '2026-12-12T00:00:00.000Z',
        observationEnd: '2026-12-10T00:00:00.000Z',
        coveredServiceIds: ['billing-v1'],
        coverageComplete: true,
        records: [],
      });
    expect(badEnvelope.status).toBe(400);
    expect(badEnvelope.body.error.code).toBe('VALIDATION_ERROR');

    // Initial valid import
    await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: '2026-12-10T00:00:00.000Z',
        observationEnd: '2026-12-11T00:00:00.000Z',
        coveredServiceIds: ['billing-v1'],
        coverageComplete: true,
        records: [
          {
            requestId: 'req-base',
            timestamp: '2026-12-10T10:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
        ],
      });

    // Failed import: all records malformed or conflicting
    const failedImport = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'istio-mesh',
        observationStart: '2026-12-10T00:00:00.000Z',
        observationEnd: '2026-12-11T00:00:00.000Z',
        coveredServiceIds: ['billing-v1'],
        coverageComplete: true,
        records: [
          {
            requestId: 'req-base',
            timestamp: '2026-12-10T10:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 500, // conflict!
          },
          {
            requestId: 'req-bad',
            timestamp: 'not-a-date',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'TRACE', // unsupported method
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
        ],
      });

    expect(failedImport.status).toBe(400);
    expect(failedImport.body.error.code).toBe('IMPORT_FAILED');
    expect(failedImport.body.import.status).toBe('failed');
    expect(failedImport.body.import.coverageEstablished).toBe(false);
    expect(failedImport.body.import.errors).toHaveLength(2);

    // Partial import: 1 duplicate + 1 valid + 1 malformed -> partial, never establishes complete coverage
    const partialImport = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'istio-mesh',
        observationStart: '2026-12-11T00:00:00.000Z',
        observationEnd: '2026-12-12T00:00:00.000Z',
        coveredServiceIds: ['billing-v1'],
        coverageComplete: true,
        records: [
          {
            requestId: 'req-valid-2',
            timestamp: '2026-12-11T05:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
          {
            requestId: 'req-bad-status',
            timestamp: '2026-12-11T06:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 999,
          },
        ],
      });

    expect(partialImport.status).toBe(201);
    expect(partialImport.body.import).toMatchObject({
      status: 'partial',
      coverageEstablished: false,
      insertedCount: 1,
      rejectedCount: 1,
    });

    const covRes = await request(app).get(
      '/api/coverage/services/billing-v1?environment=production&windowStart=2026-12-11T00:00:00.000Z&windowEnd=2026-12-12T00:00:00.000Z',
    );
    expect(covRes.status).toBe(200);
    expect(covRes.body.overallStatus).toBe('partial');
    expect(covRes.body.evidenceReliableForZeroTraffic).toBe(false);
    expect(covRes.body.hasIncompleteImports).toBe(true);
  });

  it('distinguishes empty traffic with complete coverage from empty traffic with missing coverage', async () => {
    const stores = createInMemoryStores();
    const app = createApp({
      environment: 'test',
      trafficDataStore: stores.trafficDataStore,
      coverageDataStore: stores.coverageDataStore,
      getNow: () => new Date('2026-12-11T02:00:00.000Z'),
    });

    // Service 1: empty traffic + coverageComplete = true
    const completeEmpty = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: '2026-12-10T00:00:00.000Z',
        observationEnd: '2026-12-11T00:00:00.000Z',
        coveredServiceIds: ['retired-candidate-a'],
        coverageComplete: true,
        records: [],
      });
    expect(completeEmpty.status).toBe(201);
    expect(completeEmpty.body.import.coverageEstablished).toBe(true);

    const covComplete = await request(app).get(
      '/api/coverage/services/retired-candidate-a?environment=production&windowStart=2026-12-10T00:00:00.000Z&windowEnd=2026-12-11T00:00:00.000Z',
    );
    expect(covComplete.status).toBe(200);
    expect(covComplete.body.overallStatus).toBe('complete');
    expect(covComplete.body.evidenceReliableForZeroTraffic).toBe(true);

    // Service 2: empty traffic + coverageComplete = false -> never implies complete monitoring
    const incompleteEmpty = await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: '2026-12-10T00:00:00.000Z',
        observationEnd: '2026-12-11T00:00:00.000Z',
        coveredServiceIds: ['retired-candidate-b'],
        coverageComplete: false,
        records: [],
      });
    expect(incompleteEmpty.status).toBe(201);
    expect(incompleteEmpty.body.import.coverageEstablished).toBe(false);

    const covIncomplete = await request(app).get(
      '/api/coverage/services/retired-candidate-b?environment=production&windowStart=2026-12-10T00:00:00.000Z&windowEnd=2026-12-11T00:00:00.000Z',
    );
    expect(covIncomplete.status).toBe(200);
    expect(covIncomplete.body.overallStatus).toBe('partial');
    expect(covIncomplete.body.evidenceReliableForZeroTraffic).toBe(false);
  });

  it('excludes traffic from incorrect environments and outside the assessed observation window', async () => {
    const stores = createInMemoryStores();
    const app = createApp({
      environment: 'test',
      trafficDataStore: stores.trafficDataStore,
      coverageDataStore: stores.coverageDataStore,
      getNow: () => new Date('2026-12-12T06:00:00.000Z'),
    });

    // Import staging traffic
    await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'staging',
        monitoringSource: 'api-gateway',
        observationStart: '2026-12-10T00:00:00.000Z',
        observationEnd: '2026-12-12T00:00:00.000Z',
        coveredServiceIds: ['billing-v1'],
        coverageComplete: true,
        records: [
          {
            requestId: 'req-stg-1',
            timestamp: '2026-12-10T12:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
        ],
      });

    // Import production traffic across two days
    await request(app)
      .post('/api/traffic/imports')
      .send({
        project: 'core-platform',
        environment: 'production',
        monitoringSource: 'api-gateway',
        observationStart: '2026-12-10T00:00:00.000Z',
        observationEnd: '2026-12-12T00:00:00.000Z',
        coveredServiceIds: ['billing-v1'],
        coverageComplete: true,
        records: [
          {
            requestId: 'req-prod-day1',
            timestamp: '2026-12-10T12:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
          {
            requestId: 'req-prod-day2',
            timestamp: '2026-12-11T12:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
        ],
      });

    // Query production for day 2 only -> staging traffic and day-1 production traffic excluded
    const analytics = await request(app).get(
      '/api/traffic/services/billing-v1?environment=production&windowStart=2026-12-11T00:00:00.000Z&windowEnd=2026-12-12T00:00:00.000Z',
    );
    expect(analytics.status).toBe(200);
    expect(analytics.body.totals.totalRequests).toBe(1);
    expect(analytics.body.totals.mostRecentRequestAt).toBe('2026-12-11T12:00:00.000Z');
  });
});

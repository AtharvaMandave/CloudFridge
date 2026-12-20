import { describe, expect, it } from 'vitest';
import { classifyRuntimeConsumers } from '../src/analysis/consumerClassification';
import { analyzeMonitoringCoverage, mergeTimeIntervals } from '../src/analysis/monitoringCoverage';
import { evaluateTrafficImportRecords } from '../src/analysis/trafficImportValidation';
import { buildServiceTrafficAggregationPipeline } from '../src/services/traffic.service';
import {
  MAX_IMPORT_RECORDS,
  trafficImportEnvelopeSchema,
} from '../src/validation/trafficImport.schema';

const BASE_ENVELOPE = {
  project: 'core-platform',
  environment: 'production',
  monitoringSource: 'api-gateway',
  observationStart: new Date('2026-12-10T00:00:00.000Z'),
  observationEnd: new Date('2026-12-11T00:00:00.000Z'),
  coveredServiceIds: ['billing-v1'],
  coverageComplete: true,
};

describe('Traffic import validation and duplicate detection', () => {
  it('accepts valid envelope and records, rejecting excess record counts', () => {
    const valid = trafficImportEnvelopeSchema.safeParse({
      ...BASE_ENVELOPE,
      observationStart: '2026-12-10T00:00:00.000Z',
      observationEnd: '2026-12-11T00:00:00.000Z',
      records: [
        {
          requestId: 'req-1',
          timestamp: '2026-12-10T10:00:00.000Z',
          sourceServiceId: 'checkout-api',
          targetServiceId: 'billing-v1',
          method: 'post',
          endpoint: '/v1/charges',
          statusCode: 200,
        },
      ],
    });
    expect(valid.success).toBe(true);

    const tooManyRecords = Array.from({ length: MAX_IMPORT_RECORDS + 1 }, (_, i) => ({
      requestId: `req-${i}`,
    }));
    const oversized = trafficImportEnvelopeSchema.safeParse({
      ...BASE_ENVELOPE,
      records: tooManyRecords,
    });
    expect(oversized.success).toBe(false);
  });

  it('rejects records outside the declared observation window and blocks complete coverage', () => {
    const result = evaluateTrafficImportRecords(
      {
        ...BASE_ENVELOPE,
        records: [
          {
            requestId: 'req-inside',
            timestamp: '2026-12-10T12:00:00.000Z',
            sourceServiceId: 'web',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
          {
            requestId: 'req-outside',
            timestamp: '2026-12-11T01:00:00.000Z',
            sourceServiceId: 'web',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/invoices',
            statusCode: 200,
          },
        ],
      },
      new Map(),
    );

    expect(result.status).toBe('partial');
    expect(result.coverageEstablished).toBe(false);
    expect(result.acceptedRecords).toHaveLength(1);
    expect(result.rejectedCount).toBe(1);
    expect(result.errors[0]?.code).toBe('OUTSIDE_OBSERVATION_WINDOW');
  });

  it('skips identical duplicates and rejects conflicting duplicate requestIds', () => {
    const existing = new Map([
      [
        'req-persisted',
        {
          requestId: 'req-persisted',
          timestamp: new Date('2026-12-10T09:00:00.000Z'),
          sourceServiceId: 'orders-api',
          targetServiceId: 'billing-v1',
          method: 'POST',
          endpoint: '/v1/charges',
          statusCode: 201,
        },
      ],
    ]);

    const result = evaluateTrafficImportRecords(
      {
        ...BASE_ENVELOPE,
        records: [
          // Exact duplicate of persisted record -> idempotent skip
          {
            requestId: 'req-persisted',
            timestamp: '2026-12-10T09:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'POST',
            endpoint: '/v1/charges',
            statusCode: 201,
          },
          // New valid record
          {
            requestId: 'req-new',
            timestamp: '2026-12-10T10:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/status',
            statusCode: 200,
          },
          // Identical intra-batch duplicate of req-new -> idempotent skip
          {
            requestId: 'req-new',
            timestamp: '2026-12-10T10:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/status',
            statusCode: 200,
          },
          // Conflicting duplicate against persisted req-persisted (different statusCode)
          {
            requestId: 'req-persisted',
            timestamp: '2026-12-10T09:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'POST',
            endpoint: '/v1/charges',
            statusCode: 500,
          },
          // Conflicting duplicate against intra-batch req-new (different endpoint)
          {
            requestId: 'req-new',
            timestamp: '2026-12-10T10:00:00.000Z',
            sourceServiceId: 'orders-api',
            targetServiceId: 'billing-v1',
            method: 'GET',
            endpoint: '/v1/other',
            statusCode: 200,
          },
        ],
      },
      existing,
    );

    expect(result.status).toBe('partial');
    expect(result.coverageEstablished).toBe(false);
    expect(result.acceptedRecords).toHaveLength(1);
    expect(result.duplicateCount).toBe(2);
    expect(result.rejectedCount).toBe(2);
    expect(result.errors.every((e) => e.code === 'CONFLICTING_DUPLICATE_REQUEST_ID')).toBe(true);
    expect(result.errors[0]?.message).toContain('statusCode');
    expect(result.errors[1]?.message).toContain('endpoint');
  });
});

describe('Monitoring coverage interval merging and gap/staleness analysis', () => {
  it('merges overlapping and contiguous complete intervals across sources', () => {
    const merged = mergeTimeIntervals([
      {
        startMs: Date.parse('2026-12-10T00:00:00.000Z'),
        endMs: Date.parse('2026-12-10T12:00:00.000Z'),
      },
      {
        startMs: Date.parse('2026-12-10T08:00:00.000Z'),
        endMs: Date.parse('2026-12-10T18:00:00.000Z'),
      },
      {
        startMs: Date.parse('2026-12-10T18:00:00.000Z'),
        endMs: Date.parse('2026-12-11T00:00:00.000Z'),
      },
    ]);

    expect(merged).toEqual([
      {
        startMs: Date.parse('2026-12-10T00:00:00.000Z'),
        endMs: Date.parse('2026-12-11T00:00:00.000Z'),
      },
    ]);
  });

  it('detects gaps, ignores wrong environments and out-of-window intervals, and flags outdated reports', () => {
    const analysis = analyzeMonitoringCoverage(
      {
        serviceId: 'billing-v1',
        project: 'core-platform',
        environment: 'production',
        windowStart: new Date('2026-12-10T00:00:00.000Z'),
        windowEnd: new Date('2026-12-11T00:00:00.000Z'),
        asOfDate: new Date('2026-12-15T00:00:00.000Z'),
        maxStalenessHours: 24,
      },
      [
        // Valid complete morning chunk
        {
          serviceId: 'billing-v1',
          project: 'core-platform',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: new Date('2026-12-10T00:00:00.000Z'),
          windowEnd: new Date('2026-12-10T08:00:00.000Z'),
          lastReportedAt: new Date('2026-12-11T00:00:00.000Z'),
        },
        // Overlapping complete chunk -> merges 00:00..12:00
        {
          serviceId: 'billing-v1',
          project: 'core-platform',
          environment: 'production',
          source: 'istio-mesh',
          status: 'complete',
          windowStart: new Date('2026-12-10T06:00:00.000Z'),
          windowEnd: new Date('2026-12-10T12:00:00.000Z'),
          lastReportedAt: new Date('2026-12-11T00:00:00.000Z'),
        },
        // Wrong environment (staging) -> must be excluded
        {
          serviceId: 'billing-v1',
          project: 'core-platform',
          environment: 'staging',
          source: 'api-gateway',
          status: 'complete',
          windowStart: new Date('2026-12-10T00:00:00.000Z'),
          windowEnd: new Date('2026-12-11T00:00:00.000Z'),
          lastReportedAt: new Date('2026-12-15T00:00:00.000Z'),
        },
        // Outside assessed window -> must be excluded
        {
          serviceId: 'billing-v1',
          project: 'core-platform',
          environment: 'production',
          source: 'api-gateway',
          status: 'complete',
          windowStart: new Date('2026-12-12T00:00:00.000Z'),
          windowEnd: new Date('2026-12-13T00:00:00.000Z'),
          lastReportedAt: new Date('2026-12-13T00:00:00.000Z'),
        },
      ],
    );

    expect(analysis.overallStatus).toBe('partial');
    expect(analysis.coveragePercent).toBe(50);
    expect(analysis.hasGaps).toBe(true);
    expect(analysis.gaps).toHaveLength(1);
    expect(analysis.gaps[0]?.durationHours).toBe(12);
    expect(analysis.isOutdated).toBe(true);
    expect(analysis.evidenceReliableForZeroTraffic).toBe(false);
    expect(analysis.diagnostics.excludedOtherEnvironmentCount).toBe(1);
    expect(analysis.diagnostics.excludedOutsideWindowCount).toBe(1);
    expect(analysis.evidenceSourceDisclaimer).toContain('upstream telemetry sources');
  });
});

describe('Consumer classification and MongoDB aggregation pipeline', () => {
  it('distinguishes declared, registered-but-undeclared, and unregistered consumers', () => {
    const registered = new Map([
      ['orders-api', { name: 'Orders API' }],
      ['reporting-worker', { name: 'Reporting Worker' }],
    ]);
    const declaredConsumers = new Set(['orders-api']);

    const classified = classifyRuntimeConsumers(
      'billing-v1',
      [
        {
          consumerId: 'orders-api',
          requestCount: 50,
          errorCount: 0,
          lastSeenAt: new Date('2026-12-10T10:00:00Z'),
          methods: ['POST'],
          endpoints: ['/v1/charges'],
        },
        {
          consumerId: 'reporting-worker',
          requestCount: 12,
          errorCount: 1,
          lastSeenAt: new Date('2026-12-10T11:00:00Z'),
          methods: ['GET'],
          endpoints: ['/v1/invoices'],
        },
        {
          consumerId: 'legacy-cron',
          requestCount: 4,
          errorCount: 0,
          lastSeenAt: new Date('2026-12-10T12:00:00Z'),
          methods: ['GET'],
          endpoints: ['/v1/export'],
        },
      ],
      registered,
      declaredConsumers,
    );

    expect(classified.declaredConsumers.map((c) => c.consumerId)).toEqual(['orders-api']);
    expect(classified.undeclaredConsumers.map((c) => c.consumerId)).toEqual(['reporting-worker']);
    expect(classified.unregisteredConsumers.map((c) => c.consumerId)).toEqual(['legacy-cron']);
  });

  it('builds a MongoDB $match + $facet pipeline scoped by environment and window', () => {
    const windowStart = new Date('2026-12-10T00:00:00.000Z');
    const windowEnd = new Date('2026-12-12T00:00:00.000Z');
    const pipeline = buildServiceTrafficAggregationPipeline('billing-v1', {
      environment: 'production',
      project: 'core-platform',
      windowStart,
      windowEnd,
    });

    expect(pipeline[0]).toEqual({
      $match: {
        serviceId: 'billing-v1',
        environment: 'production',
        project: 'core-platform',
        timestamp: { $gte: windowStart, $lte: windowEnd },
      },
    });
    expect(pipeline[1]).toHaveProperty('$facet.totals');
    expect(pipeline[1]).toHaveProperty('$facet.perConsumer');
    expect(pipeline[1]).toHaveProperty('$facet.dailyTrends');
  });
});

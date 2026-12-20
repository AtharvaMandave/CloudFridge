import crypto from 'node:crypto';
import type { PipelineStage } from 'mongoose';
import {
  classifyRuntimeConsumers,
  type ClassifiedConsumerMetric,
  type ConsumerAnalyticsBucket,
} from '../analysis/consumerClassification';
import {
  evaluateTrafficImportRecords,
  type ExistingTrafficFingerprint,
  type ImportValidationErrorDetail,
} from '../analysis/trafficImportValidation';
import {
  Coverage,
  Dependency,
  Service,
  TrafficImport,
  TrafficLog,
  type TrafficImportStatus,
} from '../models';
import type {
  ImportHistoryQueryInput,
  ServiceTrafficQueryInput,
  TrafficImportEnvelopeInput,
} from '../validation';

export interface TrafficLogInsertRecord {
  project: string;
  environment: string;
  requestId: string;
  importId: string;
  serviceId: string;
  timestamp: Date;
  requestCount: number;
  source: string;
  consumerId: string;
  method: string;
  endpoint: string;
  statusCode: number;
  errorCount: number;
}

export interface CoverageInsertRecord {
  project: string;
  environment: string;
  importId: string;
  serviceId: string;
  source: string;
  coveragePercent: number;
  required: boolean;
  windowStart: Date;
  windowEnd: Date;
  lastReportedAt: Date;
  status: 'complete' | 'partial' | 'missing';
  declaredBySource: boolean;
  evidenceNote: string;
}

export interface TrafficImportRecordDTO {
  importId: string;
  project: string;
  environment: string;
  monitoringSource: string;
  observationStart: Date;
  observationEnd: Date;
  coveredServiceIds: string[];
  coverageCompleteDeclared: boolean;
  coverageEstablished: boolean;
  status: TrafficImportStatus;
  totalRecords: number;
  insertedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  errors: ImportValidationErrorDetail[];
  createdAt?: Date;
}

export interface RawTrafficAggregationResult {
  totalRequests: number;
  totalErrors: number;
  mostRecentRequestAt: Date | null;
  oldestRequestAt: Date | null;
  uniqueEndpointCount: number;
  perConsumer: ConsumerAnalyticsBucket[];
  dailyTrends: Array<{
    date: string;
    requestCount: number;
    errorCount: number;
  }>;
}

export interface ServiceTrafficAnalyticsResponse {
  serviceId: string;
  isRegisteredService: boolean;
  serviceName: string | null;
  project: string | null;
  environment: string;
  windowStart: Date | null;
  windowEnd: Date | null;
  totals: {
    totalRequests: number;
    totalErrors: number;
    mostRecentRequestAt: Date | null;
    oldestRequestAt: Date | null;
    uniqueEndpointCount: number;
    uniqueConsumerCount: number;
  };
  consumers: ClassifiedConsumerMetric[];
  unregisteredConsumers: ClassifiedConsumerMetric[];
  undeclaredConsumers: ClassifiedConsumerMetric[];
  declaredConsumers: ClassifiedConsumerMetric[];
  dailyTrends: Array<{
    date: string;
    requestCount: number;
    errorCount: number;
  }>;
  evidenceNote: string;
}

export interface TrafficDataStore {
  findExistingRequests(
    project: string,
    environment: string,
    requestIds: string[],
  ): Promise<ExistingTrafficFingerprint[]>;
  insertTrafficLogs(records: TrafficLogInsertRecord[]): Promise<void>;
  insertCoverageRecords(records: CoverageInsertRecord[]): Promise<void>;
  saveImportRecord(record: TrafficImportRecordDTO): Promise<TrafficImportRecordDTO>;
  listImportRecords(query: ImportHistoryQueryInput): Promise<TrafficImportRecordDTO[]>;
  findImportById(importId: string): Promise<TrafficImportRecordDTO | null>;
  aggregateServiceTraffic(
    serviceId: string,
    query: ServiceTrafficQueryInput,
  ): Promise<RawTrafficAggregationResult>;
  loadRegisteredServices(): Promise<Array<{ serviceId: string; name: string }>>;
  loadDeclaredConsumersForTarget(targetServiceId: string): Promise<string[]>;
}

/**
 * Builds the MongoDB `$match` + `$facet` aggregation pipeline used for service traffic analytics.
 * Exported so unit tests can inspect exact filtering and grouping behavior.
 */
export function buildServiceTrafficAggregationPipeline(
  serviceId: string,
  query: ServiceTrafficQueryInput,
): PipelineStage[] {
  const matchStage: Record<string, unknown> = {
    serviceId,
    environment: query.environment,
  };

  if (query.project) {
    matchStage.project = query.project;
  }

  if (query.windowStart || query.windowEnd) {
    const timestampRange: Record<string, Date> = {};
    if (query.windowStart) {
      timestampRange.$gte = query.windowStart;
    }
    if (query.windowEnd) {
      timestampRange.$lte = query.windowEnd;
    }
    matchStage.timestamp = timestampRange;
  }

  return [
    { $match: matchStage },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalRequests: { $sum: '$requestCount' },
              totalErrors: { $sum: '$errorCount' },
              mostRecentRequestAt: { $max: '$timestamp' },
              oldestRequestAt: { $min: '$timestamp' },
              uniqueEndpoints: { $addToSet: '$endpoint' },
            },
          },
          {
            $project: {
              _id: 0,
              totalRequests: 1,
              totalErrors: 1,
              mostRecentRequestAt: 1,
              oldestRequestAt: 1,
              uniqueEndpointCount: {
                $size: {
                  $filter: {
                    input: '$uniqueEndpoints',
                    as: 'ep',
                    cond: { $and: [{ $ne: ['$$ep', null] }, { $ne: ['$$ep', ''] }] },
                  },
                },
              },
            },
          },
        ],
        perConsumer: [
          {
            $group: {
              _id: { $ifNull: ['$consumerId', 'unknown'] },
              requestCount: { $sum: '$requestCount' },
              errorCount: { $sum: '$errorCount' },
              lastSeenAt: { $max: '$timestamp' },
              methods: { $addToSet: '$method' },
              endpoints: { $addToSet: '$endpoint' },
            },
          },
          {
            $project: {
              _id: 0,
              consumerId: '$_id',
              requestCount: 1,
              errorCount: 1,
              lastSeenAt: 1,
              methods: {
                $filter: {
                  input: '$methods',
                  as: 'm',
                  cond: { $and: [{ $ne: ['$$m', null] }, { $ne: ['$$m', ''] }] },
                },
              },
              endpoints: {
                $filter: {
                  input: '$endpoints',
                  as: 'e',
                  cond: { $and: [{ $ne: ['$$e', null] }, { $ne: ['$$e', ''] }] },
                },
              },
            },
          },
          { $sort: { requestCount: -1, consumerId: 1 } },
        ],
        dailyTrends: [
          {
            $group: {
              _id: {
                $dateToString: { format: '%Y-%m-%d', date: '$timestamp', timezone: 'UTC' },
              },
              requestCount: { $sum: '$requestCount' },
              errorCount: { $sum: '$errorCount' },
            },
          },
          {
            $project: {
              _id: 0,
              date: '$_id',
              requestCount: 1,
              errorCount: 1,
            },
          },
          { $sort: { date: 1 } },
        ],
      },
    },
  ];
}

interface FacetAggregationOutput {
  totals?: Array<{
    totalRequests: number;
    totalErrors: number;
    mostRecentRequestAt: Date | null;
    oldestRequestAt: Date | null;
    uniqueEndpointCount: number;
  }>;
  perConsumer?: ConsumerAnalyticsBucket[];
  dailyTrends?: Array<{
    date: string;
    requestCount: number;
    errorCount: number;
  }>;
}

export const mongooseTrafficDataStore: TrafficDataStore = {
  async findExistingRequests(project, environment, requestIds) {
    if (requestIds.length === 0) {
      return [];
    }

    const docs = await TrafficLog.find(
      { project, environment, requestId: { $in: requestIds } },
      {
        _id: 0,
        requestId: 1,
        timestamp: 1,
        consumerId: 1,
        serviceId: 1,
        method: 1,
        endpoint: 1,
        statusCode: 1,
      },
    ).lean();

    return docs
      .filter((doc): doc is typeof doc & { requestId: string } => typeof doc.requestId === 'string')
      .map((doc) => ({
        requestId: doc.requestId,
        timestamp: new Date(doc.timestamp),
        sourceServiceId: doc.consumerId ?? 'unknown',
        targetServiceId: doc.serviceId,
        method: doc.method ?? null,
        endpoint: doc.endpoint ?? null,
        statusCode: doc.statusCode ?? null,
      }));
  },

  async insertTrafficLogs(records) {
    if (records.length === 0) {
      return;
    }
    await TrafficLog.insertMany(records, { ordered: true });
  },

  async insertCoverageRecords(records) {
    if (records.length === 0) {
      return;
    }
    await Coverage.insertMany(records, { ordered: true });
  },

  async saveImportRecord(record) {
    const created = await TrafficImport.create(record);
    return {
      importId: created.importId,
      project: created.project,
      environment: created.environment,
      monitoringSource: created.monitoringSource,
      observationStart: created.observationStart,
      observationEnd: created.observationEnd,
      coveredServiceIds: created.coveredServiceIds,
      coverageCompleteDeclared: created.coverageCompleteDeclared,
      coverageEstablished: created.coverageEstablished,
      status: created.status,
      totalRecords: created.totalRecords,
      insertedCount: created.insertedCount,
      duplicateCount: created.duplicateCount,
      rejectedCount: created.rejectedCount,
      errors: created.errors.map((err) => ({
        index: err.index,
        ...(err.requestId ? { requestId: err.requestId } : {}),
        code: err.code as ImportValidationErrorDetail['code'],
        message: err.message,
      })),
      createdAt: created.createdAt,
    };
  },

  async listImportRecords(query) {
    const filter: Record<string, unknown> = {};
    if (query.project) filter.project = query.project;
    if (query.environment) filter.environment = query.environment;
    if (query.monitoringSource) filter.monitoringSource = query.monitoringSource;
    if (query.status) filter.status = query.status;

    const docs = await TrafficImport.find(filter).sort({ createdAt: -1 }).limit(query.limit).lean();

    return docs.map((doc) => ({
      importId: doc.importId,
      project: doc.project,
      environment: doc.environment,
      monitoringSource: doc.monitoringSource,
      observationStart: doc.observationStart,
      observationEnd: doc.observationEnd,
      coveredServiceIds: doc.coveredServiceIds,
      coverageCompleteDeclared: doc.coverageCompleteDeclared,
      coverageEstablished: doc.coverageEstablished,
      status: doc.status,
      totalRecords: doc.totalRecords,
      insertedCount: doc.insertedCount,
      duplicateCount: doc.duplicateCount,
      rejectedCount: doc.rejectedCount,
      errors: doc.errors.map((err) => ({
        index: err.index,
        ...(err.requestId ? { requestId: err.requestId } : {}),
        code: err.code as ImportValidationErrorDetail['code'],
        message: err.message,
      })),
      createdAt: doc.createdAt,
    }));
  },

  async findImportById(importId) {
    const doc = await TrafficImport.findOne({ importId }).lean();
    if (!doc) {
      return null;
    }

    return {
      importId: doc.importId,
      project: doc.project,
      environment: doc.environment,
      monitoringSource: doc.monitoringSource,
      observationStart: doc.observationStart,
      observationEnd: doc.observationEnd,
      coveredServiceIds: doc.coveredServiceIds,
      coverageCompleteDeclared: doc.coverageCompleteDeclared,
      coverageEstablished: doc.coverageEstablished,
      status: doc.status,
      totalRecords: doc.totalRecords,
      insertedCount: doc.insertedCount,
      duplicateCount: doc.duplicateCount,
      rejectedCount: doc.rejectedCount,
      errors: doc.errors.map((err) => ({
        index: err.index,
        ...(err.requestId ? { requestId: err.requestId } : {}),
        code: err.code as ImportValidationErrorDetail['code'],
        message: err.message,
      })),
      createdAt: doc.createdAt,
    };
  },

  async aggregateServiceTraffic(serviceId, query) {
    const pipeline = buildServiceTrafficAggregationPipeline(serviceId, query);
    const [facetResult] = await TrafficLog.aggregate<FacetAggregationOutput>(pipeline);

    const totalBucket = facetResult?.totals?.[0];

    return {
      totalRequests: totalBucket?.totalRequests ?? 0,
      totalErrors: totalBucket?.totalErrors ?? 0,
      mostRecentRequestAt: totalBucket?.mostRecentRequestAt
        ? new Date(totalBucket.mostRecentRequestAt)
        : null,
      oldestRequestAt: totalBucket?.oldestRequestAt ? new Date(totalBucket.oldestRequestAt) : null,
      uniqueEndpointCount: totalBucket?.uniqueEndpointCount ?? 0,
      perConsumer: (facetResult?.perConsumer ?? []).map((item) => ({
        consumerId: item.consumerId,
        requestCount: item.requestCount,
        errorCount: item.errorCount,
        lastSeenAt: item.lastSeenAt ? new Date(item.lastSeenAt) : null,
        methods: [...item.methods].sort(),
        endpoints: [...item.endpoints].sort(),
      })),
      dailyTrends: facetResult?.dailyTrends ?? [],
    };
  },

  async loadRegisteredServices() {
    const docs = await Service.find({}, { _id: 0, serviceId: 1, name: 1 }).lean();
    return docs.map((doc) => ({ serviceId: doc.serviceId, name: doc.name }));
  },

  async loadDeclaredConsumersForTarget(targetServiceId) {
    const docs = await Dependency.find(
      { dependencyId: targetServiceId },
      { _id: 0, serviceId: 1 },
    ).lean();
    return docs.map((doc) => doc.serviceId);
  },
};

export interface TrafficService {
  importTraffic(envelope: TrafficImportEnvelopeInput): Promise<TrafficImportRecordDTO>;
  getImportHistory(query: ImportHistoryQueryInput): Promise<TrafficImportRecordDTO[]>;
  getImportById(importId: string): Promise<TrafficImportRecordDTO | null>;
  getServiceTrafficAnalytics(
    serviceId: string,
    query: ServiceTrafficQueryInput,
  ): Promise<ServiceTrafficAnalyticsResponse>;
}

/**
 * Creates the traffic ingestion and analytics service backed by an injectable store.
 */
export function createTrafficService(
  store: TrafficDataStore = mongooseTrafficDataStore,
): TrafficService {
  return {
    async importTraffic(envelope) {
      const importId = crypto.randomUUID();

      const candidateRequestIds = Array.from(
        new Set(
          envelope.records
            .map((raw) =>
              typeof raw === 'object' &&
              raw !== null &&
              'requestId' in raw &&
              typeof (raw as { requestId?: unknown }).requestId === 'string'
                ? (raw as { requestId: string }).requestId.trim()
                : '',
            )
            .filter((id) => id.length > 0),
        ),
      );

      const existingRows = await store.findExistingRequests(
        envelope.project,
        envelope.environment,
        candidateRequestIds,
      );
      const existingByRequestId = new Map<string, ExistingTrafficFingerprint>();
      for (const row of existingRows) {
        existingByRequestId.set(row.requestId, row);
      }

      const evaluation = evaluateTrafficImportRecords(envelope, existingByRequestId);

      if (evaluation.acceptedRecords.length > 0) {
        const trafficDocs: TrafficLogInsertRecord[] = evaluation.acceptedRecords.map((record) => ({
          project: envelope.project,
          environment: envelope.environment,
          requestId: record.requestId,
          importId,
          serviceId: record.targetServiceId,
          timestamp: record.timestamp,
          requestCount: 1,
          source: envelope.monitoringSource,
          consumerId: record.sourceServiceId,
          method: record.method,
          endpoint: record.endpoint,
          statusCode: record.statusCode,
          errorCount: record.statusCode >= 500 ? 1 : 0,
        }));

        await store.insertTrafficLogs(trafficDocs);
      }

      const reportedAt = new Date();
      if (evaluation.status !== 'failed') {
        const coverageStatus = evaluation.coverageEstablished
          ? 'complete'
          : evaluation.totalRecords === 0 && !envelope.coverageComplete
            ? 'missing'
            : 'partial';
        const coveragePercent = evaluation.coverageEstablished ? 100 : 0;
        const evidenceNote = evaluation.coverageEstablished
          ? `Declared complete by "${envelope.monitoringSource}" for import ${importId}; accuracy depends on upstream source instrumentation.`
          : evaluation.status === 'partial'
            ? `Import ${importId} had rejected records; complete monitoring coverage cannot be established.`
            : `Monitoring source "${envelope.monitoringSource}" declared incomplete coverage for import ${importId}.`;

        const coverageDocs: CoverageInsertRecord[] = envelope.coveredServiceIds.map(
          (serviceId) => ({
            project: envelope.project,
            environment: envelope.environment,
            importId,
            serviceId,
            source: envelope.monitoringSource,
            coveragePercent,
            required: true,
            windowStart: envelope.observationStart,
            windowEnd: envelope.observationEnd,
            lastReportedAt: reportedAt,
            status: coverageStatus,
            declaredBySource: true,
            evidenceNote,
          }),
        );

        await store.insertCoverageRecords(coverageDocs);
      }

      return store.saveImportRecord({
        importId,
        project: envelope.project,
        environment: envelope.environment,
        monitoringSource: envelope.monitoringSource,
        observationStart: envelope.observationStart,
        observationEnd: envelope.observationEnd,
        coveredServiceIds: envelope.coveredServiceIds,
        coverageCompleteDeclared: envelope.coverageComplete,
        coverageEstablished: evaluation.coverageEstablished,
        status: evaluation.status,
        totalRecords: evaluation.totalRecords,
        insertedCount: evaluation.acceptedRecords.length,
        duplicateCount: evaluation.duplicateCount,
        rejectedCount: evaluation.rejectedCount,
        errors: evaluation.errors,
      });
    },

    async getImportHistory(query) {
      return store.listImportRecords(query);
    },

    async getImportById(importId) {
      return store.findImportById(importId);
    },

    async getServiceTrafficAnalytics(serviceId, query) {
      const [aggregation, registeredServices, declaredConsumers] = await Promise.all([
        store.aggregateServiceTraffic(serviceId, query),
        store.loadRegisteredServices(),
        store.loadDeclaredConsumersForTarget(serviceId),
      ]);

      const registeredServicesById = new Map<string, { name?: string }>();
      for (const svc of registeredServices) {
        registeredServicesById.set(svc.serviceId, { name: svc.name });
      }
      const targetMeta = registeredServicesById.get(serviceId);
      const declaredConsumerSet = new Set(declaredConsumers);

      const classified = classifyRuntimeConsumers(
        serviceId,
        aggregation.perConsumer,
        registeredServicesById,
        declaredConsumerSet,
      );

      return {
        serviceId,
        isRegisteredService: Boolean(targetMeta),
        serviceName: targetMeta?.name ?? null,
        project: query.project ?? null,
        environment: query.environment,
        windowStart: query.windowStart ?? null,
        windowEnd: query.windowEnd ?? null,
        totals: {
          totalRequests: aggregation.totalRequests,
          totalErrors: aggregation.totalErrors,
          mostRecentRequestAt: aggregation.mostRecentRequestAt,
          oldestRequestAt: aggregation.oldestRequestAt,
          uniqueEndpointCount: aggregation.uniqueEndpointCount,
          uniqueConsumerCount: classified.consumers.length,
        },
        consumers: classified.consumers,
        unregisteredConsumers: classified.unregisteredConsumers,
        undeclaredConsumers: classified.undeclaredConsumers,
        declaredConsumers: classified.declaredConsumers,
        dailyTrends: aggregation.dailyTrends,
        evidenceNote:
          'Observed traffic reflects ingested monitoring records matching the requested environment and observation window.',
      };
    },
  };
}

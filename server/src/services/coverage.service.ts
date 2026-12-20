import {
  analyzeMonitoringCoverage,
  type CoverageImportAuditInput,
  type CoverageIntervalInput,
  type MonitoringCoverageAnalysis,
} from '../analysis/monitoringCoverage';
import { Coverage, TrafficImport } from '../models';
import type { ServiceCoverageQueryInput } from '../validation';

export interface CoverageDataStore {
  loadCoverageForService(serviceId: string): Promise<CoverageIntervalInput[]>;
  loadImportsForService(serviceId: string): Promise<CoverageImportAuditInput[]>;
}

export const mongooseCoverageDataStore: CoverageDataStore = {
  async loadCoverageForService(serviceId) {
    const docs = await Coverage.find(
      { serviceId },
      {
        _id: 0,
        serviceId: 1,
        project: 1,
        environment: 1,
        source: 1,
        status: 1,
        windowStart: 1,
        windowEnd: 1,
        lastReportedAt: 1,
        coveragePercent: 1,
        declaredBySource: 1,
        importId: 1,
      },
    ).lean();

    return docs.map((doc) => ({
      serviceId: doc.serviceId,
      project: doc.project ?? 'default',
      environment: doc.environment ?? 'production',
      source: doc.source,
      status: doc.status,
      windowStart: new Date(doc.windowStart),
      windowEnd: new Date(doc.windowEnd),
      lastReportedAt: new Date(doc.lastReportedAt),
      coveragePercent: doc.coveragePercent,
      declaredBySource: doc.declaredBySource,
      ...(doc.importId ? { importId: doc.importId } : {}),
    }));
  },

  async loadImportsForService(serviceId) {
    const docs = await TrafficImport.find(
      { coveredServiceIds: serviceId },
      {
        _id: 0,
        importId: 1,
        project: 1,
        environment: 1,
        monitoringSource: 1,
        observationStart: 1,
        observationEnd: 1,
        coveredServiceIds: 1,
        coverageCompleteDeclared: 1,
        coverageEstablished: 1,
        status: 1,
      },
    ).lean();

    return docs.map((doc) => ({
      importId: doc.importId,
      project: doc.project,
      environment: doc.environment,
      monitoringSource: doc.monitoringSource,
      observationStart: new Date(doc.observationStart),
      observationEnd: new Date(doc.observationEnd),
      coveredServiceIds: doc.coveredServiceIds,
      coverageCompleteDeclared: doc.coverageCompleteDeclared,
      coverageEstablished: doc.coverageEstablished,
      status: doc.status,
    }));
  },
};

export interface CoverageService {
  getServiceCoverageStatus(
    serviceId: string,
    query: ServiceCoverageQueryInput,
    asOfDate?: Date,
  ): Promise<MonitoringCoverageAnalysis>;
}

/**
 * Creates the monitoring coverage evaluation service backed by a batched data store.
 */
export function createCoverageService(
  store: CoverageDataStore = mongooseCoverageDataStore,
): CoverageService {
  return {
    async getServiceCoverageStatus(serviceId, query, asOfDate) {
      const [coverageRecords, importAudits] = await Promise.all([
        store.loadCoverageForService(serviceId),
        store.loadImportsForService(serviceId),
      ]);

      return analyzeMonitoringCoverage(
        {
          serviceId,
          project: query.project,
          environment: query.environment,
          windowStart: query.windowStart,
          windowEnd: query.windowEnd,
          maxStalenessHours: query.maxStalenessHours,
          asOfDate,
        },
        coverageRecords,
        importAudits,
      );
    },
  };
}

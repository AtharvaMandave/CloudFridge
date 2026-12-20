import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { createTrafficService, type TrafficService } from '../services/traffic.service';
import type { Logger } from '../utils/logger';
import type {
  ImportHistoryQueryInput,
  ServiceTrafficQueryInput,
  TrafficImportEnvelopeInput,
} from '../validation';

export interface TrafficControllerDeps {
  trafficService?: TrafficService;
  logger?: Logger;
}

/**
 * Creates HTTP handlers for JSON traffic imports, import history, and service traffic analytics.
 */
export function createTrafficController(deps: TrafficControllerDeps = {}) {
  const trafficService = deps.trafficService ?? createTrafficService();

  return {
    importTraffic: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const envelope = req.body as TrafficImportEnvelopeInput;
        const result = await trafficService.importTraffic(envelope);

        deps.logger?.info('Traffic import processed', {
          importId: result.importId,
          project: result.project,
          environment: result.environment,
          monitoringSource: result.monitoringSource,
          status: result.status,
          totalRecords: result.totalRecords,
          insertedCount: result.insertedCount,
          duplicateCount: result.duplicateCount,
          rejectedCount: result.rejectedCount,
          coverageEstablished: result.coverageEstablished,
        });

        if (result.status === 'failed') {
          res.status(400).json({
            error: {
              code: 'IMPORT_FAILED',
              message:
                'Traffic import failed validation; no records were persisted and complete coverage was not established',
              details: result.errors,
            },
            import: result,
          });
          return;
        }

        res.status(201).json({ import: result });
      } catch (error) {
        next(error);
      }
    },

    getImportHistory: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query as unknown as ImportHistoryQueryInput;
        const imports = await trafficService.getImportHistory(query);
        res.status(200).json({
          imports,
          count: imports.length,
        });
      } catch (error) {
        next(error);
      }
    },

    getImportById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const importId = req.params.importId;
        if (!importId) {
          throw AppError.badRequest('importId route parameter is required');
        }

        const record = await trafficService.getImportById(importId);
        if (!record) {
          throw AppError.notFound(`Traffic import "${importId}" was not found`);
        }

        res.status(200).json({ import: record });
      } catch (error) {
        next(error);
      }
    },

    getServiceTrafficAnalytics: async (
      req: Request,
      res: Response,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const serviceId = req.params.serviceId;
        if (!serviceId) {
          throw AppError.badRequest('serviceId route parameter is required');
        }

        const query = req.query as unknown as ServiceTrafficQueryInput;
        const analytics = await trafficService.getServiceTrafficAnalytics(serviceId, query);

        deps.logger?.debug('Service traffic analytics computed', {
          serviceId,
          environment: query.environment,
          totalRequests: analytics.totals.totalRequests,
          unregisteredConsumers: analytics.unregisteredConsumers.length,
          undeclaredConsumers: analytics.undeclaredConsumers.length,
        });

        res.status(200).json(analytics);
      } catch (error) {
        next(error);
      }
    },
  };
}

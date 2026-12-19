import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import {
  createDependencyGraphService,
  type DependencyGraphService,
} from '../services/dependencyGraph.service';
import type { Logger } from '../utils/logger';

export interface GraphControllerDeps {
  graphService?: DependencyGraphService;
  logger?: Logger;
}

/**
 * Creates HTTP handlers for retrieving the dependency graph and analyzing removal impact.
 */
export function createGraphController(deps: GraphControllerDeps = {}) {
  const graphService = deps.graphService ?? createDependencyGraphService();

  return {
    getDependencyGraph: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await graphService.getDependencyGraph();
        deps.logger?.debug('Dependency graph computed', {
          registeredServiceCount: result.summary.registeredServiceCount,
          edgeCount: result.summary.edgeCount,
          cycleCount: result.summary.cycleCount,
        });
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    getServiceImpact: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const serviceId = req.params.serviceId;
        if (!serviceId) {
          throw AppError.badRequest('serviceId route parameter is required');
        }

        const impact = await graphService.getRemovalImpact(serviceId);
        if (!impact.targetExists) {
          throw AppError.notFound(`Service "${serviceId}" was not found in the dependency graph`);
        }

        deps.logger?.info('Removal impact analysis completed', {
          targetServiceId: impact.targetServiceId,
          directDependentCount: impact.summary.directDependentCount,
          indirectDependentCount: impact.summary.indirectDependentCount,
          unaffectedRegisteredCount: impact.summary.unaffectedRegisteredCount,
          cycleCount: impact.summary.cycleCount,
        });

        res.status(200).json(impact);
      } catch (error) {
        next(error);
      }
    },
  };
}

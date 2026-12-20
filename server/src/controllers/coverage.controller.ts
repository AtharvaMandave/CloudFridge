import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { createCoverageService, type CoverageService } from '../services/coverage.service';
import type { Logger } from '../utils/logger';
import type { ServiceCoverageQueryInput } from '../validation';

export interface CoverageControllerDeps {
  coverageService?: CoverageService;
  logger?: Logger;
  getNow?: () => Date;
}

/**
 * Creates HTTP handlers for monitoring coverage status evaluation.
 */
export function createCoverageController(deps: CoverageControllerDeps = {}) {
  const coverageService = deps.coverageService ?? createCoverageService();

  return {
    getServiceCoverageStatus: async (
      req: Request,
      res: Response,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const serviceId = req.params.serviceId;
        if (!serviceId) {
          throw AppError.badRequest('serviceId route parameter is required');
        }

        const query = req.query as unknown as ServiceCoverageQueryInput;
        const result = await coverageService.getServiceCoverageStatus(
          serviceId,
          query,
          deps.getNow?.(),
        );

        deps.logger?.debug('Monitoring coverage evaluated', {
          serviceId,
          environment: query.environment,
          overallStatus: result.overallStatus,
          coveragePercent: result.coveragePercent,
          gapCount: result.gaps.length,
          isOutdated: result.isOutdated,
        });

        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  };
}

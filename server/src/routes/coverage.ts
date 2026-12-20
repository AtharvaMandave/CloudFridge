import { Router } from 'express';
import {
  createCoverageController,
  type CoverageControllerDeps,
} from '../controllers/coverage.controller';
import { validateRequest } from '../middleware/validateRequest';
import { serviceCoverageQuerySchema, serviceIdParamSchema } from '../validation';

/**
 * Registers monitoring coverage evaluation routes under `/api/coverage`.
 *
 * - GET /api/coverage/services/:serviceId
 */
export function createCoverageRouter(deps: CoverageControllerDeps = {}): Router {
  const router = Router();
  const controller = createCoverageController(deps);

  router.get(
    '/services/:serviceId',
    validateRequest({ params: serviceIdParamSchema, query: serviceCoverageQuerySchema }),
    controller.getServiceCoverageStatus,
  );

  return router;
}

const coverageRouter = createCoverageRouter();
export default coverageRouter;

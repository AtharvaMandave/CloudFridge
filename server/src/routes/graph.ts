import { Router } from 'express';
import { createGraphController, type GraphControllerDeps } from '../controllers/graph.controller';
import { validateRequest } from '../middleware/validateRequest';
import { serviceIdParamSchema } from '../validation';

/**
 * Registers dependency graph and removal impact routes under `/api/graph`.
 *
 * - GET /api/graph
 * - GET /api/graph/impact/:serviceId
 */
export function createGraphRouter(deps: GraphControllerDeps = {}): Router {
  const router = Router();
  const controller = createGraphController(deps);

  router.get('/', controller.getDependencyGraph);
  router.get(
    '/impact/:serviceId',
    validateRequest({ params: serviceIdParamSchema }),
    controller.getServiceImpact,
  );

  return router;
}

const graphRouter = createGraphRouter();
export default graphRouter;

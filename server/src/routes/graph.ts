import { Router } from 'express';
import { createGraphController, type GraphControllerDeps } from '../controllers/graph.controller';
import { validateRequest } from '../middleware/validateRequest';
import { serviceIdParamSchema, simulateRetirementSchema } from '../validation';

/**
 * Registers dependency graph, impact analysis, and non-destructive simulation routes under `/api/graph`.
 *
 * - GET  /api/graph
 * - GET  /api/graph/impact/:serviceId
 * - POST /api/graph/simulate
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
  router.post(
    '/simulate',
    validateRequest({ body: simulateRetirementSchema }),
    controller.simulateRetirement,
  );

  return router;
}

const graphRouter = createGraphRouter();
export default graphRouter;

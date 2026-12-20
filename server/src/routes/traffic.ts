import { Router } from 'express';
import {
  createTrafficController,
  type TrafficControllerDeps,
} from '../controllers/traffic.controller';
import { validateRequest } from '../middleware/validateRequest';
import {
  importHistoryQuerySchema,
  importIdParamSchema,
  serviceIdParamSchema,
  serviceTrafficQuerySchema,
  trafficImportEnvelopeSchema,
} from '../validation';

/**
 * Registers runtime traffic ingestion, import history, and traffic analytics routes under `/api/traffic`.
 *
 * - POST /api/traffic/imports
 * - GET  /api/traffic/imports
 * - GET  /api/traffic/imports/:importId
 * - GET  /api/traffic/services/:serviceId
 */
export function createTrafficRouter(deps: TrafficControllerDeps = {}): Router {
  const router = Router();
  const controller = createTrafficController(deps);

  router.post(
    '/imports',
    validateRequest({ body: trafficImportEnvelopeSchema }),
    controller.importTraffic,
  );
  router.get(
    '/imports',
    validateRequest({ query: importHistoryQuerySchema }),
    controller.getImportHistory,
  );
  router.get(
    '/imports/:importId',
    validateRequest({ params: importIdParamSchema }),
    controller.getImportById,
  );
  router.get(
    '/services/:serviceId',
    validateRequest({ params: serviceIdParamSchema, query: serviceTrafficQuerySchema }),
    controller.getServiceTrafficAnalytics,
  );

  return router;
}

const trafficRouter = createTrafficRouter();
export default trafficRouter;

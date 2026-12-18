import { Router } from 'express';
import {
  createHealthController,
  type HealthControllerDeps,
} from '../controllers/health.controller';

/**
 * Registers health diagnostic routes under `/api/health`.
 */
export function createHealthRouter(deps: HealthControllerDeps): Router {
  const router = Router();
  const getHealth = createHealthController(deps);

  router.get('/', getHealth);

  return router;
}

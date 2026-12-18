import { Router } from 'express';
import type { DatabaseHealth } from '../config/database';
import { createHealthRouter } from './health.routes';

export interface ApiRouterDeps {
  environment: string;
  getDbHealth?: () => DatabaseHealth;
}

/**
 * Composes all versionless `/api` route modules for the modular monolith.
 */
export function createApiRouter(deps: ApiRouterDeps): Router {
  const router = Router();

  router.use(
    '/health',
    createHealthRouter({
      environment: deps.environment,
      getDbHealth: deps.getDbHealth,
    }),
  );

  return router;
}

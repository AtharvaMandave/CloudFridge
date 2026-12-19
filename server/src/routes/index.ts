import { Router } from 'express';
import {
  createDependencyGraphService,
  type GraphDataLoader,
} from '../services/dependencyGraph.service';
import type { DatabaseHealth } from '../utils/db';
import type { Logger } from '../utils/logger';
import { createGraphRouter } from './graph';
import { createHealthRouter } from './health';

export interface ApiRouterDeps {
  environment: string;
  getDbHealth?: () => DatabaseHealth;
  graphDataLoader?: GraphDataLoader;
  logger?: Logger;
}

/**
 * Composes all `/api` route modules for the modular monolith.
 */
export function createApiRouter(deps: ApiRouterDeps): Router {
  const router = Router();
  const graphService = deps.graphDataLoader
    ? createDependencyGraphService(deps.graphDataLoader)
    : undefined;

  router.use(
    '/health',
    createHealthRouter({
      environment: deps.environment,
      getDbHealth: deps.getDbHealth,
    }),
  );

  router.use(
    '/graph',
    createGraphRouter({
      graphService,
      logger: deps.logger,
    }),
  );

  return router;
}

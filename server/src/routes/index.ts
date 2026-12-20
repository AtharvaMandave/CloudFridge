import { Router } from 'express';
import {
  createAssessmentService,
  type AssessmentSnapshotStore,
} from '../services/assessment.service';
import { createCoverageService, type CoverageDataStore } from '../services/coverage.service';
import {
  createDependencyGraphService,
  type GraphDataLoader,
} from '../services/dependencyGraph.service';
import { createTaskService, type TaskDataStore } from '../services/task.service';
import { createTrafficService, type TrafficDataStore } from '../services/traffic.service';
import type { DatabaseHealth } from '../utils/db';
import type { Logger } from '../utils/logger';
import { createAssessmentRouter } from './assessments';
import { createCoverageRouter } from './coverage';
import { createGraphRouter } from './graph';
import { createHealthRouter } from './health';
import { createTrafficRouter } from './traffic';
import { registerWorkspaceRoutes } from './workspace';

export interface ApiRouterDeps {
  environment: string;
  getDbHealth?: () => DatabaseHealth;
  graphDataLoader?: GraphDataLoader;
  trafficDataStore?: TrafficDataStore;
  coverageDataStore?: CoverageDataStore;
  assessmentSnapshotStore?: AssessmentSnapshotStore;
  taskDataStore?: TaskDataStore;
  getNow?: () => Date;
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
  const trafficService = deps.trafficDataStore
    ? createTrafficService(deps.trafficDataStore)
    : undefined;
  const coverageService = deps.coverageDataStore
    ? createCoverageService(deps.coverageDataStore)
    : undefined;
  const assessmentService =
    deps.graphDataLoader ||
    deps.trafficDataStore ||
    deps.coverageDataStore ||
    deps.assessmentSnapshotStore ||
    deps.getNow
      ? createAssessmentService({
          graphDataLoader: deps.graphDataLoader,
          trafficDataStore: deps.trafficDataStore,
          coverageDataStore: deps.coverageDataStore,
          snapshotStore: deps.assessmentSnapshotStore,
          getNow: deps.getNow,
        })
      : undefined;
  const taskService =
    deps.taskDataStore || deps.getNow
      ? createTaskService(deps.taskDataStore, deps.getNow)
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

  router.use(
    '/traffic',
    createTrafficRouter({
      trafficService,
      logger: deps.logger,
    }),
  );

  router.use(
    '/coverage',
    createCoverageRouter({
      coverageService,
      getNow: deps.getNow,
      logger: deps.logger,
    }),
  );

  router.use(
    '/assessments',
    createAssessmentRouter({
      assessmentService,
      logger: deps.logger,
    }),
  );

  registerWorkspaceRoutes(router, deps.logger, taskService);

  return router;
}

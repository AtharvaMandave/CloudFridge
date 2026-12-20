import { Router } from 'express';
import { createWorkspaceController } from '../controllers/workspace.controller';
import { validateRequest } from '../middleware/validateRequest';
import type { TaskService } from '../services/task.service';
import type { Logger } from '../utils/logger';
import {
  createDependencySchema,
  createMigrationTaskSchema,
  createProjectSchema,
  createServiceSchema,
  createTasksFromAssessmentSchema,
  dashboardOverviewQuerySchema,
  deleteDependencyParamsSchema,
  listDependenciesQuerySchema,
  listMigrationTasksQuerySchema,
  listServicesQuerySchema,
  serviceIdParamSchema,
  taskIdParamSchema,
  updateMigrationTaskSchema,
  updateServiceSchema,
} from '../validation';

/**
 * Registers projects, services, dependencies, migration tasks, dashboard overview,
 * and sample-project seeding endpoints under `/api`.
 */
export function registerWorkspaceRoutes(
  router: Router,
  logger?: Logger,
  taskService?: TaskService,
): void {
  const ctrl = createWorkspaceController(logger, taskService);

  // Projects
  router.get('/projects', ctrl.listProjects);
  router.post('/projects', validateRequest({ body: createProjectSchema }), ctrl.createProject);

  // Services
  router.get('/services', validateRequest({ query: listServicesQuerySchema }), ctrl.listServices);
  router.post('/services', validateRequest({ body: createServiceSchema }), ctrl.createService);
  router.patch(
    '/services/:serviceId',
    validateRequest({ params: serviceIdParamSchema, body: updateServiceSchema }),
    ctrl.updateService,
  );
  router.post(
    '/services/:serviceId/archive',
    validateRequest({ params: serviceIdParamSchema }),
    ctrl.archiveService,
  );

  // Dependencies
  router.get(
    '/dependencies',
    validateRequest({ query: listDependenciesQuerySchema }),
    ctrl.listDependencies,
  );
  router.post(
    '/dependencies',
    validateRequest({ body: createDependencySchema }),
    ctrl.createDependency,
  );
  router.delete(
    '/dependencies/:serviceId/:dependencyId',
    validateRequest({ params: deleteDependencyParamsSchema }),
    ctrl.deleteDependency,
  );

  // Migration Tasks
  router.get('/tasks', validateRequest({ query: listMigrationTasksQuerySchema }), ctrl.listTasks);
  router.post('/tasks', validateRequest({ body: createMigrationTaskSchema }), ctrl.createTask);
  router.post(
    '/tasks/from-assessment',
    validateRequest({ body: createTasksFromAssessmentSchema }),
    ctrl.createTasksFromAssessment,
  );
  router.patch(
    '/tasks/:taskId',
    validateRequest({ params: taskIdParamSchema, body: updateMigrationTaskSchema }),
    ctrl.updateTask,
  );
  router.delete('/tasks/:taskId', validateRequest({ params: taskIdParamSchema }), ctrl.deleteTask);

  // Dashboard Overview & Sample Loader
  router.get(
    '/dashboard/overview',
    validateRequest({ query: dashboardOverviewQuerySchema }),
    ctrl.getOverviewSummary,
  );
  router.post('/samples/load', ctrl.loadSampleProject);
}

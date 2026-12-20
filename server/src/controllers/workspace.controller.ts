import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { createTaskService, type TaskService } from '../services/task.service';
import { workspaceService } from '../services/workspace.service';
import type { Logger } from '../utils/logger';
import type {
  CreateDependencyInput,
  CreateMigrationTaskInput,
  CreateProjectInput,
  CreateServiceInput,
  DashboardOverviewQueryInput,
  ListDependenciesQueryInput,
  ListMigrationTasksQueryInput,
  ListServicesQueryInput,
  UpdateMigrationTaskInput,
  UpdateServiceInput,
} from '../validation';

export function createWorkspaceController(logger?: Logger, taskService?: TaskService) {
  const tasksSvc = taskService ?? createTaskService();
  return {
    listProjects: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const projects = await workspaceService.listProjects();
        res.status(200).json({ projects, count: projects.length });
      } catch (error) {
        next(error);
      }
    },

    createProject: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const project = await workspaceService.createProject(req.body as CreateProjectInput);
        logger?.info('Project created', { projectId: project.projectId });
        res.status(201).json({ project });
      } catch (error) {
        next(error);
      }
    },

    listServices: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query as unknown as ListServicesQueryInput;
        const services = await workspaceService.listServices(query);
        res.status(200).json({ services, count: services.length });
      } catch (error) {
        next(error);
      }
    },

    createService: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const service = await workspaceService.createService(req.body as CreateServiceInput);
        logger?.info('Service registered', { serviceId: service.serviceId });
        res.status(201).json({ service });
      } catch (error) {
        next(error);
      }
    },

    updateService: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const serviceId = req.params.serviceId;
        if (!serviceId) throw AppError.badRequest('serviceId is required');
        const service = await workspaceService.updateService(
          serviceId,
          req.body as UpdateServiceInput,
        );
        logger?.info('Service updated', { serviceId });
        res.status(200).json({ service });
      } catch (error) {
        next(error);
      }
    },

    archiveService: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const serviceId = req.params.serviceId;
        if (!serviceId) throw AppError.badRequest('serviceId is required');
        const service = await workspaceService.archiveService(serviceId);
        logger?.info('Service archived', { serviceId });
        res.status(200).json({ service });
      } catch (error) {
        next(error);
      }
    },

    listDependencies: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query as unknown as ListDependenciesQueryInput;
        const dependencies = await workspaceService.listDependencies(query);
        res.status(200).json({ dependencies, count: dependencies.length });
      } catch (error) {
        next(error);
      }
    },

    createDependency: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const dependency = await workspaceService.createDependency(
          req.body as CreateDependencyInput,
        );
        logger?.info('Dependency created', {
          serviceId: dependency.serviceId,
          dependencyId: dependency.dependencyId,
        });
        res.status(201).json({ dependency });
      } catch (error) {
        next(error);
      }
    },

    deleteDependency: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { serviceId, dependencyId } = req.params;
        if (!serviceId || !dependencyId) {
          throw AppError.badRequest('serviceId and dependencyId are required');
        }
        const deleted = await workspaceService.deleteDependency(serviceId, dependencyId);
        logger?.info('Dependency deleted', { serviceId, dependencyId });
        res.status(200).json({ dependency: deleted });
      } catch (error) {
        next(error);
      }
    },

    listTasks: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query as unknown as ListMigrationTasksQueryInput;
        const result = await tasksSvc.listTasks(query);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },

    createTask: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const task = await tasksSvc.createTask(req.body as CreateMigrationTaskInput);
        res.status(201).json({ task });
      } catch (error) {
        next(error);
      }
    },

    createTasksFromAssessment: async (
      req: Request,
      res: Response,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const { assessmentId } = req.body as { assessmentId: string };
        const result = await tasksSvc.createTasksFromAssessment(assessmentId);
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },

    updateTask: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const taskId = req.params.taskId;
        if (!taskId) throw AppError.badRequest('taskId is required');
        const task = await tasksSvc.updateTask(taskId, req.body as UpdateMigrationTaskInput);
        res.status(200).json({ task });
      } catch (error) {
        next(error);
      }
    },

    deleteTask: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const taskId = req.params.taskId;
        if (!taskId) throw AppError.badRequest('taskId is required');
        const task = await tasksSvc.deleteTask(taskId);
        res.status(200).json({ task });
      } catch (error) {
        next(error);
      }
    },

    getOverviewSummary: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query as unknown as DashboardOverviewQueryInput;
        const overview = await workspaceService.getOverviewSummary(query);
        res.status(200).json(overview);
      } catch (error) {
        next(error);
      }
    },

    loadSampleProject: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await workspaceService.loadSampleProject();
        logger?.info('Sample project loaded', result);
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },
  };
}

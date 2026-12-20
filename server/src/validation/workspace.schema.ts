import { z } from 'zod';
import { TASK_PRIORITIES, TASK_SOURCES, TASK_STATUSES } from '../models/MigrationTask';

export const createProjectSchema = z
  .object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    name: z.string().trim().min(1, 'name is required'),
    description: z.string().trim().optional(),
    environments: z
      .array(z.string().trim().min(1))
      .min(1, 'At least one environment is required')
      .default(['production', 'staging']),
    defaultEnvironment: z.string().trim().min(1).default('production'),
  })
  .refine((data) => data.environments.includes(data.defaultEnvironment), {
    message: 'defaultEnvironment must be listed in environments',
    path: ['defaultEnvironment'],
  });

export const listDependenciesQuerySchema = z.object({
  serviceId: z.string().trim().min(1).optional(),
  dependencyId: z.string().trim().min(1).optional(),
});

export const deleteDependencyParamsSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
  dependencyId: z.string().trim().min(1, 'dependencyId is required'),
});

export const simulateRetirementSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
  excludeEdges: z
    .array(
      z.object({
        serviceId: z.string().trim().min(1),
        dependencyId: z.string().trim().min(1),
      }),
    )
    .default([]),
});

export const dashboardOverviewQuerySchema = z.object({
  project: z.string().trim().min(1).optional(),
  environment: z.string().trim().min(1).optional(),
});

export const createMigrationTaskSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
  assessmentId: z.string().trim().min(1).optional(),
  project: z.string().trim().min(1).default('default'),
  environment: z.string().trim().min(1).default('production'),
  title: z.string().trim().min(1, 'title is required'),
  description: z.string().trim().optional(),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  status: z.enum(TASK_STATUSES).default('pending'),
  source: z.enum(TASK_SOURCES).default('manual'),
});

export const createTasksFromAssessmentSchema = z.object({
  assessmentId: z.string().trim().min(1, 'assessmentId is required'),
});

export const updateMigrationTaskSchema = z
  .object({
    title: z.string().trim().min(1).optional(),
    description: z.string().trim().optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const listMigrationTasksQuerySchema = z.object({
  serviceId: z.string().trim().min(1).optional(),
  project: z.string().trim().min(1).optional(),
  environment: z.string().trim().min(1).optional(),
  status: z.enum(TASK_STATUSES).optional(),
});

export const taskIdParamSchema = z.object({
  taskId: z.string().trim().min(1, 'taskId is required'),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type ListDependenciesQueryInput = z.infer<typeof listDependenciesQuerySchema>;
export type SimulateRetirementInput = z.infer<typeof simulateRetirementSchema>;
export type DashboardOverviewQueryInput = z.infer<typeof dashboardOverviewQuerySchema>;
export type CreateMigrationTaskInput = z.infer<typeof createMigrationTaskSchema>;
export type UpdateMigrationTaskInput = z.infer<typeof updateMigrationTaskSchema>;
export type ListMigrationTasksQueryInput = z.infer<typeof listMigrationTasksQuerySchema>;

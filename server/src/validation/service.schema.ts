import { z } from 'zod';
import { SERVICE_CRITICALITIES, SERVICE_STATUSES } from '../models/Service';

export const serviceIdParamSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
});

export const createServiceSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
  name: z.string().trim().min(1, 'name is required'),
  description: z.string().trim().optional(),
  project: z.string().trim().min(1).default('default'),
  owner: z.string().trim().optional(),
  version: z.string().trim().min(1).default('1.0.0'),
  criticality: z.enum(SERVICE_CRITICALITIES).default('medium'),
  environment: z.string().trim().min(1).default('production'),
  status: z.enum(SERVICE_STATUSES).default('active'),
});

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    description: z.string().trim().optional(),
    project: z.string().trim().min(1).optional(),
    owner: z.string().trim().optional(),
    version: z.string().trim().min(1).optional(),
    criticality: z.enum(SERVICE_CRITICALITIES).optional(),
    environment: z.string().trim().min(1).optional(),
    status: z.enum(SERVICE_STATUSES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const listServicesQuerySchema = z.object({
  project: z.string().trim().min(1).optional(),
  environment: z.string().trim().min(1).optional(),
  status: z.enum(SERVICE_STATUSES).optional(),
  search: z.string().trim().optional(),
  includeArchived: z.coerce.boolean().default(false),
});

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type ListServicesQueryInput = z.infer<typeof listServicesQuerySchema>;

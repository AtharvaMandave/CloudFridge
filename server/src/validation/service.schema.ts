import { z } from 'zod';
import { SERVICE_STATUSES } from '../models/Service';

export const serviceIdParamSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
});

export const createServiceSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
  name: z.string().trim().min(1, 'name is required'),
  description: z.string().trim().optional(),
  owner: z.string().trim().optional(),
  environment: z.string().trim().min(1).default('production'),
  status: z.enum(SERVICE_STATUSES).default('active'),
});

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    description: z.string().trim().optional(),
    owner: z.string().trim().optional(),
    environment: z.string().trim().min(1).optional(),
    status: z.enum(SERVICE_STATUSES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

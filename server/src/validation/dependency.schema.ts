import { z } from 'zod';
import { DEPENDENCY_TYPES } from '../models/Dependency';

export const createDependencySchema = z
  .object({
    serviceId: z.string().trim().min(1, 'serviceId is required'),
    dependencyId: z.string().trim().min(1, 'dependencyId is required'),
    dependencyType: z.enum(DEPENDENCY_TYPES).default('runtime'),
    declaredBy: z.string().trim().optional(),
    notes: z.string().trim().optional(),
  })
  .refine((data) => data.serviceId !== data.dependencyId, {
    message: 'A service cannot declare a dependency on itself',
    path: ['dependencyId'],
  });

export type CreateDependencyInput = z.infer<typeof createDependencySchema>;

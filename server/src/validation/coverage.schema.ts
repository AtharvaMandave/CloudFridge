import { z } from 'zod';
import { COVERAGE_STATUSES } from '../models/Coverage';

export const createCoverageSchema = z
  .object({
    serviceId: z.string().trim().min(1, 'serviceId is required'),
    source: z.string().trim().min(1, 'source is required'),
    coveragePercent: z.number().min(0).max(100),
    required: z.boolean().default(true),
    windowStart: z.coerce.date(),
    windowEnd: z.coerce.date(),
    lastReportedAt: z.coerce.date(),
    status: z.enum(COVERAGE_STATUSES),
  })
  .refine((data) => data.windowEnd >= data.windowStart, {
    message: 'windowEnd must be greater than or equal to windowStart',
    path: ['windowEnd'],
  });

export type CreateCoverageInput = z.infer<typeof createCoverageSchema>;

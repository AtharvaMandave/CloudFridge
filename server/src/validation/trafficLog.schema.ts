import { z } from 'zod';

export const createTrafficLogSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
  timestamp: z.coerce.date(),
  requestCount: z.number().int().min(0, 'requestCount must be non-negative'),
  source: z.string().trim().min(1, 'source is required'),
  consumerId: z.string().trim().min(1).nullable().optional(),
  endpoint: z.string().trim().optional(),
  errorCount: z.number().int().min(0, 'errorCount must be non-negative').default(0),
});

export type CreateTrafficLogInput = z.infer<typeof createTrafficLogSchema>;

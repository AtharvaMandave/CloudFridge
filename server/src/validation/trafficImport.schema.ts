import { z } from 'zod';
import { TRAFFIC_IMPORT_STATUSES } from '../models/TrafficImport';
import { HTTP_METHODS } from '../models/TrafficLog';

export const MAX_IMPORT_RECORDS = 5_000;
export const MAX_IMPORT_PAYLOAD_LIMIT = '2mb';

const validDateSchema = z.coerce
  .date({ invalid_type_error: 'Must be a valid ISO-8601 date or timestamp' })
  .refine((date) => !Number.isNaN(date.getTime()), 'Must be a valid date');

export const trafficRequestRecordSchema = z.object({
  requestId: z.string().trim().min(1, 'requestId is required'),
  timestamp: validDateSchema,
  sourceServiceId: z.string().trim().min(1, 'sourceServiceId is required'),
  targetServiceId: z.string().trim().min(1, 'targetServiceId is required'),
  method: z
    .string({ required_error: 'method is required' })
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.enum(HTTP_METHODS)),
  endpoint: z.string().trim().min(1, 'endpoint is required'),
  statusCode: z.coerce
    .number({ invalid_type_error: 'statusCode must be a number' })
    .int('statusCode must be an integer')
    .min(100, 'statusCode must be between 100 and 599')
    .max(599, 'statusCode must be between 100 and 599'),
});

export const trafficImportEnvelopeSchema = z
  .object({
    project: z.string().trim().min(1, 'project is required'),
    environment: z.string().trim().min(1, 'environment is required'),
    monitoringSource: z.string().trim().min(1, 'monitoringSource is required'),
    observationStart: validDateSchema,
    observationEnd: validDateSchema,
    coveredServiceIds: z
      .array(z.string().trim().min(1, 'coveredServiceIds cannot contain empty strings'))
      .min(1, 'At least one covered service identifier is required')
      .transform((ids) => Array.from(new Set(ids))),
    coverageComplete: z.boolean({ required_error: 'coverageComplete is required' }),
    records: z
      .array(z.unknown(), { required_error: 'records must be an array' })
      .max(
        MAX_IMPORT_RECORDS,
        `Import exceeds maximum allowed record count (${MAX_IMPORT_RECORDS})`,
      ),
  })
  .refine((data) => data.observationEnd.getTime() > data.observationStart.getTime(), {
    message: 'observationEnd must be strictly after observationStart',
    path: ['observationEnd'],
  });

export const importIdParamSchema = z.object({
  importId: z.string().trim().min(1, 'importId is required'),
});

export const importHistoryQuerySchema = z.object({
  project: z.string().trim().min(1).optional(),
  environment: z.string().trim().min(1).optional(),
  monitoringSource: z.string().trim().min(1).optional(),
  status: z.enum(TRAFFIC_IMPORT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const serviceTrafficQuerySchema = z
  .object({
    environment: z.string().trim().min(1, 'environment query parameter is required'),
    project: z.string().trim().min(1).optional(),
    windowStart: validDateSchema.optional(),
    windowEnd: validDateSchema.optional(),
  })
  .refine(
    (data) =>
      !data.windowStart || !data.windowEnd || data.windowEnd.getTime() > data.windowStart.getTime(),
    {
      message: 'windowEnd must be strictly after windowStart',
      path: ['windowEnd'],
    },
  );

export const serviceCoverageQuerySchema = z
  .object({
    environment: z.string().trim().min(1, 'environment query parameter is required'),
    project: z.string().trim().min(1).optional(),
    windowStart: validDateSchema,
    windowEnd: validDateSchema,
    maxStalenessHours: z.coerce.number().positive().max(8760).default(24),
  })
  .refine((data) => data.windowEnd.getTime() > data.windowStart.getTime(), {
    message: 'windowEnd must be strictly after windowStart',
    path: ['windowEnd'],
  });

export type TrafficRequestRecordInput = z.infer<typeof trafficRequestRecordSchema>;
export type TrafficImportEnvelopeInput = z.infer<typeof trafficImportEnvelopeSchema>;
export type ImportHistoryQueryInput = z.infer<typeof importHistoryQuerySchema>;
export type ServiceTrafficQueryInput = z.infer<typeof serviceTrafficQuerySchema>;
export type ServiceCoverageQueryInput = z.infer<typeof serviceCoverageQuerySchema>;

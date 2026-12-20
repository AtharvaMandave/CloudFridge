import { z } from 'zod';
import {
  ASSESSMENT_STATUSES,
  DEFAULT_REQUIRED_OBSERVATION_DAYS,
} from '../analysis/assessmentEngine';

const validDateSchema = z.coerce
  .date({ invalid_type_error: 'Must be a valid ISO-8601 date or timestamp' })
  .refine((date) => !Number.isNaN(date.getTime()), 'Must be a valid date');

/**
 * Strictly validates assessment execution requests.
 * `.strict()` guarantees callers cannot inject `status`, `verdict`, or override safety flags.
 */
export const runAssessmentSchema = z
  .object({
    serviceId: z.string().trim().min(1, 'serviceId is required'),
    environment: z.string().trim().min(1, 'environment is required'),
    project: z.string().trim().min(1).optional(),
    windowStart: validDateSchema,
    windowEnd: validDateSchema,
    requiredObservationDays: z.coerce
      .number()
      .int('requiredObservationDays must be an integer')
      .min(1)
      .max(365)
      .default(DEFAULT_REQUIRED_OBSERVATION_DAYS),
    maxStalenessHours: z.coerce.number().positive().max(8760).default(24),
  })
  .strict()
  .refine((data) => data.windowEnd.getTime() > data.windowStart.getTime(), {
    message: 'windowEnd must be strictly after windowStart',
    path: ['windowEnd'],
  });

export const assessmentIdParamSchema = z.object({
  assessmentId: z.string().trim().min(1, 'assessmentId is required'),
});

export const listAssessmentsQuerySchema = z.object({
  serviceId: z.string().trim().min(1).optional(),
  environment: z.string().trim().min(1).optional(),
  project: z.string().trim().min(1).optional(),
  status: z.enum(ASSESSMENT_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const compareAssessmentsQuerySchema = z
  .object({
    baselineId: z.string().trim().min(1, 'baselineId query parameter is required'),
    candidateId: z.string().trim().min(1, 'candidateId query parameter is required'),
  })
  .refine((data) => data.baselineId !== data.candidateId, {
    message: 'baselineId and candidateId must reference two distinct assessments',
    path: ['candidateId'],
  });

export type RunAssessmentInput = z.infer<typeof runAssessmentSchema>;
export type ListAssessmentsQueryInput = z.infer<typeof listAssessmentsQuerySchema>;
export type CompareAssessmentsQueryInput = z.infer<typeof compareAssessmentsQuerySchema>;

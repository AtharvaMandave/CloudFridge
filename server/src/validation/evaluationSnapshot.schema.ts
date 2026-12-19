import { z } from 'zod';
import { EVALUATION_VERDICTS } from '../models/EvaluationSnapshot';

export const evaluationEvidenceSchema = z.object({
  declaredDependencyCount: z.number().int().min(0),
  observedRequestCount: z.number().int().min(0),
  unknownConsumerCount: z.number().int().min(0),
  requiredCoverageComplete: z.boolean(),
  missingCoverageSources: z.array(z.string().trim().min(1)).default([]),
});

export const createEvaluationSnapshotSchema = z.object({
  serviceId: z.string().trim().min(1, 'serviceId is required'),
  evaluatedAt: z.coerce.date().optional(),
  verdict: z.enum(EVALUATION_VERDICTS),
  advisoryOnly: z.literal(true).default(true),
  requiresHumanReview: z.literal(true).default(true),
  summary: z.string().trim().min(1, 'summary is required'),
  reasons: z.array(z.string().trim().min(1)).default([]),
  evidence: evaluationEvidenceSchema,
  ruleVersion: z.string().trim().min(1).default('1.0.0'),
});

export type CreateEvaluationSnapshotInput = z.infer<typeof createEvaluationSnapshotSchema>;

import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { createAssessmentService, type AssessmentService } from '../services/assessment.service';
import type { Logger } from '../utils/logger';
import type {
  CompareAssessmentsQueryInput,
  ListAssessmentsQueryInput,
  RunAssessmentInput,
} from '../validation';

export interface AssessmentControllerDeps {
  assessmentService?: AssessmentService;
  logger?: Logger;
}

/**
 * Creates HTTP handlers for running, listing, retrieving, and comparing
 * immutable retirement assessments. No mutation (PUT/PATCH/DELETE) endpoints exist.
 */
export function createAssessmentController(deps: AssessmentControllerDeps = {}) {
  const assessmentService = deps.assessmentService ?? createAssessmentService();

  return {
    runAssessment: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const input = req.body as RunAssessmentInput;
        const assessment = await assessmentService.runAssessment(input);

        deps.logger?.info('Retirement assessment evaluated and snapshot stored', {
          assessmentId: assessment.assessmentId,
          serviceId: assessment.service.serviceId,
          environment: assessment.environment,
          status: assessment.status,
          blockerCount: assessment.blockingConditions.length,
          limitationCount: assessment.coverageLimitations.length,
          observedRequestCount: assessment.observedRequestCount,
        });

        res.status(201).json({ assessment });
      } catch (error) {
        next(error);
      }
    },

    listAssessments: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query as unknown as ListAssessmentsQueryInput;
        const assessments = await assessmentService.listAssessments(query);
        res.status(200).json({
          assessments,
          count: assessments.length,
        });
      } catch (error) {
        next(error);
      }
    },

    getAssessmentById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const assessmentId = req.params.assessmentId;
        if (!assessmentId) {
          throw AppError.badRequest('assessmentId route parameter is required');
        }

        const assessment = await assessmentService.getAssessmentById(assessmentId);
        if (!assessment) {
          throw AppError.notFound(`Assessment "${assessmentId}" was not found`);
        }

        res.status(200).json({ assessment });
      } catch (error) {
        next(error);
      }
    },

    compareAssessments: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const query = req.query as unknown as CompareAssessmentsQueryInput;
        const comparison = await assessmentService.compareAssessmentsById(
          query.baselineId,
          query.candidateId,
        );
        res.status(200).json({ comparison });
      } catch (error) {
        next(error);
      }
    },
  };
}

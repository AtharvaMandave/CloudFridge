import { Router } from 'express';
import {
  createAssessmentController,
  type AssessmentControllerDeps,
} from '../controllers/assessment.controller';
import { validateRequest } from '../middleware/validateRequest';
import {
  assessmentIdParamSchema,
  compareAssessmentsQuerySchema,
  listAssessmentsQuerySchema,
  runAssessmentSchema,
} from '../validation';

/**
 * Registers retirement assessment routes under `/api/assessments`.
 *
 * - POST /api/assessments
 * - GET  /api/assessments
 * - GET  /api/assessments/compare?baselineId=...&candidateId=...
 * - GET  /api/assessments/:assessmentId
 *
 * Note: Intentionally exposes no PUT/PATCH/DELETE handlers so immutable snapshots
 * and rule-derived assessment statuses can never be edited or bypassed.
 */
export function createAssessmentRouter(deps: AssessmentControllerDeps = {}): Router {
  const router = Router();
  const controller = createAssessmentController(deps);

  router.post('/', validateRequest({ body: runAssessmentSchema }), controller.runAssessment);
  router.get(
    '/',
    validateRequest({ query: listAssessmentsQuerySchema }),
    controller.listAssessments,
  );
  router.get(
    '/compare',
    validateRequest({ query: compareAssessmentsQuerySchema }),
    controller.compareAssessments,
  );
  router.get(
    '/:assessmentId',
    validateRequest({ params: assessmentIdParamSchema }),
    controller.getAssessmentById,
  );

  return router;
}

const assessmentRouter = createAssessmentRouter();
export default assessmentRouter;

import {
  compareAssessments,
  evaluateServiceRetirement,
  type AssessmentComparisonResult,
  type AssessmentSnapshotPayload,
} from '../analysis/assessmentEngine';
import {
  analyzeRemovalImpact,
  buildDependencyGraph,
  type GraphDependencyInput,
  type GraphServiceInput,
} from '../analysis/dependencyGraph';
import { AppError } from '../errors/AppError';
import { EvaluationSnapshot, TrafficImport } from '../models';
import type { ListAssessmentsQueryInput, RunAssessmentInput } from '../validation';
import { createCoverageService, type CoverageDataStore } from './coverage.service';
import { mongooseGraphDataLoader, type GraphDataLoader } from './dependencyGraph.service';
import { createTrafficService, type TrafficDataStore } from './traffic.service';

export interface AssessmentSnapshotStore {
  saveSnapshot(snapshot: AssessmentSnapshotPayload): Promise<AssessmentSnapshotPayload>;
  findSnapshotById(assessmentId: string): Promise<AssessmentSnapshotPayload | null>;
  listSnapshots(query: ListAssessmentsQueryInput): Promise<AssessmentSnapshotPayload[]>;
  listOverlappingImportIds(
    serviceId: string,
    environment: string,
    project: string | undefined,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<string[]>;
}

export interface AssessmentServiceDeps {
  graphDataLoader?: GraphDataLoader;
  trafficDataStore?: TrafficDataStore;
  coverageDataStore?: CoverageDataStore;
  snapshotStore?: AssessmentSnapshotStore;
  getNow?: () => Date;
}

function hydrateSnapshotDates(raw: AssessmentSnapshotPayload): AssessmentSnapshotPayload {
  return {
    ...raw,
    assessedAt: new Date(raw.assessedAt),
    mostRecentRequestAt: raw.mostRecentRequestAt ? new Date(raw.mostRecentRequestAt) : null,
    observationWindow: {
      ...raw.observationWindow,
      start: new Date(raw.observationWindow.start),
      end: new Date(raw.observationWindow.end),
    },
    coverageStatus: {
      ...raw.coverageStatus,
      latestReportedAt: raw.coverageStatus.latestReportedAt
        ? new Date(raw.coverageStatus.latestReportedAt)
        : null,
      gaps: raw.coverageStatus.gaps.map((g) => ({
        ...g,
        start: new Date(g.start),
        end: new Date(g.end),
      })),
    },
    unknownAndUndeclaredConsumers: {
      unregisteredConsumers: raw.unknownAndUndeclaredConsumers.unregisteredConsumers.map((c) => ({
        ...c,
        lastSeenAt: c.lastSeenAt ? new Date(c.lastSeenAt) : null,
      })),
      undeclaredConsumers: raw.unknownAndUndeclaredConsumers.undeclaredConsumers.map((c) => ({
        ...c,
        lastSeenAt: c.lastSeenAt ? new Date(c.lastSeenAt) : null,
      })),
    },
  };
}

export const mongooseAssessmentSnapshotStore: AssessmentSnapshotStore = {
  async saveSnapshot(snapshot) {
    const verdict = snapshot.status.toLowerCase() as
      'blocked' | 'insufficient_evidence' | 'eligible_for_review';

    await EvaluationSnapshot.create({
      assessmentId: snapshot.assessmentId,
      serviceId: snapshot.service.serviceId,
      assessedAt: snapshot.assessedAt,
      evaluatedAt: snapshot.assessedAt,
      status: snapshot.status,
      verdict,
      project: snapshot.project,
      environment: snapshot.environment,
      advisoryOnly: true,
      requiresHumanReview: true,
      automaticShutdownAllowed: false,
      summary: snapshot.summary,
      reasons: [
        ...snapshot.blockingConditions.map((b) => b.description),
        ...snapshot.coverageLimitations.map((l) => l.message),
      ],
      evidence: {
        declaredDependencyCount: snapshot.directDependents.length,
        observedRequestCount: snapshot.observedRequestCount,
        unknownConsumerCount:
          snapshot.unknownAndUndeclaredConsumers.unregisteredConsumers.length +
          snapshot.unknownAndUndeclaredConsumers.undeclaredConsumers.length,
        requiredCoverageComplete:
          snapshot.coverageStatus.isWindowComplete && !snapshot.coverageStatus.isOutdated,
        missingCoverageSources: snapshot.coverageLimitations.map((l) => l.code),
      },
      snapshot,
      ruleVersion: snapshot.evidenceReferences.evaluationRuleVersion,
    });

    return snapshot;
  },

  async findSnapshotById(assessmentId) {
    const doc = await EvaluationSnapshot.findOne({ assessmentId }).lean();
    if (!doc || !doc.snapshot) {
      return null;
    }
    return hydrateSnapshotDates(doc.snapshot as AssessmentSnapshotPayload);
  },

  async listSnapshots(query) {
    const filter: Record<string, unknown> = {};
    if (query.serviceId) filter.serviceId = query.serviceId;
    if (query.environment) filter.environment = query.environment;
    if (query.project) filter.project = query.project;
    if (query.status) filter.status = query.status;

    const docs = await EvaluationSnapshot.find(filter)
      .sort({ assessedAt: -1 })
      .limit(query.limit)
      .lean();

    return docs
      .filter((doc) => Boolean(doc.snapshot))
      .map((doc) => hydrateSnapshotDates(doc.snapshot as AssessmentSnapshotPayload));
  },

  async listOverlappingImportIds(serviceId, environment, project, windowStart, windowEnd) {
    const filter: Record<string, unknown> = {
      coveredServiceIds: serviceId,
      environment,
      observationEnd: { $gt: windowStart },
      observationStart: { $lt: windowEnd },
    };
    if (project) {
      filter.project = project;
    }

    const docs = await TrafficImport.find(filter, { _id: 0, importId: 1 }).lean();
    return docs.map((d) => d.importId);
  },
};

export interface AssessmentService {
  runAssessment(input: RunAssessmentInput): Promise<AssessmentSnapshotPayload>;
  getAssessmentById(assessmentId: string): Promise<AssessmentSnapshotPayload | null>;
  listAssessments(query: ListAssessmentsQueryInput): Promise<AssessmentSnapshotPayload[]>;
  compareAssessmentsById(
    baselineId: string,
    candidateId: string,
  ): Promise<AssessmentComparisonResult>;
}

/**
 * Orchestrates dependency graph analysis, traffic analytics, coverage evaluation,
 * deterministic rule evaluation, and immutable snapshot persistence.
 */
export function createAssessmentService(deps: AssessmentServiceDeps = {}): AssessmentService {
  const graphLoader = deps.graphDataLoader ?? mongooseGraphDataLoader;
  const trafficService = createTrafficService(deps.trafficDataStore);
  const coverageService = createCoverageService(deps.coverageDataStore);
  const snapshotStore = deps.snapshotStore ?? mongooseAssessmentSnapshotStore;

  return {
    async runAssessment(input) {
      const asOfDate = deps.getNow?.() ?? new Date();

      const [services, dependencies, trafficAnalytics, coverageAnalysis, trafficImportIds] =
        await Promise.all([
          graphLoader.loadServices(),
          graphLoader.loadDependencies(),
          trafficService.getServiceTrafficAnalytics(input.serviceId, {
            environment: input.environment,
            project: input.project,
            windowStart: input.windowStart,
            windowEnd: input.windowEnd,
          }),
          coverageService.getServiceCoverageStatus(
            input.serviceId,
            {
              environment: input.environment,
              project: input.project,
              windowStart: input.windowStart,
              windowEnd: input.windowEnd,
              maxStalenessHours: input.maxStalenessHours,
            },
            asOfDate,
          ),
          snapshotStore.listOverlappingImportIds(
            input.serviceId,
            input.environment,
            input.project,
            input.windowStart,
            input.windowEnd,
          ),
        ]);

      const serviceRecord: GraphServiceInput | undefined = services.find(
        (s) => s.serviceId === input.serviceId,
      );
      if (!serviceRecord) {
        throw AppError.notFound(
          `Service "${input.serviceId}" is not registered in the SunsetOps catalog`,
        );
      }

      const graph = buildDependencyGraph(services, dependencies as GraphDependencyInput[]);
      const dependencyImpact = analyzeRemovalImpact(graph, input.serviceId);

      const snapshot = evaluateServiceRetirement({
        assessedAt: asOfDate,
        project: input.project ?? null,
        environment: input.environment,
        windowStart: input.windowStart,
        windowEnd: input.windowEnd,
        requiredObservationDays: input.requiredObservationDays,
        service: {
          serviceId: serviceRecord.serviceId,
          name: serviceRecord.name ?? serviceRecord.serviceId,
          isRegistered: true,
          ...(serviceRecord.status ? { status: serviceRecord.status } : {}),
          ...(serviceRecord.owner ? { owner: serviceRecord.owner } : {}),
          ...(serviceRecord.environment ? { environment: serviceRecord.environment } : {}),
        },
        dependencyImpact,
        trafficAnalytics,
        coverageAnalysis,
        trafficImportIds,
        dependencyEdgeCount: graph.edges.length,
      });

      return snapshotStore.saveSnapshot(snapshot);
    },

    async getAssessmentById(assessmentId) {
      return snapshotStore.findSnapshotById(assessmentId);
    },

    async listAssessments(query) {
      return snapshotStore.listSnapshots(query);
    },

    async compareAssessmentsById(baselineId, candidateId) {
      const [baseline, candidate] = await Promise.all([
        snapshotStore.findSnapshotById(baselineId),
        snapshotStore.findSnapshotById(candidateId),
      ]);

      if (!baseline) {
        throw AppError.notFound(`Baseline assessment "${baselineId}" was not found`);
      }
      if (!candidate) {
        throw AppError.notFound(`Candidate assessment "${candidateId}" was not found`);
      }

      return compareAssessments(baseline, candidate);
    },
  };
}

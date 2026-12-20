import crypto from 'node:crypto';
import type { RemovalImpactAnalysis } from './dependencyGraph';
import type { MonitoringCoverageAnalysis } from './monitoringCoverage';
import type { ServiceTrafficAnalyticsResponse } from '../services/traffic.service';

export const ASSESSMENT_STATUSES = [
  'BLOCKED',
  'INSUFFICIENT_EVIDENCE',
  'ELIGIBLE_FOR_REVIEW',
] as const;
export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number];

export const ASSESSMENT_RULE_VERSION = '1.0.0';
export const DEFAULT_REQUIRED_OBSERVATION_DAYS = 14;
const MS_PER_HOUR = 60 * 60 * 1000;

export interface AssessmentServiceInfo {
  serviceId: string;
  name: string;
  isRegistered: boolean;
  status?: string;
  owner?: string;
  environment?: string;
}

export interface BlockingCondition {
  code:
    | 'REMAINING_DIRECT_CONSUMERS'
    | 'OBSERVED_RUNTIME_TRAFFIC'
    | 'ACTIVE_UNREGISTERED_CONSUMERS'
    | 'ACTIVE_UNDECLARED_CONSUMERS';
  title: string;
  description: string;
  affectedIds: string[];
  evidence: Record<string, unknown>;
}

export interface CoverageLimitationDetail {
  code:
    | 'OBSERVATION_WINDOW_TOO_SHORT'
    | 'MISSING_MONITORING_COVERAGE'
    | 'INCOMPLETE_MONITORING_COVERAGE'
    | 'INCOMPLETE_OR_FAILED_IMPORTS'
    | 'OUTDATED_MONITORING_COVERAGE';
  message: string;
}

export interface DependencyPathRecord {
  consumerId: string;
  classification: 'direct' | 'indirect';
  distance: number;
  path: string[];
  explanation: string;
}

export interface AssessmentSnapshotPayload {
  assessmentId: string;
  status: AssessmentStatus;
  assessedAt: Date;
  project: string | null;
  environment: string;
  observationWindow: {
    start: Date;
    end: Date;
    durationHours: number;
    requiredObservationDays: number;
    requiredObservationHours: number;
    meetsMinimumDuration: boolean;
  };
  service: AssessmentServiceInfo;
  directDependents: Array<{
    serviceId: string;
    name: string;
    isRegistered: boolean;
    shortestPath: string[];
    explanation: string;
  }>;
  indirectDependents: Array<{
    serviceId: string;
    name: string;
    isRegistered: boolean;
    distance: number;
    shortestPath: string[];
    explanation: string;
  }>;
  dependencyPaths: DependencyPathRecord[];
  observedRequestCount: number;
  observedErrorCount: number;
  mostRecentRequestAt: Date | null;
  unknownAndUndeclaredConsumers: {
    unregisteredConsumers: Array<{
      consumerId: string;
      requestCount: number;
      lastSeenAt: Date | null;
      endpoints: string[];
      explanation: string;
    }>;
    undeclaredConsumers: Array<{
      consumerId: string;
      consumerName: string | null;
      requestCount: number;
      lastSeenAt: Date | null;
      endpoints: string[];
      explanation: string;
    }>;
  };
  coverageStatus: {
    overallStatus: MonitoringCoverageAnalysis['overallStatus'];
    coveragePercent: number;
    isWindowComplete: boolean;
    isOutdated: boolean;
    hasGaps: boolean;
    hasIncompleteImports: boolean;
    evidenceReliableForZeroTraffic: boolean;
    gaps: MonitoringCoverageAnalysis['gaps'];
    sourcesObserved: string[];
    latestReportedAt: Date | null;
    stalenessHours: number | null;
    evidenceSourceDisclaimer: string;
  };
  coverageLimitations: CoverageLimitationDetail[];
  blockingConditions: BlockingCondition[];
  suggestedNextActions: string[];
  evidenceReferences: {
    dependencyCountTotal: number;
    cycleCount: number;
    trafficImportIds: string[];
    coverageSources: string[];
    evaluationRuleVersion: string;
  };
  establishedVsUncertain: {
    established: string[];
    uncertain: string[];
  };
  summary: string;
  advisoryOnly: true;
  requiresHumanReview: true;
  automaticShutdownAllowed: false;
}

export interface EvaluateRetirementInput {
  assessmentId?: string;
  assessedAt?: Date;
  project?: string | null;
  environment: string;
  windowStart: Date;
  windowEnd: Date;
  requiredObservationDays?: number;
  service: AssessmentServiceInfo;
  dependencyImpact: RemovalImpactAnalysis;
  trafficAnalytics: ServiceTrafficAnalyticsResponse;
  coverageAnalysis: MonitoringCoverageAnalysis;
  trafficImportIds?: string[];
  dependencyEdgeCount?: number;
}

export interface AssessmentComparisonResult {
  baselineAssessmentId: string;
  candidateAssessmentId: string;
  baselineAssessedAt: Date;
  candidateAssessedAt: Date;
  serviceId: string;
  serviceIdChanged: boolean;
  environmentChanged: boolean;
  statusChanged: boolean;
  previousStatus: AssessmentStatus;
  currentStatus: AssessmentStatus;
  previousObservedRequests: number;
  currentObservedRequests: number;
  observedRequestDelta: number;
  directDependentsAdded: string[];
  directDependentsResolved: string[];
  removedDependencies: string[];
  addedDependencies: string[];
  indirectDependentsAdded: string[];
  indirectDependentsResolved: string[];
  unknownAndUndeclaredConsumersAdded: string[];
  unknownAndUndeclaredConsumersResolved: string[];
  unknownAndUndeclaredConsumersRemaining: string[];
  blockingConditionsAdded: string[];
  blockingConditionsResolved: string[];
  coverageDelta: {
    previousStatus: MonitoringCoverageAnalysis['overallStatus'];
    currentStatus: MonitoringCoverageAnalysis['overallStatus'];
    previousPercent: number;
    currentPercent: number;
    percentDelta: number;
    previousGapCount: number;
    currentGapCount: number;
    previousReliableForZeroTraffic: boolean;
    currentReliableForZeroTraffic: boolean;
  };
  summary: string;
}

/**
 * Pure deterministic SunsetOps retirement assessment engine.
 *
 * Rules:
 *   1. BLOCKED if any remaining declared direct consumer, any observed runtime
 *      request during the window, or any active unregistered/undeclared consumer exists.
 *   2. INSUFFICIENT_EVIDENCE if no blocker exists, but coverage is incomplete, missing,
 *      outdated, undermined by failed/partial imports, or shorter than the required
 *      observation period.
 *   3. ELIGIBLE_FOR_REVIEW only when zero blockers exist and complete, non-outdated
 *      monitoring coverage satisfies the full required observation window.
 *   4. Known blockers take precedence over missing evidence, while coverage limitations
 *      are always reported transparently.
 *   5. No arbitrary percentage-based safety scores; advisory-only with human review required.
 */
export function evaluateServiceRetirement(
  input: EvaluateRetirementInput,
): AssessmentSnapshotPayload {
  const assessmentId = input.assessmentId ?? crypto.randomUUID();
  const assessedAt = input.assessedAt ?? new Date();
  const requiredObservationDays =
    input.requiredObservationDays ?? DEFAULT_REQUIRED_OBSERVATION_DAYS;
  const requiredObservationHours = requiredObservationDays * 24;
  const durationHours = Number(
    (Math.max(0, input.windowEnd.getTime() - input.windowStart.getTime()) / MS_PER_HOUR).toFixed(2),
  );
  const meetsMinimumDuration = durationHours >= requiredObservationHours;

  const { dependencyImpact, trafficAnalytics, coverageAnalysis } = input;

  const blockingConditions: BlockingCondition[] = [];

  if (dependencyImpact.directDependents.length > 0) {
    const directIds = dependencyImpact.directDependents.map((d) => d.serviceId);
    blockingConditions.push({
      code: 'REMAINING_DIRECT_CONSUMERS',
      title: 'Remaining Declared Direct Consumers',
      description: `${directIds.length} service(s) declare a direct dependency on "${input.service.serviceId}": ${directIds.join(', ')}.`,
      affectedIds: directIds,
      evidence: {
        directDependentCount: directIds.length,
        indirectDependentCount: dependencyImpact.indirectDependents.length,
      },
    });
  }

  if (trafficAnalytics.totals.totalRequests > 0) {
    blockingConditions.push({
      code: 'OBSERVED_RUNTIME_TRAFFIC',
      title: 'Observed Runtime Requests in Assessment Window',
      description: `${trafficAnalytics.totals.totalRequests} runtime request(s) targeted "${input.service.serviceId}" in "${input.environment}" during the assessed window.`,
      affectedIds: trafficAnalytics.consumers.map((c) => c.consumerId),
      evidence: {
        totalRequests: trafficAnalytics.totals.totalRequests,
        totalErrors: trafficAnalytics.totals.totalErrors,
        mostRecentRequestAt: trafficAnalytics.totals.mostRecentRequestAt,
      },
    });
  }

  if (trafficAnalytics.unregisteredConsumers.length > 0) {
    const ids = trafficAnalytics.unregisteredConsumers.map((c) => c.consumerId);
    blockingConditions.push({
      code: 'ACTIVE_UNREGISTERED_CONSUMERS',
      title: 'Active Unknown / Unregistered Runtime Consumers',
      description: `${ids.length} unregistered consumer(s) sent traffic to "${input.service.serviceId}": ${ids.join(', ')}.`,
      affectedIds: ids,
      evidence: {
        consumerCount: ids.length,
        requestCount: trafficAnalytics.unregisteredConsumers.reduce(
          (sum, c) => sum + c.requestCount,
          0,
        ),
      },
    });
  }

  if (trafficAnalytics.undeclaredConsumers.length > 0) {
    const ids = trafficAnalytics.undeclaredConsumers.map((c) => c.consumerId);
    blockingConditions.push({
      code: 'ACTIVE_UNDECLARED_CONSUMERS',
      title: 'Active Registered-but-Undeclared Runtime Consumers',
      description: `${ids.length} registered service(s) called "${input.service.serviceId}" without a declared dependency: ${ids.join(', ')}.`,
      affectedIds: ids,
      evidence: {
        consumerCount: ids.length,
        requestCount: trafficAnalytics.undeclaredConsumers.reduce(
          (sum, c) => sum + c.requestCount,
          0,
        ),
      },
    });
  }

  // Always collect coverage limitations regardless of blockers so blind spots remain visible.
  const coverageLimitations: CoverageLimitationDetail[] = [];

  if (!meetsMinimumDuration) {
    coverageLimitations.push({
      code: 'OBSERVATION_WINDOW_TOO_SHORT',
      message: `Assessed window duration (${durationHours}h) is shorter than the required ${requiredObservationDays}-day (${requiredObservationHours}h) observation period.`,
    });
  }

  if (coverageAnalysis.overallStatus === 'missing') {
    coverageLimitations.push({
      code: 'MISSING_MONITORING_COVERAGE',
      message: `No valid monitoring coverage was found for "${input.service.serviceId}" in "${input.environment}" over the assessed window.`,
    });
  } else if (coverageAnalysis.overallStatus === 'partial' || coverageAnalysis.hasGaps) {
    coverageLimitations.push({
      code: 'INCOMPLETE_MONITORING_COVERAGE',
      message: `Monitoring coverage is incomplete (${coverageAnalysis.coveragePercent}% covered with ${coverageAnalysis.gaps.length} uncovered gap(s)).`,
    });
  }

  if (coverageAnalysis.hasIncompleteImports) {
    coverageLimitations.push({
      code: 'INCOMPLETE_OR_FAILED_IMPORTS',
      message: `${coverageAnalysis.incompleteImports.length} overlapping traffic import(s) failed, were partial, or declared incomplete coverage.`,
    });
  }

  if (coverageAnalysis.isOutdated && coverageAnalysis.stalenessHours !== null) {
    coverageLimitations.push({
      code: 'OUTDATED_MONITORING_COVERAGE',
      message: `Latest coverage declaration is ${coverageAnalysis.stalenessHours}h old and considered outdated.`,
    });
  }

  let status: AssessmentStatus;
  if (blockingConditions.length > 0) {
    status = 'BLOCKED';
  } else if (coverageLimitations.length > 0) {
    status = 'INSUFFICIENT_EVIDENCE';
  } else {
    status = 'ELIGIBLE_FOR_REVIEW';
  }

  const suggestedNextActions = buildActionableRecommendations(
    input.service.serviceId,
    input.environment,
    status,
    blockingConditions,
    coverageLimitations,
    dependencyImpact,
    trafficAnalytics,
    coverageAnalysis,
    requiredObservationDays,
  );

  const directDependents = dependencyImpact.directDependents.map((d) => ({
    serviceId: d.serviceId,
    name: d.name,
    isRegistered: d.isRegistered,
    shortestPath: d.shortestPath,
    explanation: d.explanation,
  }));

  const indirectDependents = dependencyImpact.indirectDependents.map((d) => ({
    serviceId: d.serviceId,
    name: d.name,
    isRegistered: d.isRegistered,
    distance: d.distance,
    shortestPath: d.shortestPath,
    explanation: d.explanation,
  }));

  const dependencyPaths: DependencyPathRecord[] = dependencyImpact.allAffectedDependents.map(
    (d) => ({
      consumerId: d.serviceId,
      classification: d.classification,
      distance: d.distance,
      path: d.shortestPath,
      explanation: d.explanation,
    }),
  );

  const established: string[] = [
    `Evaluated declared dependency graph (${directDependents.length} direct and ${indirectDependents.length} indirect dependent service(s) identified).`,
    `Aggregated runtime traffic for environment "${input.environment}" across ${input.windowStart.toISOString()} to ${input.windowEnd.toISOString()} (${trafficAnalytics.totals.totalRequests} observed request(s)).`,
    `Cross-referenced runtime callers against service catalog and declared dependencies (${trafficAnalytics.unregisteredConsumers.length} unregistered and ${trafficAnalytics.undeclaredConsumers.length} undeclared consumer(s)).`,
    `Evaluated monitoring coverage across ${coverageAnalysis.sourcesObserved.length} source(s) (${coverageAnalysis.coveragePercent}% of window covered; overall coverage state: ${coverageAnalysis.overallStatus}).`,
  ];

  const uncertain: string[] = [
    'Monitoring coverage declarations depend on upstream source instrumentation, sampling policies, and export completeness.',
    'Low-frequency scheduled jobs, seasonal batch tasks, or failover triggers executing outside the assessed observation window may not appear in observed HTTP traffic.',
    'Non-HTTP couplings (shared databases, message queues, DNS aliases, or manual operational scripts) are not captured unless explicitly registered in dependencies.',
    'SunsetOps provides advisory evidence only; engineering owner sign-off and controlled deprecation checks are required before any manual infrastructure retirement.',
  ];

  const summary = buildAssessmentSummary(
    input.service.serviceId,
    status,
    blockingConditions,
    coverageLimitations,
  );

  return {
    assessmentId,
    status,
    assessedAt,
    project: input.project ?? null,
    environment: input.environment,
    observationWindow: {
      start: input.windowStart,
      end: input.windowEnd,
      durationHours,
      requiredObservationDays,
      requiredObservationHours,
      meetsMinimumDuration,
    },
    service: input.service,
    directDependents,
    indirectDependents,
    dependencyPaths,
    observedRequestCount: trafficAnalytics.totals.totalRequests,
    observedErrorCount: trafficAnalytics.totals.totalErrors,
    mostRecentRequestAt: trafficAnalytics.totals.mostRecentRequestAt,
    unknownAndUndeclaredConsumers: {
      unregisteredConsumers: trafficAnalytics.unregisteredConsumers.map((c) => ({
        consumerId: c.consumerId,
        requestCount: c.requestCount,
        lastSeenAt: c.lastSeenAt,
        endpoints: c.endpoints,
        explanation: c.explanation,
      })),
      undeclaredConsumers: trafficAnalytics.undeclaredConsumers.map((c) => ({
        consumerId: c.consumerId,
        consumerName: c.consumerName,
        requestCount: c.requestCount,
        lastSeenAt: c.lastSeenAt,
        endpoints: c.endpoints,
        explanation: c.explanation,
      })),
    },
    coverageStatus: {
      overallStatus: coverageAnalysis.overallStatus,
      coveragePercent: coverageAnalysis.coveragePercent,
      isWindowComplete: coverageAnalysis.isWindowComplete,
      isOutdated: coverageAnalysis.isOutdated,
      hasGaps: coverageAnalysis.hasGaps,
      hasIncompleteImports: coverageAnalysis.hasIncompleteImports,
      evidenceReliableForZeroTraffic: coverageAnalysis.evidenceReliableForZeroTraffic,
      gaps: coverageAnalysis.gaps,
      sourcesObserved: coverageAnalysis.sourcesObserved,
      latestReportedAt: coverageAnalysis.latestReportedAt,
      stalenessHours: coverageAnalysis.stalenessHours,
      evidenceSourceDisclaimer: coverageAnalysis.evidenceSourceDisclaimer,
    },
    coverageLimitations,
    blockingConditions,
    suggestedNextActions,
    evidenceReferences: {
      dependencyCountTotal:
        input.dependencyEdgeCount ?? dependencyImpact.allAffectedDependents.length,
      cycleCount: dependencyImpact.cycles.length,
      trafficImportIds: Array.from(new Set(input.trafficImportIds ?? [])).sort(),
      coverageSources: coverageAnalysis.sourcesObserved,
      evaluationRuleVersion: ASSESSMENT_RULE_VERSION,
    },
    establishedVsUncertain: {
      established,
      uncertain,
    },
    summary,
    advisoryOnly: true,
    requiresHumanReview: true,
    automaticShutdownAllowed: false,
  };
}

function buildAssessmentSummary(
  serviceId: string,
  status: AssessmentStatus,
  blockingConditions: readonly BlockingCondition[],
  coverageLimitations: readonly CoverageLimitationDetail[],
): string {
  if (status === 'BLOCKED') {
    const blockerTitles = blockingConditions.map((b) => b.title).join('; ');
    const caveat =
      coverageLimitations.length > 0
        ? ` (${coverageLimitations.length} coverage limitation(s) also detected.)`
        : '';
    return `Retirement of "${serviceId}" is BLOCKED by ${blockingConditions.length} condition(s): ${blockerTitles}.${caveat}`;
  }

  if (status === 'INSUFFICIENT_EVIDENCE') {
    return `Retirement of "${serviceId}" has INSUFFICIENT_EVIDENCE: no blockers were observed, but ${coverageLimitations.length} monitoring coverage or observation-window requirement(s) were not met.`;
  }

  return `Service "${serviceId}" is ELIGIBLE_FOR_REVIEW: zero declared consumers, zero observed requests, and complete monitoring coverage over the required observation window. Human review is still required before decommissioning.`;
}

function buildActionableRecommendations(
  serviceId: string,
  environment: string,
  status: AssessmentStatus,
  blockingConditions: readonly BlockingCondition[],
  coverageLimitations: readonly CoverageLimitationDetail[],
  dependencyImpact: RemovalImpactAnalysis,
  trafficAnalytics: ServiceTrafficAnalyticsResponse,
  coverageAnalysis: MonitoringCoverageAnalysis,
  requiredObservationDays: number,
): string[] {
  const actions: string[] = [];

  for (const blocker of blockingConditions) {
    if (blocker.code === 'REMAINING_DIRECT_CONSUMERS') {
      const indirectNote =
        dependencyImpact.indirectDependents.length > 0
          ? ` (which also impact ${dependencyImpact.indirectDependents.length} indirect consumer(s))`
          : '';
      actions.push(
        `Migrate or decommission declared direct dependents [${blocker.affectedIds.join(', ')}]${indirectNote} and remove their dependency edges on "${serviceId}".`,
      );
    } else if (blocker.code === 'OBSERVED_RUNTIME_TRAFFIC') {
      const consumerList = trafficAnalytics.consumers.map((c) => c.consumerId).join(', ');
      actions.push(
        `Drain or redirect the ${trafficAnalytics.totals.totalRequests} active request(s) hitting "${serviceId}" in "${environment}" (observed callers: ${consumerList}).`,
      );
    } else if (blocker.code === 'ACTIVE_UNREGISTERED_CONSUMERS') {
      actions.push(
        `Investigate and register unknown callers [${blocker.affectedIds.join(', ')}] (e.g., via gateway keys, IP/user-agent logs, or consumer owners) before migrating them off "${serviceId}".`,
      );
    } else if (blocker.code === 'ACTIVE_UNDECLARED_CONSUMERS') {
      actions.push(
        `Add missing dependency records for registered undeclared callers [${blocker.affectedIds.join(', ')}] and coordinate their migration off "${serviceId}".`,
      );
    }
  }

  for (const limitation of coverageLimitations) {
    if (limitation.code === 'OBSERVATION_WINDOW_TOO_SHORT') {
      actions.push(
        `Extend monitoring assessment window to at least ${requiredObservationDays} days (${requiredObservationDays * 24}h) before reconsidering "${serviceId}".`,
      );
    } else if (limitation.code === 'MISSING_MONITORING_COVERAGE') {
      actions.push(
        `Ingest telemetry exports with complete coverage declarations for "${serviceId}" in "${environment}" across the full assessment window.`,
      );
    } else if (limitation.code === 'INCOMPLETE_MONITORING_COVERAGE') {
      const gapSummary = coverageAnalysis.gaps
        .slice(0, 3)
        .map((g) => `${g.start.toISOString()}..${g.end.toISOString()} (${g.durationHours}h)`)
        .join(', ');
      actions.push(
        `Backfill missing monitoring coverage gaps (${gapSummary || 'see gaps list'}) so 100% of the window has complete coverage.`,
      );
    } else if (limitation.code === 'INCOMPLETE_OR_FAILED_IMPORTS') {
      actions.push(
        `Resolve and re-import failed or partial telemetry batches (${coverageAnalysis.incompleteImports.map((i) => i.importId).join(', ')}) to establish valid coverage.`,
      );
    } else if (limitation.code === 'OUTDATED_MONITORING_COVERAGE') {
      actions.push(
        `Ingest fresh monitoring coverage data for "${serviceId}" in "${environment}" to replace stale telemetry (${coverageAnalysis.stalenessHours}h old).`,
      );
    }
  }

  if (status === 'ELIGIBLE_FOR_REVIEW') {
    actions.push(
      `Schedule human architecture and service-owner review for "${serviceId}" in "${environment}" to verify out-of-band jobs, queues, and disaster-recovery dependencies.`,
    );
    actions.push(
      `Execute a reversible deprecation step (e.g., warning headers, route deprecation notice, or controlled traffic-shadow/brownout) prior to manual decommission.`,
    );
  }

  return actions;
}

function diffStringArrays(previous: readonly string[], current: readonly string[]) {
  const prevSet = new Set(previous);
  const currSet = new Set(current);
  const added = Array.from(currSet)
    .filter((id) => !prevSet.has(id))
    .sort();
  const resolved = Array.from(prevSet)
    .filter((id) => !currSet.has(id))
    .sort();
  return { added, resolved };
}

/**
 * Pure comparison function contrasting two immutable assessment snapshots.
 */
export function compareAssessments(
  baseline: AssessmentSnapshotPayload,
  candidate: AssessmentSnapshotPayload,
): AssessmentComparisonResult {
  const serviceIdChanged = baseline.service.serviceId !== candidate.service.serviceId;
  const environmentChanged = baseline.environment !== candidate.environment;
  const statusChanged = baseline.status !== candidate.status;
  const observedRequestDelta = candidate.observedRequestCount - baseline.observedRequestCount;

  const directDiff = diffStringArrays(
    baseline.directDependents.map((d) => d.serviceId),
    candidate.directDependents.map((d) => d.serviceId),
  );
  const indirectDiff = diffStringArrays(
    baseline.indirectDependents.map((d) => d.serviceId),
    candidate.indirectDependents.map((d) => d.serviceId),
  );

  const baselineUnknown = [
    ...baseline.unknownAndUndeclaredConsumers.unregisteredConsumers.map((c) => c.consumerId),
    ...baseline.unknownAndUndeclaredConsumers.undeclaredConsumers.map((c) => c.consumerId),
  ];
  const candidateUnknown = [
    ...candidate.unknownAndUndeclaredConsumers.unregisteredConsumers.map((c) => c.consumerId),
    ...candidate.unknownAndUndeclaredConsumers.undeclaredConsumers.map((c) => c.consumerId),
  ];
  const unknownDiff = diffStringArrays(baselineUnknown, candidateUnknown);
  const candidateUnknownRemaining = Array.from(new Set(candidateUnknown)).sort();

  const blockerDiff = diffStringArrays(
    baseline.blockingConditions.map((b) => b.code),
    candidate.blockingConditions.map((b) => b.code),
  );

  const percentDelta = Number(
    (candidate.coverageStatus.coveragePercent - baseline.coverageStatus.coveragePercent).toFixed(2),
  );

  const parts: string[] = [];
  if (statusChanged) {
    parts.push(`Status changed from ${baseline.status} to ${candidate.status}.`);
  } else {
    parts.push(`Status remained ${candidate.status}.`);
  }
  if (observedRequestDelta !== 0) {
    parts.push(
      `Observed requests changed by ${observedRequestDelta > 0 ? `+${observedRequestDelta}` : observedRequestDelta} (${baseline.observedRequestCount} -> ${candidate.observedRequestCount}).`,
    );
  }
  if (directDiff.resolved.length > 0 || directDiff.added.length > 0) {
    parts.push(
      `Removed dependencies: [${directDiff.resolved.join(', ') || 'none'}]; added: [${directDiff.added.join(', ') || 'none'}].`,
    );
  }
  if (unknownDiff.resolved.length > 0 || candidateUnknownRemaining.length > 0) {
    parts.push(
      `Unknown/undeclared consumers resolved: [${unknownDiff.resolved.join(', ') || 'none'}]; remaining: [${candidateUnknownRemaining.join(', ') || 'none'}].`,
    );
  }
  if (
    percentDelta !== 0 ||
    baseline.coverageStatus.overallStatus !== candidate.coverageStatus.overallStatus
  ) {
    parts.push(
      `Coverage changed from ${baseline.coverageStatus.overallStatus} (${baseline.coverageStatus.coveragePercent}%) to ${candidate.coverageStatus.overallStatus} (${candidate.coverageStatus.coveragePercent}%).`,
    );
  }

  return {
    baselineAssessmentId: baseline.assessmentId,
    candidateAssessmentId: candidate.assessmentId,
    baselineAssessedAt: baseline.assessedAt,
    candidateAssessedAt: candidate.assessedAt,
    serviceId: candidate.service.serviceId,
    serviceIdChanged,
    environmentChanged,
    statusChanged,
    previousStatus: baseline.status,
    currentStatus: candidate.status,
    previousObservedRequests: baseline.observedRequestCount,
    currentObservedRequests: candidate.observedRequestCount,
    observedRequestDelta,
    directDependentsAdded: directDiff.added,
    directDependentsResolved: directDiff.resolved,
    removedDependencies: directDiff.resolved,
    addedDependencies: directDiff.added,
    indirectDependentsAdded: indirectDiff.added,
    indirectDependentsResolved: indirectDiff.resolved,
    unknownAndUndeclaredConsumersAdded: unknownDiff.added,
    unknownAndUndeclaredConsumersResolved: unknownDiff.resolved,
    unknownAndUndeclaredConsumersRemaining: candidateUnknownRemaining,
    blockingConditionsAdded: blockerDiff.added,
    blockingConditionsResolved: blockerDiff.resolved,
    coverageDelta: {
      previousStatus: baseline.coverageStatus.overallStatus,
      currentStatus: candidate.coverageStatus.overallStatus,
      previousPercent: baseline.coverageStatus.coveragePercent,
      currentPercent: candidate.coverageStatus.coveragePercent,
      percentDelta,
      previousGapCount: baseline.coverageStatus.gaps.length,
      currentGapCount: candidate.coverageStatus.gaps.length,
      previousReliableForZeroTraffic: baseline.coverageStatus.evidenceReliableForZeroTraffic,
      currentReliableForZeroTraffic: candidate.coverageStatus.evidenceReliableForZeroTraffic,
    },
    summary: parts.join(' '),
  };
}

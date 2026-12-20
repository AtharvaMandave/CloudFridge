import type { CoverageStatus, TrafficImportStatus } from '../models';

export interface CoverageIntervalInput {
  serviceId: string;
  project?: string;
  environment?: string;
  source: string;
  status: CoverageStatus;
  windowStart: Date;
  windowEnd: Date;
  lastReportedAt: Date;
  coveragePercent?: number;
  declaredBySource?: boolean;
  importId?: string;
}

export interface CoverageImportAuditInput {
  importId: string;
  project: string;
  environment: string;
  monitoringSource: string;
  observationStart: Date;
  observationEnd: Date;
  coveredServiceIds: string[];
  coverageCompleteDeclared: boolean;
  coverageEstablished: boolean;
  status: TrafficImportStatus;
}

export interface CoverageAssessmentQuery {
  serviceId: string;
  project?: string;
  environment: string;
  windowStart: Date;
  windowEnd: Date;
  asOfDate?: Date;
  maxStalenessHours?: number;
}

export interface TimeInterval {
  start: Date;
  end: Date;
  durationMs: number;
}

export interface CoverageGap {
  start: Date;
  end: Date;
  durationMs: number;
  durationHours: number;
}

export type OverallCoverageState = 'complete' | 'partial' | 'missing' | 'outdated';

export interface MonitoringCoverageAnalysis {
  serviceId: string;
  project: string | null;
  environment: string;
  windowStart: Date;
  windowEnd: Date;
  overallStatus: OverallCoverageState;
  isWindowComplete: boolean;
  isOutdated: boolean;
  hasGaps: boolean;
  hasIncompleteImports: boolean;
  /** True only when 100% of the assessed window has non-stale complete coverage and no failed/partial imports undermined it. */
  evidenceReliableForZeroTraffic: boolean;
  coveragePercent: number;
  totalWindowMs: number;
  coveredMs: number;
  mergedCompleteIntervals: TimeInterval[];
  gaps: CoverageGap[];
  sourcesObserved: string[];
  latestReportedAt: Date | null;
  stalenessHours: number | null;
  incompleteImports: Array<{
    importId: string;
    monitoringSource: string;
    status: TrafficImportStatus;
    coverageCompleteDeclared: boolean;
    coverageEstablished: boolean;
    observationStart: Date;
    observationEnd: Date;
  }>;
  diagnostics: {
    matchingCompleteRecordCount: number;
    matchingIncompleteRecordCount: number;
    excludedOtherEnvironmentCount: number;
    excludedOtherProjectCount: number;
    excludedOutsideWindowCount: number;
  };
  reasons: string[];
  evidenceSourceDisclaimer: string;
}

const MS_PER_HOUR = 60 * 60 * 1000;

export const COVERAGE_SOURCE_DISCLAIMER =
  'Monitoring coverage declarations are supplied by upstream telemetry sources; their accuracy depends on source instrumentation, sampling settings, and export completeness.';

/**
 * Merges overlapping or contiguous `[startMs, endMs]` intervals in `O(k log k)` time.
 */
export function mergeTimeIntervals(
  intervals: ReadonlyArray<{ startMs: number; endMs: number }>,
): Array<{ startMs: number; endMs: number }> {
  if (intervals.length === 0) {
    return [];
  }

  const sorted = [...intervals]
    .filter((interval) => interval.endMs > interval.startMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  if (sorted.length === 0) {
    return [];
  }

  const merged: Array<{ startMs: number; endMs: number }> = [{ ...sorted[0]! }];

  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i]!;
    const last = merged[merged.length - 1]!;

    if (current.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, current.endMs);
    } else {
      merged.push({ ...current });
    }
  }

  return merged;
}

/**
 * Evaluates monitoring coverage for a target service, environment, and observation window.
 *
 * Rules enforced:
 *   - Only coverage matching the target service, environment, (and project when specified),
 *     and overlapping `[windowStart, windowEnd]` is considered.
 *   - Only records with `status === 'complete'` contribute to complete coverage.
 *   - Overlapping complete intervals are merged before detecting uncovered gaps.
 *   - Failed/partial imports overlapping the window are surfaced explicitly and never establish complete coverage.
 *   - Outdated data (`stalenessHours > maxStalenessHours`) flags the coverage as outdated.
 */
export function analyzeMonitoringCoverage(
  query: CoverageAssessmentQuery,
  coverageRecords: readonly CoverageIntervalInput[],
  importAudits: readonly CoverageImportAuditInput[] = [],
): MonitoringCoverageAnalysis {
  const windowStartMs = query.windowStart.getTime();
  const windowEndMs = query.windowEnd.getTime();
  const totalWindowMs = Math.max(0, windowEndMs - windowStartMs);
  const asOfMs = (query.asOfDate ?? new Date()).getTime();
  const maxStalenessHours = query.maxStalenessHours ?? 24;

  let excludedOtherEnvironmentCount = 0;
  let excludedOtherProjectCount = 0;
  let excludedOutsideWindowCount = 0;
  let matchingCompleteRecordCount = 0;
  let matchingIncompleteRecordCount = 0;

  const completeSpans: Array<{ startMs: number; endMs: number }> = [];
  const sourcesSet = new Set<string>();
  let latestReportedMs: number | null = null;

  for (const record of coverageRecords) {
    if (record.serviceId !== query.serviceId) {
      continue;
    }

    const recordEnv = record.environment ?? 'production';
    if (recordEnv !== query.environment) {
      excludedOtherEnvironmentCount += 1;
      continue;
    }

    if (query.project && record.project && record.project !== query.project) {
      excludedOtherProjectCount += 1;
      continue;
    }

    const recStartMs = record.windowStart.getTime();
    const recEndMs = record.windowEnd.getTime();
    if (recEndMs <= windowStartMs || recStartMs >= windowEndMs) {
      excludedOutsideWindowCount += 1;
      continue;
    }

    sourcesSet.add(record.source);
    const reportedMs = record.lastReportedAt.getTime();
    if (latestReportedMs === null || reportedMs > latestReportedMs) {
      latestReportedMs = reportedMs;
    }

    if (record.status === 'complete') {
      matchingCompleteRecordCount += 1;
      completeSpans.push({
        startMs: Math.max(windowStartMs, recStartMs),
        endMs: Math.min(windowEndMs, recEndMs),
      });
    } else {
      matchingIncompleteRecordCount += 1;
    }
  }

  const incompleteImports = importAudits
    .filter((audit) => {
      if (!audit.coveredServiceIds.includes(query.serviceId)) {
        return false;
      }
      if (audit.environment !== query.environment) {
        return false;
      }
      if (query.project && audit.project !== query.project) {
        return false;
      }
      const overlaps =
        audit.observationEnd.getTime() > windowStartMs &&
        audit.observationStart.getTime() < windowEndMs;
      if (!overlaps) {
        return false;
      }
      return audit.status !== 'succeeded' || !audit.coverageEstablished;
    })
    .map((audit) => ({
      importId: audit.importId,
      monitoringSource: audit.monitoringSource,
      status: audit.status,
      coverageCompleteDeclared: audit.coverageCompleteDeclared,
      coverageEstablished: audit.coverageEstablished,
      observationStart: audit.observationStart,
      observationEnd: audit.observationEnd,
    }));

  const mergedSpans = mergeTimeIntervals(completeSpans);
  const mergedCompleteIntervals: TimeInterval[] = mergedSpans.map((span) => ({
    start: new Date(span.startMs),
    end: new Date(span.endMs),
    durationMs: span.endMs - span.startMs,
  }));

  const gaps: CoverageGap[] = [];
  let cursorMs = windowStartMs;
  let coveredMs = 0;

  for (const span of mergedSpans) {
    if (span.startMs > cursorMs) {
      const gapMs = span.startMs - cursorMs;
      gaps.push({
        start: new Date(cursorMs),
        end: new Date(span.startMs),
        durationMs: gapMs,
        durationHours: Number((gapMs / MS_PER_HOUR).toFixed(2)),
      });
    }
    coveredMs += span.endMs - span.startMs;
    cursorMs = Math.max(cursorMs, span.endMs);
  }

  if (cursorMs < windowEndMs) {
    const trailingMs = windowEndMs - cursorMs;
    gaps.push({
      start: new Date(cursorMs),
      end: new Date(windowEndMs),
      durationMs: trailingMs,
      durationHours: Number((trailingMs / MS_PER_HOUR).toFixed(2)),
    });
  }

  const coveragePercent =
    totalWindowMs > 0 ? Number(((coveredMs / totalWindowMs) * 100).toFixed(2)) : 0;
  const isWindowComplete = totalWindowMs > 0 && gaps.length === 0 && mergedSpans.length > 0;
  const hasGaps = gaps.length > 0;
  const hasIncompleteImports = incompleteImports.length > 0;

  // Outdated check: evaluate freshness of latest reported coverage relative to asOfDate
  // and how far behind asOfDate the assessed windowEnd itself is if coverage exists.
  const latestReportedAt = latestReportedMs !== null ? new Date(latestReportedMs) : null;
  const referenceFreshnessMs =
    latestReportedMs !== null ? Math.max(0, asOfMs - latestReportedMs) : null;
  const stalenessHours =
    referenceFreshnessMs !== null ? Number((referenceFreshnessMs / MS_PER_HOUR).toFixed(2)) : null;
  const isOutdated = stalenessHours !== null && stalenessHours > maxStalenessHours;

  let overallStatus: OverallCoverageState;
  if (mergedCompleteIntervals.length === 0) {
    overallStatus =
      matchingIncompleteRecordCount > 0 || hasIncompleteImports ? 'partial' : 'missing';
  } else if (hasGaps) {
    overallStatus = 'partial';
  } else if (isOutdated) {
    overallStatus = 'outdated';
  } else {
    overallStatus = 'complete';
  }

  const evidenceReliableForZeroTraffic = isWindowComplete && !isOutdated;

  const reasons: string[] = [];
  if (overallStatus === 'missing') {
    reasons.push(
      `No monitoring coverage records were found for service "${query.serviceId}" in environment "${query.environment}" within the requested window.`,
    );
  }
  if (hasGaps && mergedCompleteIntervals.length > 0) {
    reasons.push(
      `Monitoring coverage covers ${coveragePercent}% of the requested window with ${gaps.length} uncovered gap(s).`,
    );
  }
  if (matchingIncompleteRecordCount > 0) {
    reasons.push(
      `${matchingIncompleteRecordCount} coverage declaration(s) reported partial or missing monitoring coverage.`,
    );
  }
  if (hasIncompleteImports) {
    reasons.push(
      `${incompleteImports.length} traffic import(s) overlapping this window were failed, partial, or declared incomplete coverage.`,
    );
  }
  if (isOutdated && stalenessHours !== null) {
    reasons.push(
      `Latest coverage report is ${stalenessHours}h old, exceeding the ${maxStalenessHours}h freshness threshold.`,
    );
  }
  if (excludedOtherEnvironmentCount > 0) {
    reasons.push(
      `Excluded ${excludedOtherEnvironmentCount} coverage record(s) belonging to other environments.`,
    );
  }
  if (excludedOutsideWindowCount > 0) {
    reasons.push(
      `Excluded ${excludedOutsideWindowCount} coverage record(s) outside the assessed observation window.`,
    );
  }
  if (overallStatus === 'complete' && !hasIncompleteImports) {
    reasons.push(
      `Declared complete monitoring coverage spans 100% of the requested window across ${sourcesSet.size} source(s).`,
    );
  }

  return {
    serviceId: query.serviceId,
    project: query.project ?? null,
    environment: query.environment,
    windowStart: query.windowStart,
    windowEnd: query.windowEnd,
    overallStatus,
    isWindowComplete,
    isOutdated,
    hasGaps,
    hasIncompleteImports,
    evidenceReliableForZeroTraffic,
    coveragePercent,
    totalWindowMs,
    coveredMs,
    mergedCompleteIntervals,
    gaps,
    sourcesObserved: Array.from(sourcesSet).sort(),
    latestReportedAt,
    stalenessHours,
    incompleteImports,
    diagnostics: {
      matchingCompleteRecordCount,
      matchingIncompleteRecordCount,
      excludedOtherEnvironmentCount,
      excludedOtherProjectCount,
      excludedOutsideWindowCount,
    },
    reasons,
    evidenceSourceDisclaimer: COVERAGE_SOURCE_DISCLAIMER,
  };
}

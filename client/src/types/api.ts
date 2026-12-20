export type ServiceStatus = 'active' | 'deprecated' | 'review' | 'retired' | 'archived';
export type ServiceCriticality = 'low' | 'medium' | 'high' | 'critical';
export type DependencyType = 'runtime' | 'build' | 'data' | 'messaging';
export type AssessmentStatus = 'BLOCKED' | 'INSUFFICIENT_EVIDENCE' | 'ELIGIBLE_FOR_REVIEW';
export type OverallCoverageState = 'complete' | 'partial' | 'missing' | 'outdated';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TrafficImportStatus = 'succeeded' | 'partial' | 'failed';

export interface ProjectRecord {
  projectId: string;
  name: string;
  description?: string;
  environments: string[];
  defaultEnvironment: string;
  createdAt?: string;
}

export interface ServiceRecord {
  serviceId: string;
  name: string;
  description?: string;
  project: string;
  owner?: string;
  version: string;
  criticality: ServiceCriticality;
  environment: string;
  status: ServiceStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface DependencyRecord {
  serviceId: string;
  dependencyId: string;
  dependencyType: DependencyType;
  declaredBy?: string;
  notes?: string;
}

export interface ReactFlowNodeData {
  serviceId: string;
  label: string;
  status?: string;
  owner?: string;
  environment?: string;
  isRegistered: boolean;
  nodeKind?: 'registered_service' | 'unknown_consumer';
  impactRole: 'target' | 'direct' | 'indirect' | 'unaffected' | 'neutral';
  distance: number | null;
  shortestPath: string[] | null;
  inCycle: boolean;
  hasSelfReference: boolean;
  observedInboundRequests?: number;
}

export interface ReactFlowNodeDTO {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: ReactFlowNodeData;
}

export interface ReactFlowEdgeData {
  dependencyType: string;
  edgeKind?: 'declared' | 'observed' | 'declared_and_observed';
  observedRequestCount?: number;
  isSelfReference: boolean;
  isInCycle: boolean;
  isOnImpactPath: boolean;
}

export interface ReactFlowEdgeDTO {
  id: string;
  source: string;
  target: string;
  label: string;
  animated: boolean;
  data: ReactFlowEdgeData;
}

export interface ObservedRuntimeEdge {
  consumerId: string;
  serviceId: string;
  requestCount: number;
}

export interface GraphResponse {
  adjacencyList: Record<string, string[]>;
  reverseAdjacencyList: Record<string, string[]>;
  registeredServices: string[];
  unregisteredNodes: string[];
  cycles: string[][];
  selfReferences: string[];
  summary: {
    registeredServiceCount: number;
    totalNodeCount: number;
    edgeCount: number;
    duplicateEdgeCount: number;
    cycleCount: number;
    selfReferenceCount: number;
  };
  reactFlow: {
    nodes: ReactFlowNodeDTO[];
    edges: ReactFlowEdgeDTO[];
  };
  unknownRuntimeConsumers?: ObservedRuntimeEdge[];
  advisoryOnly: true;
  evidenceScope: string;
  disclaimer: string;
}

export interface AffectedServiceDetail {
  serviceId: string;
  name: string;
  isRegistered: boolean;
  classification: 'direct' | 'indirect';
  distance: number;
  shortestPath: string[];
  explanation: string;
}

export interface GraphImpactResponse {
  targetServiceId: string;
  targetExists: boolean;
  isRegisteredTarget: boolean;
  directDependents: AffectedServiceDetail[];
  indirectDependents: AffectedServiceDetail[];
  allAffectedDependents: AffectedServiceDetail[];
  unaffectedRegisteredServices: string[];
  cycles: string[][];
  selfReferences: string[];
  hasCircularDependency: boolean;
  hasTargetSelfReference: boolean;
  reactFlow: {
    nodes: ReactFlowNodeDTO[];
    edges: ReactFlowEdgeDTO[];
  };
  unknownRuntimeConsumers?: ObservedRuntimeEdge[];
  advisoryOnly: true;
  disclaimer: string;
  summary: {
    registeredServiceCount: number;
    totalNodeCount: number;
    directDependentCount: number;
    indirectDependentCount: number;
    totalAffectedCount: number;
    unaffectedRegisteredCount: number;
    cycleCount: number;
    selfReferenceCount: number;
  };
}

export interface ImportValidationErrorDetail {
  index: number;
  requestId?: string;
  code: string;
  message: string;
}

export interface TrafficImportRecord {
  importId: string;
  project: string;
  environment: string;
  monitoringSource: string;
  observationStart: string;
  observationEnd: string;
  coveredServiceIds: string[];
  coverageCompleteDeclared: boolean;
  coverageEstablished: boolean;
  status: TrafficImportStatus;
  totalRecords: number;
  insertedCount: number;
  duplicateCount: number;
  rejectedCount: number;
  errors: ImportValidationErrorDetail[];
  createdAt?: string;
}

export interface ClassifiedConsumerMetric {
  consumerId: string;
  requestCount: number;
  errorCount: number;
  lastSeenAt: string | null;
  methods: string[];
  endpoints: string[];
  classification: 'declared_consumer' | 'undeclared_consumer' | 'unregistered_consumer';
  isRegisteredService: boolean;
  hasDeclaredDependency: boolean;
  consumerName: string | null;
  explanation: string;
}

export interface ServiceTrafficAnalytics {
  serviceId: string;
  isRegisteredService: boolean;
  serviceName: string | null;
  project: string | null;
  environment: string;
  windowStart: string | null;
  windowEnd: string | null;
  totals: {
    totalRequests: number;
    totalErrors: number;
    mostRecentRequestAt: string | null;
    oldestRequestAt: string | null;
    uniqueEndpointCount: number;
    uniqueConsumerCount: number;
  };
  consumers: ClassifiedConsumerMetric[];
  unregisteredConsumers: ClassifiedConsumerMetric[];
  undeclaredConsumers: ClassifiedConsumerMetric[];
  declaredConsumers: ClassifiedConsumerMetric[];
  dailyTrends: Array<{
    date: string;
    requestCount: number;
    errorCount: number;
  }>;
  evidenceNote: string;
}

export interface CoverageStatusReport {
  serviceId: string;
  project: string | null;
  environment: string;
  windowStart: string;
  windowEnd: string;
  overallStatus: OverallCoverageState;
  isWindowComplete: boolean;
  isOutdated: boolean;
  hasGaps: boolean;
  hasIncompleteImports: boolean;
  evidenceReliableForZeroTraffic: boolean;
  coveragePercent: number;
  mergedCompleteIntervals: Array<{ start: string; end: string; durationMs: number }>;
  gaps: Array<{ start: string; end: string; durationMs: number; durationHours: number }>;
  sourcesObserved: string[];
  latestReportedAt: string | null;
  stalenessHours: number | null;
  reasons: string[];
  evidenceSourceDisclaimer: string;
}

export interface AssessmentSnapshot {
  assessmentId: string;
  status: AssessmentStatus;
  assessedAt: string;
  project: string | null;
  environment: string;
  observationWindow: {
    start: string;
    end: string;
    durationHours: number;
    requiredObservationDays: number;
    requiredObservationHours: number;
    meetsMinimumDuration: boolean;
  };
  service: {
    serviceId: string;
    name: string;
    isRegistered: boolean;
    status?: string;
    owner?: string;
    environment?: string;
  };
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
  dependencyPaths: Array<{
    consumerId: string;
    classification: 'direct' | 'indirect';
    distance: number;
    path: string[];
    explanation: string;
  }>;
  observedRequestCount: number;
  observedErrorCount: number;
  mostRecentRequestAt: string | null;
  unknownAndUndeclaredConsumers: {
    unregisteredConsumers: Array<{
      consumerId: string;
      requestCount: number;
      lastSeenAt: string | null;
      endpoints: string[];
      explanation: string;
    }>;
    undeclaredConsumers: Array<{
      consumerId: string;
      consumerName: string | null;
      requestCount: number;
      lastSeenAt: string | null;
      endpoints: string[];
      explanation: string;
    }>;
  };
  coverageStatus: {
    overallStatus: OverallCoverageState;
    coveragePercent: number;
    isWindowComplete: boolean;
    isOutdated: boolean;
    hasGaps: boolean;
    hasIncompleteImports: boolean;
    evidenceReliableForZeroTraffic: boolean;
    gaps: Array<{ start: string; end: string; durationMs: number; durationHours: number }>;
    sourcesObserved: string[];
    latestReportedAt: string | null;
    stalenessHours: number | null;
    evidenceSourceDisclaimer: string;
  };
  coverageLimitations: Array<{ code: string; message: string }>;
  blockingConditions: Array<{
    code: string;
    title: string;
    description: string;
    affectedIds: string[];
  }>;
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

export interface AssessmentComparison {
  baselineAssessmentId: string;
  candidateAssessmentId: string;
  baselineAssessedAt: string;
  candidateAssessedAt: string;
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
    previousStatus: OverallCoverageState;
    currentStatus: OverallCoverageState;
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

export interface DashboardOverview {
  project: string | null;
  environment: string | null;
  metrics: {
    totalServices: number;
    blockedAssessments: number;
    insufficientEvidenceAssessments: number;
    eligibleForReviewServices: number;
    openMigrationTasks: number;
  };
  recentAssessments: AssessmentSnapshot[];
  trafficTrends: Array<{
    date: string;
    requestCount: number;
    errorCount: number;
  }>;
  coverageSummary: {
    totalRecords: number;
    completeCount: number;
    partialCount: number;
    missingCount: number;
    averageCoveragePercent: number;
  };
}

export interface MigrationTaskRecord {
  taskId: string;
  serviceId: string;
  assessmentId?: string;
  project: string;
  environment: string;
  title: string;
  description?: string;
  priority: TaskPriority;
  status: TaskStatus;
  source: 'recommendation' | 'manual';
  outstandingBlockers?: string[];
  completedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface OutstandingBlockerSummary {
  serviceId: string;
  latestAssessmentId: string;
  latestStatus: AssessmentStatus;
  blockers: string[];
  coverageLimitations: string[];
}

export interface TasksListResponse {
  tasks: MigrationTaskRecord[];
  count: number;
  outstandingBlockersByService: Record<string, OutstandingBlockerSummary>;
}

export interface CreateTasksFromAssessmentResponse {
  tasks: MigrationTaskRecord[];
  count: number;
  createdCount: number;
  skippedDuplicateCount: number;
}

export interface RetirementSimulationResponse extends GraphImpactResponse {
  simulated: true;
  nonDestructive: true;
  excludedEdgesCount: number;
  simulationDisclaimer: string;
}

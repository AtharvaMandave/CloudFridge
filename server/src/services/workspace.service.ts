import type { AssessmentSnapshotPayload, AssessmentStatus } from '../analysis/assessmentEngine';
import { AppError } from '../errors/AppError';
import {
  Coverage,
  Dependency,
  EvaluationSnapshot,
  MigrationTask,
  Project,
  Service,
  TrafficLog,
} from '../models';
import type {
  CreateDependencyInput,
  CreateProjectInput,
  CreateServiceInput,
  DashboardOverviewQueryInput,
  ListDependenciesQueryInput,
  ListServicesQueryInput,
  UpdateServiceInput,
} from '../validation';
import { createAssessmentService } from './assessment.service';
import { createTaskService } from './task.service';
import { createTrafficService } from './traffic.service';

export interface DashboardOverviewResponse {
  project: string | null;
  environment: string | null;
  metrics: {
    totalServices: number;
    blockedAssessments: number;
    insufficientEvidenceAssessments: number;
    eligibleForReviewServices: number;
    openMigrationTasks: number;
  };
  recentAssessments: AssessmentSnapshotPayload[];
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

export const workspaceService = {
  async listProjects() {
    return Project.find({}).sort({ name: 1 }).lean();
  },

  async createProject(input: CreateProjectInput) {
    const existing = await Project.findOne({ projectId: input.projectId }).lean();
    if (existing) {
      throw AppError.badRequest(`Project "${input.projectId}" already exists`);
    }
    const created = await Project.create(input);
    return created.toObject();
  },

  async listServices(query: ListServicesQueryInput) {
    const filter: Record<string, unknown> = {};
    if (query.project) filter.project = query.project;
    if (query.environment) filter.environment = query.environment;
    if (query.status) {
      filter.status = query.status;
    } else if (!query.includeArchived) {
      filter.status = { $ne: 'archived' };
    }
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ serviceId: regex }, { name: regex }, { owner: regex }];
    }

    return Service.find(filter).sort({ serviceId: 1 }).lean();
  },

  async createService(input: CreateServiceInput) {
    const existing = await Service.findOne({ serviceId: input.serviceId }).lean();
    if (existing) {
      throw AppError.badRequest(`Service "${input.serviceId}" already exists`);
    }
    const created = await Service.create(input);
    return created.toObject();
  },

  async updateService(serviceId: string, input: UpdateServiceInput) {
    const updated = await Service.findOneAndUpdate(
      { serviceId },
      { $set: input },
      { new: true, runValidators: true },
    ).lean();
    if (!updated) {
      throw AppError.notFound(`Service "${serviceId}" was not found`);
    }
    return updated;
  },

  async archiveService(serviceId: string) {
    const updated = await Service.findOneAndUpdate(
      { serviceId },
      { $set: { status: 'archived' } },
      { new: true, runValidators: true },
    ).lean();
    if (!updated) {
      throw AppError.notFound(`Service "${serviceId}" was not found`);
    }
    return updated;
  },

  async listDependencies(query: ListDependenciesQueryInput) {
    const filter: Record<string, unknown> = {};
    if (query.serviceId) filter.serviceId = query.serviceId;
    if (query.dependencyId) filter.dependencyId = query.dependencyId;
    return Dependency.find(filter).sort({ serviceId: 1, dependencyId: 1 }).lean();
  },

  async createDependency(input: CreateDependencyInput) {
    const services = await Service.find(
      { serviceId: { $in: [input.serviceId, input.dependencyId] } },
      { serviceId: 1, project: 1, status: 1 },
    ).lean();

    const byId = new Map(services.map((s) => [s.serviceId, s]));
    const source = byId.get(input.serviceId);
    const target = byId.get(input.dependencyId);

    if (!source) {
      throw AppError.notFound(`Consumer service "${input.serviceId}" is not registered`);
    }
    if (!target) {
      throw AppError.notFound(`Dependency service "${input.dependencyId}" is not registered`);
    }
    if (source.status === 'archived' || target.status === 'archived') {
      throw AppError.badRequest('Cannot declare dependencies involving archived services');
    }

    const sourceProject = source.project ?? 'default';
    const targetProject = target.project ?? 'default';
    if (sourceProject !== targetProject) {
      throw AppError.badRequest(
        `Cross-project dependencies are not allowed ("${input.serviceId}" is in "${sourceProject}" while "${input.dependencyId}" is in "${targetProject}")`,
      );
    }

    const existing = await Dependency.findOne({
      serviceId: input.serviceId,
      dependencyId: input.dependencyId,
    }).lean();
    if (existing) {
      throw AppError.badRequest(
        `Dependency "${input.serviceId} -> ${input.dependencyId}" already exists`,
      );
    }
    const created = await Dependency.create(input);
    return created.toObject();
  },

  async deleteDependency(serviceId: string, dependencyId: string) {
    const deleted = await Dependency.findOneAndDelete({ serviceId, dependencyId }).lean();
    if (!deleted) {
      throw AppError.notFound(`Dependency "${serviceId} -> ${dependencyId}" was not found`);
    }
    return deleted;
  },

  async getOverviewSummary(query: DashboardOverviewQueryInput): Promise<DashboardOverviewResponse> {
    const scopeFilter: Record<string, unknown> = {};
    if (query.project) scopeFilter.project = query.project;
    if (query.environment) scopeFilter.environment = query.environment;

    const serviceFilter = { ...scopeFilter, status: { $ne: 'archived' } };
    const taskFilter = { ...scopeFilter, status: { $ne: 'completed' } };

    const [
      totalServices,
      latestSnapshotsPerService,
      recentSnapshotDocs,
      trafficTrendRows,
      coverageAgg,
      openMigrationTasks,
    ] = await Promise.all([
      Service.countDocuments(serviceFilter),
      EvaluationSnapshot.aggregate<{ _id: string; status: AssessmentStatus }>([
        { $match: scopeFilter },
        { $sort: { assessedAt: -1 } },
        { $group: { _id: '$serviceId', status: { $first: '$status' } } },
      ]),
      EvaluationSnapshot.find(scopeFilter).sort({ assessedAt: -1 }).limit(8).lean(),
      TrafficLog.aggregate<{ date: string; requestCount: number; errorCount: number }>([
        { $match: scopeFilter },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp', timezone: 'UTC' } },
            requestCount: { $sum: '$requestCount' },
            errorCount: { $sum: '$errorCount' },
          },
        },
        { $project: { _id: 0, date: '$_id', requestCount: 1, errorCount: 1 } },
        { $sort: { date: 1 } },
      ]),
      Coverage.aggregate<{
        _id: null;
        totalRecords: number;
        completeCount: number;
        partialCount: number;
        missingCount: number;
        averageCoveragePercent: number;
      }>([
        { $match: scopeFilter },
        {
          $group: {
            _id: null,
            totalRecords: { $sum: 1 },
            completeCount: {
              $sum: { $cond: [{ $eq: ['$status', 'complete'] }, 1, 0] },
            },
            partialCount: {
              $sum: { $cond: [{ $eq: ['$status', 'partial'] }, 1, 0] },
            },
            missingCount: {
              $sum: { $cond: [{ $eq: ['$status', 'missing'] }, 1, 0] },
            },
            averageCoveragePercent: { $avg: '$coveragePercent' },
          },
        },
      ]),
      MigrationTask.countDocuments(taskFilter),
    ]);

    let blockedAssessments = 0;
    let insufficientEvidenceAssessments = 0;
    let eligibleForReviewServices = 0;

    for (const row of latestSnapshotsPerService) {
      if (row.status === 'BLOCKED') blockedAssessments += 1;
      else if (row.status === 'INSUFFICIENT_EVIDENCE') insufficientEvidenceAssessments += 1;
      else if (row.status === 'ELIGIBLE_FOR_REVIEW') eligibleForReviewServices += 1;
    }

    const covBucket = coverageAgg[0];

    return {
      project: query.project ?? null,
      environment: query.environment ?? null,
      metrics: {
        totalServices,
        blockedAssessments,
        insufficientEvidenceAssessments,
        eligibleForReviewServices,
        openMigrationTasks,
      },
      recentAssessments: recentSnapshotDocs
        .filter((doc) => Boolean(doc.snapshot))
        .map((doc) => doc.snapshot as AssessmentSnapshotPayload),
      trafficTrends: trafficTrendRows,
      coverageSummary: {
        totalRecords: covBucket?.totalRecords ?? 0,
        completeCount: covBucket?.completeCount ?? 0,
        partialCount: covBucket?.partialCount ?? 0,
        missingCount: covBucket?.missingCount ?? 0,
        averageCoveragePercent: Number((covBucket?.averageCoveragePercent ?? 0).toFixed(1)),
      },
    };
  },

  /**
   * Idempotently loads the isolated "shopsphere" e-commerce demonstration project and evaluates
   * scenarios through the actual backend assessment engine (no hardcoded assessment results).
   *
   * Never modifies or overwrites unrelated existing user data outside "shopsphere".
   */
  async loadSampleProject() {
    const projectId = 'shopsphere';

    await Project.findOneAndUpdate(
      { projectId },
      {
        $setOnInsert: {
          projectId,
          name: 'ShopSphere E-Commerce',
          description:
            'Demonstrates Scenario A (payment-v1 BLOCKED), Scenario B (notification-service INSUFFICIENT_EVIDENCE), and post-migration Scenario C (ELIGIBLE_FOR_REVIEW).',
          environments: ['production', 'staging'],
          defaultEnvironment: 'production',
        },
      },
      { upsert: true, new: true },
    );

    const sampleServices = [
      {
        serviceId: 'checkout-web',
        name: 'Checkout Web BFF',
        description: 'Customer checkout storefront edge API',
        project: projectId,
        owner: 'storefront-team',
        version: '3.2.0',
        criticality: 'critical',
        environment: 'production',
        status: 'active',
      },
      {
        serviceId: 'mobile-app-v1',
        name: 'Mobile App Backend v1',
        description: 'Legacy iOS/Android API client still bound to payment-v1',
        project: projectId,
        owner: 'mobile-team',
        version: '1.8.4',
        criticality: 'high',
        environment: 'production',
        status: 'active',
      },
      {
        serviceId: 'refund-worker',
        name: 'Refund Processing Worker',
        description: 'Asynchronous refund processor calling payment-v1',
        project: projectId,
        owner: 'payments-team',
        version: '2.1.0',
        criticality: 'high',
        environment: 'production',
        status: 'active',
      },
      {
        serviceId: 'admin-dashboard',
        name: 'Merchant Admin Dashboard',
        description: 'Internal operations UI triggering refunds via refund-worker',
        project: projectId,
        owner: 'ops-tools',
        version: '4.0.2',
        criticality: 'medium',
        environment: 'production',
        status: 'active',
      },
      {
        serviceId: 'payment-v1',
        name: 'Payment Gateway v1',
        description: 'Legacy payment service targeted for retirement (Scenario A -> Scenario C)',
        project: projectId,
        owner: 'payments-team',
        version: '1.4.0',
        criticality: 'critical',
        environment: 'production',
        status: 'deprecated',
      },
      {
        serviceId: 'payment-v2',
        name: 'Payment Gateway v2',
        description: 'Current-generation PCI-compliant payment service',
        project: projectId,
        owner: 'payments-team',
        version: '2.6.0',
        criticality: 'critical',
        environment: 'production',
        status: 'active',
      },
      {
        serviceId: 'inventory-service',
        name: 'Inventory Reservation Service',
        description: 'Stock reservation and warehouse availability API',
        project: projectId,
        owner: 'fulfillment-team',
        version: '2.3.1',
        criticality: 'high',
        environment: 'production',
        status: 'active',
      },
      {
        serviceId: 'notification-service',
        name: 'Notification Service',
        description:
          'Standalone email/SMS service with zero declared deps and partial coverage (Scenario B)',
        project: projectId,
        owner: 'comms-team',
        version: '1.1.0',
        criticality: 'low',
        environment: 'production',
        status: 'review',
      },
    ] as const;

    for (const svc of sampleServices) {
      await Service.findOneAndUpdate(
        { serviceId: svc.serviceId },
        { $setOnInsert: svc },
        { upsert: true },
      );
    }

    const sampleDeps = [
      { serviceId: 'checkout-web', dependencyId: 'payment-v2', dependencyType: 'runtime' },
      { serviceId: 'mobile-app-v1', dependencyId: 'payment-v1', dependencyType: 'runtime' },
      { serviceId: 'refund-worker', dependencyId: 'payment-v1', dependencyType: 'runtime' },
      { serviceId: 'admin-dashboard', dependencyId: 'refund-worker', dependencyType: 'runtime' },
      { serviceId: 'checkout-web', dependencyId: 'inventory-service', dependencyType: 'runtime' },
    ] as const;

    for (const dep of sampleDeps) {
      await Dependency.findOneAndUpdate(
        { serviceId: dep.serviceId, dependencyId: dep.dependencyId },
        { $setOnInsert: { ...dep, declaredBy: 'shopsphere-sample-loader' } },
        { upsert: true },
      );
    }

    const now = new Date();
    const windowEnd = new Date(now.getTime() - 60 * 60 * 1000); // 1h ago (fresh)
    const windowStart = new Date(windowEnd.getTime() - 15 * 24 * 60 * 60 * 1000); // 15-day window
    const partialEnd = new Date(windowStart.getTime() + 7 * 24 * 60 * 60 * 1000); // 7-day partial span

    const trafficSvc = createTrafficService();
    const dayMs = 24 * 60 * 60 * 1000;

    // Scenario A simulated historical traffic: known consumers + unregistered external partner -> payment-v1
    await trafficSvc.importTraffic({
      project: projectId,
      environment: 'production',
      monitoringSource: 'api-gateway-simulated-historical',
      observationStart: windowStart,
      observationEnd: windowEnd,
      coveredServiceIds: ['payment-v1', 'payment-v2', 'inventory-service'],
      coverageComplete: true,
      records: [
        {
          requestId: 'shopsphere-sim-pay1-001',
          timestamp: new Date(windowEnd.getTime() - 12 * dayMs),
          sourceServiceId: 'mobile-app-v1',
          targetServiceId: 'payment-v1',
          method: 'POST',
          endpoint: '/v1/payments/charge',
          statusCode: 200,
        },
        {
          requestId: 'shopsphere-sim-pay1-002',
          timestamp: new Date(windowEnd.getTime() - 8 * dayMs),
          sourceServiceId: 'refund-worker',
          targetServiceId: 'payment-v1',
          method: 'POST',
          endpoint: '/v1/payments/refund',
          statusCode: 200,
        },
        {
          requestId: 'shopsphere-sim-pay1-003',
          timestamp: new Date(windowEnd.getTime() - 3 * dayMs),
          sourceServiceId: 'external-partner-pos',
          targetServiceId: 'payment-v1',
          method: 'GET',
          endpoint: '/v1/payments/reconcile',
          statusCode: 200,
        },
        {
          requestId: 'shopsphere-sim-pay1-004',
          timestamp: new Date(windowEnd.getTime() - 1 * dayMs),
          sourceServiceId: 'mobile-app-v1',
          targetServiceId: 'payment-v1',
          method: 'POST',
          endpoint: '/v1/payments/charge',
          statusCode: 502,
        },
        {
          requestId: 'shopsphere-sim-pay2-001',
          timestamp: new Date(windowEnd.getTime() - 4 * dayMs),
          sourceServiceId: 'checkout-web',
          targetServiceId: 'payment-v2',
          method: 'POST',
          endpoint: '/v2/payments/charge',
          statusCode: 201,
        },
        {
          requestId: 'shopsphere-sim-inv-001',
          timestamp: new Date(windowEnd.getTime() - 2 * dayMs),
          sourceServiceId: 'checkout-web',
          targetServiceId: 'inventory-service',
          method: 'GET',
          endpoint: '/v1/inventory/stock/SKU-DEMO-101',
          statusCode: 200,
        },
      ],
    });

    // Scenario B: notification-service has zero traffic and zero declared dependencies,
    // but only partial 7-day coverage across the 15-day window (incomplete coverage).
    await trafficSvc.importTraffic({
      project: projectId,
      environment: 'production',
      monitoringSource: 'istio-mesh-simulated-historical',
      observationStart: windowStart,
      observationEnd: partialEnd,
      coveredServiceIds: ['notification-service'],
      coverageComplete: true,
      records: [],
    });

    const assessmentSvc = createAssessmentService();
    const taskSvc = createTaskService();
    const existingAssessments = await EvaluationSnapshot.countDocuments({ project: projectId });

    const generatedAssessments: AssessmentSnapshotPayload[] = [];
    if (existingAssessments === 0) {
      for (const targetId of ['payment-v1', 'notification-service']) {
        const snapshot = await assessmentSvc.runAssessment({
          serviceId: targetId,
          project: projectId,
          environment: 'production',
          windowStart,
          windowEnd,
          requiredObservationDays: 14,
          maxStalenessHours: 24,
        });
        generatedAssessments.push(snapshot);
        await taskSvc.createTasksFromAssessment(snapshot.assessmentId);
      }
    }

    return {
      projectId,
      name: 'ShopSphere E-Commerce',
      servicesSeeded: sampleServices.length,
      dependenciesSeeded: sampleDeps.length,
      assessmentsGenerated: generatedAssessments.length,
    };
  },
};

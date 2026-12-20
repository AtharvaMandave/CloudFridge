import axios from 'axios';
import type {
  AssessmentComparison,
  AssessmentSnapshot,
  AssessmentStatus,
  CoverageStatusReport,
  CreateTasksFromAssessmentResponse,
  DashboardOverview,
  DependencyRecord,
  DependencyType,
  GraphImpactResponse,
  GraphResponse,
  MigrationTaskRecord,
  ProjectRecord,
  RetirementSimulationResponse,
  ServiceCriticality,
  ServiceRecord,
  ServiceStatus,
  ServiceTrafficAnalytics,
  TaskPriority,
  TaskStatus,
  TasksListResponse,
  TrafficImportRecord,
} from '../types/api';
import { apiClient } from './apiClient';

export function extractApiErrorMessage(error: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { error?: { message?: string; details?: Array<{ path?: string; message?: string }> } }
      | undefined;
    if (
      data?.error?.details &&
      Array.isArray(data.error.details) &&
      data.error.details.length > 0
    ) {
      const first = data.error.details[0];
      if (first?.message) {
        return `${data.error.message ?? fallback}: ${first.path ? `${first.path} — ` : ''}${first.message}`;
      }
    }
    if (data?.error?.message) {
      return data.error.message;
    }
    return error.message || fallback;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

export async function fetchDashboardOverview(params?: {
  project?: string;
  environment?: string;
}): Promise<DashboardOverview> {
  const { data } = await apiClient.get<DashboardOverview>('/dashboard/overview', { params });
  return data;
}

export async function loadSampleProject(): Promise<{
  projectId: string;
  servicesSeeded: number;
  assessmentsGenerated: number;
}> {
  const { data } = await apiClient.post('/samples/load');
  return data;
}

export async function fetchProjects(): Promise<ProjectRecord[]> {
  const { data } = await apiClient.get<{ projects: ProjectRecord[] }>('/projects');
  return data.projects;
}

export async function createProject(payload: {
  projectId: string;
  name: string;
  description?: string;
  environments: string[];
  defaultEnvironment: string;
}): Promise<ProjectRecord> {
  const { data } = await apiClient.post<{ project: ProjectRecord }>('/projects', payload);
  return data.project;
}

export async function fetchServices(params?: {
  project?: string;
  environment?: string;
  status?: ServiceStatus;
  search?: string;
  includeArchived?: boolean;
}): Promise<ServiceRecord[]> {
  const { data } = await apiClient.get<{ services: ServiceRecord[] }>('/services', { params });
  return data.services;
}

export async function createService(payload: {
  serviceId: string;
  name: string;
  description?: string;
  project: string;
  owner?: string;
  version: string;
  criticality: ServiceCriticality;
  environment: string;
  status: ServiceStatus;
}): Promise<ServiceRecord> {
  const { data } = await apiClient.post<{ service: ServiceRecord }>('/services', payload);
  return data.service;
}

export async function updateService(
  serviceId: string,
  payload: Partial<{
    name: string;
    description: string;
    project: string;
    owner: string;
    version: string;
    criticality: ServiceCriticality;
    environment: string;
    status: ServiceStatus;
  }>,
): Promise<ServiceRecord> {
  const { data } = await apiClient.patch<{ service: ServiceRecord }>(
    `/services/${encodeURIComponent(serviceId)}`,
    payload,
  );
  return data.service;
}

export async function archiveService(serviceId: string): Promise<ServiceRecord> {
  const { data } = await apiClient.post<{ service: ServiceRecord }>(
    `/services/${encodeURIComponent(serviceId)}/archive`,
  );
  return data.service;
}

export async function fetchDependencies(): Promise<DependencyRecord[]> {
  const { data } = await apiClient.get<{ dependencies: DependencyRecord[] }>('/dependencies');
  return data.dependencies;
}

export async function createDependency(payload: {
  serviceId: string;
  dependencyId: string;
  dependencyType: DependencyType;
  notes?: string;
}): Promise<DependencyRecord> {
  const { data } = await apiClient.post<{ dependency: DependencyRecord }>('/dependencies', payload);
  return data.dependency;
}

export async function deleteDependency(serviceId: string, dependencyId: string): Promise<void> {
  await apiClient.delete(
    `/dependencies/${encodeURIComponent(serviceId)}/${encodeURIComponent(dependencyId)}`,
  );
}

export async function fetchGraph(): Promise<GraphResponse> {
  const { data } = await apiClient.get<GraphResponse>('/graph');
  return data;
}

export async function fetchGraphImpact(serviceId: string): Promise<GraphImpactResponse> {
  const { data } = await apiClient.get<GraphImpactResponse>(
    `/graph/impact/${encodeURIComponent(serviceId)}`,
  );
  return data;
}

export async function simulateRetirement(payload: {
  serviceId: string;
  excludeEdges?: Array<{ serviceId: string; dependencyId: string }>;
}): Promise<RetirementSimulationResponse> {
  const { data } = await apiClient.post<RetirementSimulationResponse>('/graph/simulate', payload);
  return data;
}

export async function importTrafficJson(payload: unknown): Promise<{
  import: TrafficImportRecord;
  failedError?: string;
}> {
  try {
    const { data } = await apiClient.post<{ import: TrafficImportRecord }>(
      '/traffic/imports',
      payload,
    );
    return { import: data.import };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 400) {
      const data = error.response.data as {
        import?: TrafficImportRecord;
        error?: { message?: string };
      };
      if (data?.import) {
        return { import: data.import, failedError: data.error?.message };
      }
    }
    throw error;
  }
}

export async function fetchTrafficImports(params?: {
  project?: string;
  environment?: string;
  limit?: number;
}): Promise<TrafficImportRecord[]> {
  const { data } = await apiClient.get<{ imports: TrafficImportRecord[] }>('/traffic/imports', {
    params,
  });
  return data.imports;
}

export async function fetchServiceTrafficAnalytics(
  serviceId: string,
  params: {
    environment: string;
    project?: string;
    windowStart?: string;
    windowEnd?: string;
  },
): Promise<ServiceTrafficAnalytics> {
  const { data } = await apiClient.get<ServiceTrafficAnalytics>(
    `/traffic/services/${encodeURIComponent(serviceId)}`,
    { params },
  );
  return data;
}

export async function fetchServiceCoverageStatus(
  serviceId: string,
  params: {
    environment: string;
    project?: string;
    windowStart: string;
    windowEnd: string;
    maxStalenessHours?: number;
  },
): Promise<CoverageStatusReport> {
  const { data } = await apiClient.get<CoverageStatusReport>(
    `/coverage/services/${encodeURIComponent(serviceId)}`,
    { params },
  );
  return data;
}

export async function runAssessment(payload: {
  serviceId: string;
  environment: string;
  project?: string;
  windowStart: string;
  windowEnd: string;
  requiredObservationDays?: number;
  maxStalenessHours?: number;
}): Promise<AssessmentSnapshot> {
  const { data } = await apiClient.post<{ assessment: AssessmentSnapshot }>(
    '/assessments',
    payload,
  );
  return data.assessment;
}

export async function fetchAssessments(params?: {
  serviceId?: string;
  environment?: string;
  project?: string;
  status?: AssessmentStatus;
  limit?: number;
}): Promise<AssessmentSnapshot[]> {
  const { data } = await apiClient.get<{ assessments: AssessmentSnapshot[] }>('/assessments', {
    params,
  });
  return data.assessments;
}

export async function compareAssessments(
  baselineId: string,
  candidateId: string,
): Promise<AssessmentComparison> {
  const { data } = await apiClient.get<{ comparison: AssessmentComparison }>(
    '/assessments/compare',
    {
      params: { baselineId, candidateId },
    },
  );
  return data.comparison;
}

export async function fetchMigrationTasks(params?: {
  serviceId?: string;
  project?: string;
  environment?: string;
  status?: TaskStatus;
}): Promise<TasksListResponse> {
  const { data } = await apiClient.get<TasksListResponse>('/tasks', { params });
  return data;
}

export async function createMigrationTask(payload: {
  serviceId: string;
  assessmentId?: string;
  project: string;
  environment: string;
  title: string;
  description?: string;
  priority: TaskPriority;
}): Promise<MigrationTaskRecord> {
  const { data } = await apiClient.post<{ task: MigrationTaskRecord }>('/tasks', payload);
  return data.task;
}

export async function createTasksFromAssessment(
  assessmentId: string,
): Promise<CreateTasksFromAssessmentResponse> {
  const { data } = await apiClient.post<CreateTasksFromAssessmentResponse>(
    '/tasks/from-assessment',
    { assessmentId },
  );
  return data;
}

export async function updateMigrationTask(
  taskId: string,
  payload: Partial<{ status: TaskStatus; priority: TaskPriority; title: string }>,
): Promise<MigrationTaskRecord> {
  const { data } = await apiClient.patch<{ task: MigrationTaskRecord }>(
    `/tasks/${encodeURIComponent(taskId)}`,
    payload,
  );
  return data.task;
}

export async function deleteMigrationTask(taskId: string): Promise<void> {
  await apiClient.delete(`/tasks/${encodeURIComponent(taskId)}`);
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  archiveService,
  compareAssessments,
  createDependency,
  createMigrationTask,
  createProject,
  createService,
  createTasksFromAssessment,
  deleteDependency,
  deleteMigrationTask,
  fetchAssessments,
  fetchDashboardOverview,
  fetchDependencies,
  fetchGraph,
  fetchGraphImpact,
  fetchMigrationTasks,
  fetchProjects,
  fetchServiceCoverageStatus,
  fetchServices,
  fetchServiceTrafficAnalytics,
  fetchTrafficImports,
  importTrafficJson,
  loadSampleProject,
  runAssessment,
  simulateRetirement,
  updateMigrationTask,
  updateService,
} from '../lib/sunsetopsApi';
import type { AssessmentStatus, ServiceStatus, TaskStatus } from '../types/api';

export function useDashboardOverviewQuery(params?: { project?: string; environment?: string }) {
  return useQuery({
    queryKey: ['dashboard', 'overview', params],
    queryFn: () => fetchDashboardOverview(params),
  });
}

export function useProjectsQuery() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
  });
}

export function useServicesQuery(params?: {
  project?: string;
  environment?: string;
  status?: ServiceStatus;
  search?: string;
  includeArchived?: boolean;
}) {
  return useQuery({
    queryKey: ['services', params],
    queryFn: () => fetchServices(params),
  });
}

export function useDependenciesQuery() {
  return useQuery({
    queryKey: ['dependencies'],
    queryFn: fetchDependencies,
  });
}

export function useGraphQuery() {
  return useQuery({
    queryKey: ['graph'],
    queryFn: fetchGraph,
  });
}

export function useGraphImpactQuery(serviceId: string | null) {
  return useQuery({
    queryKey: ['graph', 'impact', serviceId],
    queryFn: () => fetchGraphImpact(serviceId!),
    enabled: Boolean(serviceId),
  });
}

export function useTrafficImportsQuery(params?: { project?: string; environment?: string }) {
  return useQuery({
    queryKey: ['traffic', 'imports', params],
    queryFn: () => fetchTrafficImports(params),
  });
}

export function useServiceTrafficQuery(
  serviceId: string,
  params: { environment: string; project?: string; windowStart?: string; windowEnd?: string },
) {
  return useQuery({
    queryKey: ['traffic', 'service', serviceId, params],
    queryFn: () => fetchServiceTrafficAnalytics(serviceId, params),
    enabled: Boolean(serviceId && params.environment),
  });
}

export function useServiceCoverageQuery(
  serviceId: string,
  params: {
    environment: string;
    project?: string;
    windowStart: string;
    windowEnd: string;
    maxStalenessHours?: number;
  },
) {
  return useQuery({
    queryKey: ['coverage', 'service', serviceId, params],
    queryFn: () => fetchServiceCoverageStatus(serviceId, params),
    enabled: Boolean(serviceId && params.environment && params.windowStart && params.windowEnd),
  });
}

export function useAssessmentsQuery(params?: {
  serviceId?: string;
  environment?: string;
  project?: string;
  status?: AssessmentStatus;
  limit?: number;
}) {
  return useQuery({
    queryKey: ['assessments', params],
    queryFn: () => fetchAssessments(params),
  });
}

export function useCompareAssessmentsQuery(baselineId: string, candidateId: string) {
  return useQuery({
    queryKey: ['assessments', 'compare', baselineId, candidateId],
    queryFn: () => compareAssessments(baselineId, candidateId),
    enabled: Boolean(baselineId && candidateId && baselineId !== candidateId),
  });
}

export function useMigrationTasksQuery(params?: {
  serviceId?: string;
  project?: string;
  environment?: string;
  status?: TaskStatus;
}) {
  return useQuery({
    queryKey: ['tasks', params],
    queryFn: () => fetchMigrationTasks(params),
  });
}

export function useLoadSampleProjectMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: loadSampleProject,
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  });
}

export function useCreateProjectMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createProject,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}

export function useCreateServiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createService,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['services'] });
      void queryClient.invalidateQueries({ queryKey: ['graph'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateServiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      serviceId,
      payload,
    }: {
      serviceId: string;
      payload: Parameters<typeof updateService>[1];
    }) => updateService(serviceId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['services'] });
      void queryClient.invalidateQueries({ queryKey: ['graph'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useArchiveServiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: archiveService,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['services'] });
      void queryClient.invalidateQueries({ queryKey: ['graph'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useCreateDependencyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createDependency,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['dependencies'] });
      void queryClient.invalidateQueries({ queryKey: ['graph'] });
    },
  });
}

export function useDeleteDependencyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId, dependencyId }: { serviceId: string; dependencyId: string }) =>
      deleteDependency(serviceId, dependencyId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['dependencies'] });
      void queryClient.invalidateQueries({ queryKey: ['graph'] });
    },
  });
}

export function useImportTrafficMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: importTrafficJson,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['traffic'] });
      void queryClient.invalidateQueries({ queryKey: ['coverage'] });
      void queryClient.invalidateQueries({ queryKey: ['graph'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useRunAssessmentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: runAssessment,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['assessments'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

export function useSimulateRetirementMutation() {
  return useMutation({
    mutationFn: simulateRetirement,
  });
}

export function useCreateMigrationTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createMigrationTask,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useCreateTasksFromAssessmentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createTasksFromAssessment,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateMigrationTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      taskId,
      payload,
    }: {
      taskId: string;
      payload: Parameters<typeof updateMigrationTask>[1];
    }) => updateMigrationTask(taskId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteMigrationTaskMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteMigrationTask,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AssessmentReportActions } from '../components/reports/AssessmentReportActions';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import { buildAssessmentExportPayload } from '../lib/reportExport';
import * as sunsetopsApi from '../lib/sunsetopsApi';
import type { AssessmentSnapshot } from '../types/api';
import { MigrationTasksPage } from './MigrationTasksPage';

const SAMPLE_SNAPSHOT: AssessmentSnapshot = {
  assessmentId: 'assess-sample-1234',
  status: 'BLOCKED',
  assessedAt: '2026-12-20T10:00:00.000Z',
  project: 'core-commerce',
  environment: 'production',
  observationWindow: {
    start: '2026-12-01T00:00:00.000Z',
    end: '2026-12-20T00:00:00.000Z',
    durationHours: 456,
    requiredObservationDays: 14,
    requiredObservationHours: 336,
    meetsMinimumDuration: true,
  },
  service: {
    serviceId: 'legacy-tax-v1',
    name: 'Legacy Tax Calculator',
    isRegistered: true,
    status: 'deprecated',
    owner: 'finops',
  },
  directDependents: [
    {
      serviceId: 'orders-service',
      name: 'Orders Service',
      isRegistered: true,
      shortestPath: ['orders-service', 'legacy-tax-v1'],
      explanation: 'orders-service directly depends on legacy-tax-v1',
    },
  ],
  indirectDependents: [],
  dependencyPaths: [],
  observedRequestCount: 4,
  observedErrorCount: 1,
  mostRecentRequestAt: '2026-12-19T10:00:00.000Z',
  unknownAndUndeclaredConsumers: {
    unregisteredConsumers: [],
    undeclaredConsumers: [],
  },
  coverageStatus: {
    overallStatus: 'complete',
    coveragePercent: 100,
    isWindowComplete: true,
    isOutdated: false,
    hasGaps: false,
    hasIncompleteImports: false,
    evidenceReliableForZeroTraffic: true,
    gaps: [],
    sourcesObserved: ['api-gateway'],
    latestReportedAt: '2026-12-20T09:00:00.000Z',
    stalenessHours: 1,
    evidenceSourceDisclaimer: 'Source disclaimer',
  },
  coverageLimitations: [],
  blockingConditions: [
    {
      code: 'REMAINING_DIRECT_CONSUMERS',
      title: 'Remaining Declared Direct Consumers',
      description: 'orders-service still declares a dependency on legacy-tax-v1.',
      affectedIds: ['orders-service'],
    },
  ],
  suggestedNextActions: ['Migrate orders-service off legacy-tax-v1.'],
  evidenceReferences: {
    dependencyCountTotal: 1,
    cycleCount: 0,
    trafficImportIds: ['imp-1'],
    coverageSources: ['api-gateway'],
    evaluationRuleVersion: '1.0.0',
  },
  establishedVsUncertain: {
    established: ['Checked declared graph and traffic'],
    uncertain: ['Non-HTTP couplings remain unverified'],
  },
  summary: 'Blocked by remaining declared dependency.',
  advisoryOnly: true,
  requiresHumanReview: true,
  automaticShutdownAllowed: false,
};

describe('Phase 7 Report Export & Migration Tasks UI', () => {
  it('builds advisory-only JSON export payloads and triggers print handler', () => {
    const exported = buildAssessmentExportPayload(SAMPLE_SNAPSHOT);
    expect(exported.advisoryOnly).toBe(true);
    expect(exported.requiresHumanReview).toBe(true);
    expect(exported.automaticShutdownAllowed).toBe(false);
    expect(exported.assessment.assessmentId).toBe('assess-sample-1234');

    const onPrint = vi.fn();
    render(<AssessmentReportActions assessment={SAMPLE_SNAPSHOT} onPrint={onPrint} />);

    fireEvent.click(screen.getByRole('button', { name: /Print Report/i }));
    expect(onPrint).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Download JSON Report/i })).toBeInTheDocument();
  });

  it('displays linked assessment tasks, completion timestamps, and outstanding blockers', async () => {
    vi.spyOn(sunsetopsApi, 'fetchProjects').mockResolvedValue([]);
    vi.spyOn(sunsetopsApi, 'fetchServices').mockResolvedValue([
      {
        serviceId: 'legacy-tax-v1',
        name: 'Legacy Tax Calculator',
        project: 'core-commerce',
        version: '1.0.0',
        criticality: 'high',
        environment: 'production',
        status: 'deprecated',
      },
    ]);
    vi.spyOn(sunsetopsApi, 'fetchAssessments').mockResolvedValue([SAMPLE_SNAPSHOT]);
    vi.spyOn(sunsetopsApi, 'fetchMigrationTasks').mockResolvedValue({
      tasks: [
        {
          taskId: 'task-1',
          serviceId: 'legacy-tax-v1',
          assessmentId: 'assess-sample-1234',
          project: 'core-commerce',
          environment: 'production',
          title: 'Migrate orders-service off legacy-tax-v1.',
          priority: 'high',
          status: 'completed',
          source: 'recommendation',
          completedAt: '2026-12-20T11:30:00.000Z',
        },
      ],
      count: 1,
      outstandingBlockersByService: {
        'legacy-tax-v1': {
          serviceId: 'legacy-tax-v1',
          latestAssessmentId: 'assess-sample-1234',
          latestStatus: 'BLOCKED',
          blockers: ['orders-service still declares a dependency on legacy-tax-v1.'],
          coverageLimitations: [],
        },
      },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <WorkspaceProvider>
          <MemoryRouter>
            <MigrationTasksPage />
          </MemoryRouter>
        </WorkspaceProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('Migrate orders-service off legacy-tax-v1.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Outstanding Blockers by Service/i)).toBeInTheDocument();
    expect(screen.getByText(/Completed at:/i)).toBeInTheDocument();
    expect(screen.getByText(/changes retirement eligibility automatically/i)).toBeInTheDocument();
  });
});

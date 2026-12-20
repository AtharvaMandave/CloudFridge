import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import * as healthApi from './lib/healthApi';
import * as sunsetopsApi from './lib/sunsetopsApi';

describe('SunsetOps Dashboard App', () => {
  it('renders navigation, live health badge, and dashboard metrics from API', async () => {
    vi.spyOn(healthApi, 'fetchHealthStatus').mockResolvedValue({
      status: 'ok',
      service: 'sunsetops-api',
      version: '0.1.0',
      environment: 'test',
      timestamp: '2026-12-20T12:00:00.000Z',
      uptimeSeconds: 42.5,
      database: {
        status: 'connected',
        readyState: 1,
        name: 'sunsetops',
      },
    });

    vi.spyOn(sunsetopsApi, 'fetchProjects').mockResolvedValue([]);
    vi.spyOn(sunsetopsApi, 'fetchDashboardOverview').mockResolvedValue({
      project: null,
      environment: 'production',
      metrics: {
        totalServices: 6,
        blockedAssessments: 1,
        insufficientEvidenceAssessments: 1,
        eligibleForReviewServices: 1,
        openMigrationTasks: 4,
      },
      recentAssessments: [],
      trafficTrends: [],
      coverageSummary: {
        totalRecords: 3,
        completeCount: 2,
        partialCount: 1,
        missingCount: 0,
        averageCoveragePercent: 85,
      },
    });

    render(<App />);

    expect(screen.getByText('Know before you decommission.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Overview Dashboard' })).toBeInTheDocument();
    expect(await screen.findByText('API & DB Healthy')).toBeInTheDocument();
    expect(await screen.findByText('Total Services')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dependency Map' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Traffic Explorer' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retirement Assessment' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Assessment History' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Migration Tasks' })).toBeInTheDocument();
  });
});

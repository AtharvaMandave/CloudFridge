import {
  Activity,
  CheckCircle2,
  Database,
  HelpCircle,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/StatePanels';
import { AssessmentStatusBadge } from '../components/common/StatusBadge';
import {
  useDashboardOverviewQuery,
  useLoadSampleProjectMutation,
} from '../hooks/useSunsetOpsQueries';
import { useWorkspace } from '../hooks/useWorkspace';
import { extractApiErrorMessage } from '../lib/sunsetopsApi';

export function OverviewPage() {
  const { selectedProject, selectedEnvironment, setSelectedProject, setSelectedEnvironment } =
    useWorkspace();

  const queryParams = {
    ...(selectedProject ? { project: selectedProject } : {}),
    ...(selectedEnvironment ? { environment: selectedEnvironment } : {}),
  };

  const { data, isLoading, isError, error, refetch, isFetching } =
    useDashboardOverviewQuery(queryParams);
  const loadSampleMutation = useLoadSampleProjectMutation();

  const handleLoadSample = async () => {
    const result = await loadSampleMutation.mutateAsync();
    setSelectedProject(result.projectId);
    setSelectedEnvironment('production');
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Overview Dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">
            Live retirement readiness, runtime traffic trends, and monitoring coverage summary.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleLoadSample()}
            disabled={loadSampleMutation.isPending}
            className="inline-flex items-center gap-2 rounded-lg border border-sunset-500/40 bg-sunset-500/15 px-3.5 py-2 text-sm font-medium text-sunset-100 hover:bg-sunset-500/25 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4 text-sunset-500" />
            <span>
              {loadSampleMutation.isPending ? 'Loading Sample...' : 'Load Sample Project'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {loadSampleMutation.isSuccess ? (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          Loaded sample project{' '}
          <span className="font-mono font-semibold">{loadSampleMutation.data.projectId}</span> (
          {loadSampleMutation.data.servicesSeeded} services). Real assessments and migration tasks
          are now ready to inspect.
        </div>
      ) : null}

      {loadSampleMutation.isError ? (
        <ErrorBanner
          title="Sample project load failed"
          message={extractApiErrorMessage(loadSampleMutation.error)}
        />
      ) : null}

      {isLoading ? <LoadingState label="Loading dashboard overview..." /> : null}

      {isError ? (
        <ErrorBanner
          title="Could not load overview metrics"
          message={extractApiErrorMessage(error)}
          onRetry={() => void refetch()}
        />
      ) : null}

      {data ? (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-400">
                <span>Total Services</span>
                <Layers className="h-4 w-4 text-sky-400" />
              </div>
              <p className="mt-3 text-3xl font-semibold tabular-nums text-white">
                {data.metrics.totalServices}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Active &amp; candidate services in scope
              </p>
            </div>

            <div className="rounded-xl border border-rose-500/30 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-rose-300">
                <span>Blocked</span>
                <ShieldAlert className="h-4 w-4 text-rose-400" />
              </div>
              <p className="mt-3 text-3xl font-semibold tabular-nums text-white">
                {data.metrics.blockedAssessments}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Services with remaining dependencies or traffic
              </p>
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-amber-300">
                <span>Insufficient Evidence</span>
                <HelpCircle className="h-4 w-4 text-amber-400" />
              </div>
              <p className="mt-3 text-3xl font-semibold tabular-nums text-white">
                {data.metrics.insufficientEvidenceAssessments}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Incomplete, stale, or short coverage windows
              </p>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-emerald-300">
                <span>Eligible for Review</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-3 text-3xl font-semibold tabular-nums text-white">
                {data.metrics.eligibleForReviewServices}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Advisory readiness · requires human review
              </p>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4 text-sunset-500" />
                    <span>Runtime Traffic Trends</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Daily ingested API requests across selected scope
                  </p>
                </div>
                <Link
                  to="/traffic"
                  className="text-xs font-medium text-sunset-400 hover:text-sunset-300"
                >
                  Open Traffic Explorer &rarr;
                </Link>
              </div>

              {data.trafficTrends.length === 0 ? (
                <EmptyState
                  title="No runtime traffic ingested yet"
                  description="Import JSON telemetry in Traffic Explorer or load the sample project to inspect daily volume trends."
                />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.trafficTrends}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '8px',
                          color: '#f8fafc',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="requestCount"
                        name="Requests"
                        stroke="#f97316"
                        fill="#f97316"
                        fillOpacity={0.18}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Database className="h-4 w-4 text-sunset-500" />
                  <span>Monitoring Coverage Summary</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Source-declared coverage records persisted in MongoDB
                </p>

                <dl className="mt-5 space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-400">Total Coverage Declarations</dt>
                    <dd className="font-mono font-medium text-white tabular-nums">
                      {data.coverageSummary.totalRecords}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-emerald-300">Complete</dt>
                    <dd className="font-mono font-medium text-emerald-200 tabular-nums">
                      {data.coverageSummary.completeCount}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-amber-300">Partial</dt>
                    <dd className="font-mono font-medium text-amber-200 tabular-nums">
                      {data.coverageSummary.partialCount}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-rose-300">Missing</dt>
                    <dd className="font-mono font-medium text-rose-200 tabular-nums">
                      {data.coverageSummary.missingCount}
                    </dd>
                  </div>
                  <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
                    <dt className="text-slate-300">Open Migration Tasks</dt>
                    <dd className="font-mono font-semibold text-white tabular-nums">
                      {data.metrics.openMigrationTasks}
                    </dd>
                  </div>
                </dl>
              </div>

              <p className="mt-4 text-xs text-slate-500 leading-relaxed">
                Coverage declarations reflect upstream telemetry reports; accuracy depends on
                monitoring instrumentation completeness.
              </p>
            </div>
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Recent Assessments</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Latest immutable evaluation snapshots (advisory only)
                </p>
              </div>
              <Link
                to="/history"
                className="text-xs font-medium text-sunset-400 hover:text-sunset-300"
              >
                View Full History &rarr;
              </Link>
            </div>

            {data.recentAssessments.length === 0 ? (
              <EmptyState
                title="No assessments recorded yet"
                description="Run a retirement assessment for any registered service or load the sample project to review evaluation snapshots."
                action={
                  <Link
                    to="/assessments"
                    className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    Run Assessment
                  </Link>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="py-2.5 pr-4">Service</th>
                      <th className="py-2.5 pr-4">Environment</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Requests</th>
                      <th className="py-2.5 pr-4">Direct Deps</th>
                      <th className="py-2.5">Assessed At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {data.recentAssessments.map((assessment) => (
                      <tr key={assessment.assessmentId} className="hover:bg-slate-800/30">
                        <td className="py-3 pr-4">
                          <div className="font-medium text-white">{assessment.service.name}</div>
                          <div className="font-mono text-xs text-slate-400">
                            {assessment.service.serviceId}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-300">
                          {assessment.environment}
                        </td>
                        <td className="py-3 pr-4">
                          <AssessmentStatusBadge status={assessment.status} />
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-200">
                          {assessment.observedRequestCount}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-slate-200">
                          {assessment.directDependents.length}
                        </td>
                        <td className="py-3 text-xs text-slate-400">
                          {new Date(assessment.assessedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

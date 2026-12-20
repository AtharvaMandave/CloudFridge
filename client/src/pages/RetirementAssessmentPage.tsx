import { useState } from 'react';
import { CheckSquare, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorBanner } from '../components/common/StatePanels';
import { AssessmentStatusBadge, CoverageBadge } from '../components/common/StatusBadge';
import { AssessmentReportActions } from '../components/reports/AssessmentReportActions';
import {
  useCreateTasksFromAssessmentMutation,
  useRunAssessmentMutation,
  useServicesQuery,
} from '../hooks/useSunsetOpsQueries';
import { useWorkspace } from '../hooks/useWorkspace';
import { buildUtcWindowRange, toDateInputValue } from '../lib/dateUtils';
import { extractApiErrorMessage } from '../lib/sunsetopsApi';
import type { AssessmentSnapshot } from '../types/api';

export function RetirementAssessmentPage() {
  const [searchParams] = useSearchParams();
  const initialServiceId = searchParams.get('serviceId') ?? '';
  const { selectedProject, selectedEnvironment } = useWorkspace();

  const { data: services = [] } = useServicesQuery({
    ...(selectedProject ? { project: selectedProject } : {}),
  });

  const [serviceId, setServiceId] = useState<string>(initialServiceId);
  const effectiveServiceId = serviceId || services[0]?.serviceId || '';

  const now = new Date();
  const defaultStart = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
  const [windowStartDate, setWindowStartDate] = useState<string>(toDateInputValue(defaultStart));
  const [windowEndDate, setWindowEndDate] = useState<string>(toDateInputValue(now));
  const [requiredDays, setRequiredDays] = useState<number>(14);
  const [latestResult, setLatestResult] = useState<AssessmentSnapshot | null>(null);

  const runMutation = useRunAssessmentMutation();
  const createTasksMutation = useCreateTasksFromAssessmentMutation();

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveServiceId) return;

    const { windowStart, windowEnd } = buildUtcWindowRange(windowStartDate, windowEndDate);
    const snapshot = await runMutation.mutateAsync({
      serviceId: effectiveServiceId,
      environment: selectedEnvironment || 'production',
      ...(selectedProject ? { project: selectedProject } : {}),
      windowStart,
      windowEnd,
      requiredObservationDays: requiredDays,
    });
    setLatestResult(snapshot);
  };

  return (
    <div className="space-y-6">
      <section className="print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Retirement Assessment</h1>
        <p className="mt-1 text-sm text-slate-400">
          Execute the deterministic backend assessment engine across declared dependencies, runtime
          traffic, unknown consumers, and monitoring coverage.
        </p>
      </section>

      <form
        onSubmit={(e) => void handleRun(e)}
        className="print:hidden rounded-xl border border-slate-800 bg-slate-900/70 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end"
      >
        <div>
          <label htmlFor="assess-service" className="block text-xs font-medium text-slate-300 mb-1">
            Target Service
          </label>
          <select
            id="assess-service"
            value={effectiveServiceId}
            onChange={(e) => setServiceId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
          >
            {services.length === 0 ? <option value="">No services registered</option> : null}
            {services.map((s) => (
              <option key={s.serviceId} value={s.serviceId}>
                {s.serviceId}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="assess-start" className="block text-xs font-medium text-slate-300 mb-1">
            Window Start
          </label>
          <input
            id="assess-start"
            type="date"
            value={windowStartDate}
            onChange={(e) => setWindowStartDate(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label htmlFor="assess-end" className="block text-xs font-medium text-slate-300 mb-1">
            Window End
          </label>
          <input
            id="assess-end"
            type="date"
            value={windowEndDate}
            onChange={(e) => setWindowEndDate(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label htmlFor="assess-days" className="block text-xs font-medium text-slate-300 mb-1">
            Min Observation (Days)
          </label>
          <input
            id="assess-days"
            type="number"
            min={1}
            max={365}
            value={requiredDays}
            onChange={(e) => setRequiredDays(Number(e.target.value) || 14)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <button
          type="submit"
          disabled={!effectiveServiceId || runMutation.isPending}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-sunset-600 px-4 py-2 text-sm font-medium text-white hover:bg-sunset-500 disabled:opacity-50"
        >
          <Play className="h-4 w-4" />
          <span>{runMutation.isPending ? 'Evaluating...' : 'Run Assessment'}</span>
        </button>
      </form>

      {runMutation.isError ? (
        <ErrorBanner
          title="Assessment failed"
          message={extractApiErrorMessage(runMutation.error)}
        />
      ) : null}

      {!latestResult ? (
        <EmptyState
          title="Select a service and run an assessment"
          description="SunsetOps evaluates real MongoDB dependencies, runtime traffic, and monitoring coverage to persist an immutable advisory snapshot."
        />
      ) : (
        <div className="space-y-5 print-report">
          <div className="hidden print:block border-b border-slate-300 pb-3">
            <p className="text-lg font-bold">SunsetOps — Retirement Assessment Report</p>
            <p className="text-xs">
              Know before you decommission. · Exported {new Date().toLocaleString()}
            </p>
          </div>

          {/* Status Banner */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4 print-report">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <AssessmentStatusBadge status={latestResult.status} />
                  <span className="font-mono text-xs text-slate-400">
                    {latestResult.assessmentId}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-white">
                  {latestResult.service.name}{' '}
                  <span className="font-mono text-sm text-slate-400">
                    ({latestResult.service.serviceId})
                  </span>
                </h2>
                <p className="text-sm text-slate-300">{latestResult.summary}</p>
                <p className="text-xs text-slate-400">
                  Assessed {new Date(latestResult.assessedAt).toLocaleString()} · Environment:{' '}
                  <span className="font-mono">{latestResult.environment}</span> · Window:{' '}
                  {new Date(latestResult.observationWindow.start).toLocaleDateString()} &rarr;{' '}
                  {new Date(latestResult.observationWindow.end).toLocaleDateString()} (
                  {latestResult.observationWindow.durationHours}h)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <AssessmentReportActions assessment={latestResult} />
                <button
                  type="button"
                  disabled={createTasksMutation.isPending}
                  onClick={() => void createTasksMutation.mutateAsync(latestResult.assessmentId)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-sunset-500" />
                  <span>
                    {createTasksMutation.isPending ? 'Creating Tasks...' : 'Create Migration Tasks'}
                  </span>
                </button>
              </div>
            </div>

            {createTasksMutation.isSuccess ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-2 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2 print:hidden">
                <span>
                  Created {createTasksMutation.data.createdCount} migration task(s)
                  {createTasksMutation.data.skippedDuplicateCount > 0
                    ? ` (${createTasksMutation.data.skippedDuplicateCount} duplicate recommendation(s) skipped)`
                    : ''}
                  .
                </span>
                <Link to="/tasks" className="underline font-medium">
                  View Migration Tasks &rarr;
                </Link>
              </div>
            ) : null}

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 flex items-center gap-2.5 text-xs text-slate-300 print-report">
              <ShieldAlert className="h-4 w-4 text-sunset-500 shrink-0" />
              <span>
                Advisory Only · Human review required before retirement · Automatic infrastructure
                shutdown is disabled.
              </span>
            </div>
          </section>

          {/* Metrics Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 print-report">
              <p className="text-xs text-slate-400">Direct / Indirect Dependents</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-white">
                {latestResult.directDependents.length} / {latestResult.indirectDependents.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 print-report">
              <p className="text-xs text-slate-400">Observed Requests</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-white">
                {latestResult.observedRequestCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 print-report">
              <p className="text-xs text-slate-400">Unknown / Undeclared Callers</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-white">
                {latestResult.unknownAndUndeclaredConsumers.unregisteredConsumers.length} /{' '}
                {latestResult.unknownAndUndeclaredConsumers.undeclaredConsumers.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 print-report">
              <p className="text-xs text-slate-400">Monitoring Coverage</p>
              <div className="mt-2 flex items-center gap-2">
                <CoverageBadge status={latestResult.coverageStatus.overallStatus} />
                <span className="text-lg font-semibold tabular-nums text-white">
                  {latestResult.coverageStatus.coveragePercent}%
                </span>
              </div>
            </div>
          </section>

          {/* Blockers, Coverage Limitations, Recommendations */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3 print-report">
              <h3 className="text-sm font-semibold text-white">Blocking Conditions</h3>
              {latestResult.blockingConditions.length === 0 ? (
                <p className="text-xs text-slate-400">No blocking conditions detected.</p>
              ) : (
                <ul className="space-y-2.5">
                  {latestResult.blockingConditions.map((b) => (
                    <li
                      key={b.code}
                      className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-xs print-report"
                    >
                      <p className="font-semibold text-rose-200">{b.title}</p>
                      <p className="mt-1 text-rose-200/85">{b.description}</p>
                    </li>
                  ))}
                </ul>
              )}

              {latestResult.coverageLimitations.length > 0 ? (
                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <h4 className="text-xs font-semibold text-amber-300">Coverage Limitations</h4>
                  <ul className="space-y-1.5 text-xs text-amber-200/90 list-disc pl-4">
                    {latestResult.coverageLimitations.map((lim) => (
                      <li key={lim.code}>{lim.message}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3 print-report">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-sunset-500" />
                <span>Recommended Next Actions</span>
              </h3>
              <ul className="space-y-2 text-xs text-slate-200 list-disc pl-4 leading-relaxed">
                {latestResult.suggestedNextActions.map((action, idx) => (
                  <li key={idx}>{action}</li>
                ))}
              </ul>

              {latestResult.dependencyPaths.length > 0 ? (
                <div className="pt-3 border-t border-slate-800 space-y-1.5">
                  <h4 className="text-xs font-semibold text-slate-300">Dependency Paths</h4>
                  <ul className="space-y-1 font-mono text-[11px] text-slate-400">
                    {latestResult.dependencyPaths.map((p) => (
                      <li key={p.consumerId}>
                        [{p.classification}] {p.path.join(' -> ')}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>

          {/* What is established vs uncertain */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5 rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-xs print-report">
            <div>
              <h3 className="font-semibold text-emerald-300 mb-2">What SunsetOps Established</h3>
              <ul className="space-y-1.5 text-slate-300 list-disc pl-4">
                {latestResult.establishedVsUncertain.established.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold text-amber-300 mb-2">What Remains Uncertain</h3>
              <ul className="space-y-1.5 text-slate-300 list-disc pl-4">
                {latestResult.establishedVsUncertain.uncertain.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

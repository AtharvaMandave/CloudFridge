import { useMemo, useState } from 'react';
import { GitCompare, History } from 'lucide-react';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/StatePanels';
import { AssessmentStatusBadge } from '../components/common/StatusBadge';
import { AssessmentReportActions } from '../components/reports/AssessmentReportActions';
import {
  useAssessmentsQuery,
  useCompareAssessmentsQuery,
  useServicesQuery,
} from '../hooks/useSunsetOpsQueries';
import { useWorkspace } from '../hooks/useWorkspace';
import { extractApiErrorMessage } from '../lib/sunsetopsApi';
import type { AssessmentSnapshot, AssessmentStatus } from '../types/api';

export function AssessmentHistoryPage() {
  const { selectedProject, selectedEnvironment } = useWorkspace();
  const [serviceFilter, setServiceFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<AssessmentStatus | ''>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const [inspected, setInspected] = useState<AssessmentSnapshot | null>(null);
  const [baselineId, setBaselineId] = useState<string>('');
  const [candidateId, setCandidateId] = useState<string>('');

  const { data: services = [] } = useServicesQuery();
  const assessmentsQuery = useAssessmentsQuery({
    ...(selectedProject ? { project: selectedProject } : {}),
    ...(selectedEnvironment ? { environment: selectedEnvironment } : {}),
    ...(serviceFilter ? { serviceId: serviceFilter } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    limit: 50,
  });

  const filteredAssessments = useMemo(() => {
    const list = assessmentsQuery.data ?? [];
    return list.filter((a) => {
      const ts = new Date(a.assessedAt).getTime();
      if (dateFrom && ts < new Date(`${dateFrom}T00:00:00.000Z`).getTime()) return false;
      if (dateTo && ts > new Date(`${dateTo}T23:59:59.999Z`).getTime()) return false;
      return true;
    });
  }, [assessmentsQuery.data, dateFrom, dateTo]);

  const compareQuery = useCompareAssessmentsQuery(baselineId, candidateId);

  return (
    <div className="space-y-6">
      <section className="print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Assessment History</h1>
        <p className="mt-1 text-sm text-slate-400">
          Inspect immutable historical retirement evaluations, export reports, and compare snapshots
          over time.
        </p>
      </section>

      {/* Filters */}
      <section className="print:hidden rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="hist-service" className="block text-xs text-slate-400 mb-1">
            Service
          </label>
          <select
            id="hist-service"
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            <option value="">All Services</option>
            {services.map((s) => (
              <option key={s.serviceId} value={s.serviceId}>
                {s.serviceId}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hist-status" className="block text-xs text-slate-400 mb-1">
            Status
          </label>
          <select
            id="hist-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AssessmentStatus | '')}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            <option value="">All Statuses</option>
            <option value="BLOCKED">BLOCKED</option>
            <option value="INSUFFICIENT_EVIDENCE">INSUFFICIENT_EVIDENCE</option>
            <option value="ELIGIBLE_FOR_REVIEW">ELIGIBLE_FOR_REVIEW</option>
          </select>
        </div>

        <div>
          <label htmlFor="hist-from" className="block text-xs text-slate-400 mb-1">
            From Date
          </label>
          <input
            id="hist-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>

        <div>
          <label htmlFor="hist-to" className="block text-xs text-slate-400 mb-1">
            To Date
          </label>
          <input
            id="hist-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
      </section>

      {assessmentsQuery.isLoading ? <LoadingState label="Loading assessment history..." /> : null}
      {assessmentsQuery.isError ? (
        <ErrorBanner message={extractApiErrorMessage(assessmentsQuery.error)} />
      ) : null}

      {!assessmentsQuery.isLoading && filteredAssessments.length === 0 ? (
        <EmptyState
          title="No historical assessments match your filters"
          description="Run an assessment in Retirement Assessment or load the sample project to review snapshots."
        />
      ) : null}

      {filteredAssessments.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 print:hidden rounded-xl border border-slate-800 bg-slate-900/70 p-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Service</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Req / Deps</th>
                  <th className="py-2 pr-3">Assessed At</th>
                  <th className="py-2 text-right">Compare</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredAssessments.map((item) => {
                  const isInspected = inspected?.assessmentId === item.assessmentId;
                  return (
                    <tr
                      key={item.assessmentId}
                      onClick={() => setInspected(item)}
                      className={`cursor-pointer hover:bg-slate-800/40 ${
                        isInspected ? 'bg-slate-800/60' : ''
                      }`}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-white">{item.service.serviceId}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {item.assessmentId.slice(0, 8)}...
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <AssessmentStatusBadge status={item.status} />
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-200">
                        {item.observedRequestCount} / {item.directDependents.length}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-400">
                        {new Date(item.assessedAt).toLocaleString()}
                      </td>
                      <td
                        className="py-2.5 text-right space-x-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setBaselineId(item.assessmentId)}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            baselineId === item.assessmentId
                              ? 'border-sunset-500 bg-sunset-500/20 text-sunset-100'
                              : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          Base
                        </button>
                        <button
                          type="button"
                          onClick={() => setCandidateId(item.assessmentId)}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            candidateId === item.assessmentId
                              ? 'border-sky-500 bg-sky-500/20 text-sky-100'
                              : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          Target
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <aside className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3 text-xs print-report lg:col-span-1">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <History className="h-4 w-4 text-sunset-500" />
              <span>Snapshot Evidence</span>
            </h2>
            {inspected ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <AssessmentStatusBadge status={inspected.status} />
                  <span className="font-mono text-[10px] text-slate-400">
                    {inspected.service.serviceId}
                  </span>
                </div>
                <AssessmentReportActions assessment={inspected} />
                <p className="text-slate-200 leading-relaxed">{inspected.summary}</p>
                <div className="space-y-1 text-slate-400">
                  <p>
                    Window: {new Date(inspected.observationWindow.start).toLocaleDateString()}{' '}
                    &rarr; {new Date(inspected.observationWindow.end).toLocaleDateString()}
                  </p>
                  <p>
                    Requests: {inspected.observedRequestCount} · Direct deps:{' '}
                    {inspected.directDependents.length} · Indirect deps:{' '}
                    {inspected.indirectDependents.length}
                  </p>
                  <p>
                    Coverage: {inspected.coverageStatus.overallStatus} (
                    {inspected.coverageStatus.coveragePercent}%)
                  </p>
                </div>
                {inspected.blockingConditions.length > 0 ? (
                  <div>
                    <p className="font-semibold text-rose-300 mb-1">Blockers</p>
                    <ul className="space-y-1 text-rose-200/90 list-disc pl-4">
                      {inspected.blockingConditions.map((b) => (
                        <li key={b.code}>{b.description}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {inspected.suggestedNextActions.length > 0 ? (
                  <div>
                    <p className="font-semibold text-slate-200 mb-1">Recommended Actions</p>
                    <ul className="space-y-1 text-slate-400 list-disc pl-4">
                      {inspected.suggestedNextActions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-slate-400">
                Click any row in the history table to inspect its immutable evidence snapshot or
                download its JSON report.
              </p>
            )}
          </aside>
        </div>
      ) : null}

      {/* Snapshot Comparison */}
      <section className="print:hidden rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <GitCompare className="h-4 w-4 text-sunset-500" />
          <h2 className="text-sm font-semibold text-white">Compare Two Assessments</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label htmlFor="compare-base" className="block text-slate-400 mb-1">
              Baseline Snapshot
            </label>
            <select
              id="compare-base"
              value={baselineId}
              onChange={(e) => setBaselineId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value="">Select baseline...</option>
              {filteredAssessments.map((a) => (
                <option key={a.assessmentId} value={a.assessmentId}>
                  {a.service.serviceId} · {a.status} · {new Date(a.assessedAt).toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="compare-candidate" className="block text-slate-400 mb-1">
              Candidate Snapshot
            </label>
            <select
              id="compare-candidate"
              value={candidateId}
              onChange={(e) => setCandidateId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value="">Select candidate...</option>
              {filteredAssessments.map((a) => (
                <option key={a.assessmentId} value={a.assessmentId}>
                  {a.service.serviceId} · {a.status} · {new Date(a.assessedAt).toLocaleString()}
                </option>
              ))}
            </select>
          </div>
        </div>

        {baselineId && candidateId && baselineId === candidateId ? (
          <ErrorBanner message="Select two different assessments to compare." />
        ) : null}

        {compareQuery.isLoading ? <LoadingState label="Comparing snapshots..." /> : null}
        {compareQuery.isError ? (
          <ErrorBanner message={extractApiErrorMessage(compareQuery.error)} />
        ) : null}

        {compareQuery.data ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-4 text-xs">
            <p className="text-sm text-white font-medium">{compareQuery.data.summary}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                <p className="text-slate-400 mb-1">Assessment Status Change</p>
                <p className="font-mono text-white">
                  {compareQuery.data.previousStatus} &rarr; {compareQuery.data.currentStatus}
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                <p className="text-slate-400 mb-1">Traffic Volume Change</p>
                <p className="font-mono text-white">
                  {compareQuery.data.previousObservedRequests} &rarr;{' '}
                  {compareQuery.data.currentObservedRequests} (delta:{' '}
                  {compareQuery.data.observedRequestDelta > 0
                    ? `+${compareQuery.data.observedRequestDelta}`
                    : compareQuery.data.observedRequestDelta}
                  )
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                <p className="text-slate-400 mb-1">Monitoring Coverage Difference</p>
                <p className="font-mono text-white">
                  {compareQuery.data.coverageDelta.previousStatus} (
                  {compareQuery.data.coverageDelta.previousPercent}%) &rarr;{' '}
                  {compareQuery.data.coverageDelta.currentStatus} (
                  {compareQuery.data.coverageDelta.currentPercent}%)
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                <p className="text-slate-400 mb-1">Removed Dependencies</p>
                <p className="font-mono text-emerald-300">
                  {compareQuery.data.removedDependencies.join(', ') || 'None'}
                </p>
                {compareQuery.data.addedDependencies.length > 0 ? (
                  <p className="mt-1 font-mono text-rose-300">
                    Added: {compareQuery.data.addedDependencies.join(', ')}
                  </p>
                ) : null}
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 md:col-span-2">
                <p className="text-slate-400 mb-1">Unknown &amp; Undeclared Consumers</p>
                <p className="text-emerald-300">
                  Resolved:{' '}
                  <span className="font-mono">
                    {compareQuery.data.unknownAndUndeclaredConsumersResolved.join(', ') || 'None'}
                  </span>
                </p>
                <p className="mt-1 text-amber-300">
                  Remaining:{' '}
                  <span className="font-mono">
                    {compareQuery.data.unknownAndUndeclaredConsumersRemaining.join(', ') || 'None'}
                  </span>
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

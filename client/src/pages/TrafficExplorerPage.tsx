import { useState } from 'react';
import { AlertTriangle, FileUp, UploadCloud } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/StatePanels';
import { CoverageBadge, ImportStatusBadge } from '../components/common/StatusBadge';
import {
  useImportTrafficMutation,
  useServiceCoverageQuery,
  useServicesQuery,
  useServiceTrafficQuery,
  useTrafficImportsQuery,
} from '../hooks/useSunsetOpsQueries';
import { useWorkspace } from '../hooks/useWorkspace';
import { buildUtcWindowRange, toDateInputValue } from '../lib/dateUtils';
import { extractApiErrorMessage } from '../lib/sunsetopsApi';
import type { TrafficImportRecord } from '../types/api';

export function TrafficExplorerPage() {
  const { selectedProject, selectedEnvironment } = useWorkspace();
  const { data: services = [] } = useServicesQuery({
    ...(selectedProject ? { project: selectedProject } : {}),
  });

  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const effectiveServiceId = selectedServiceId || services[0]?.serviceId || '';

  const defaultEnd = new Date();
  const defaultStart = new Date(defaultEnd.getTime() - 15 * 24 * 60 * 60 * 1000);

  const [windowStartDate, setWindowStartDate] = useState<string>(toDateInputValue(defaultStart));
  const [windowEndDate, setWindowEndDate] = useState<string>(toDateInputValue(defaultEnd));

  const { windowStart: windowStartIso, windowEnd: windowEndIso } = buildUtcWindowRange(
    windowStartDate,
    windowEndDate,
  );

  // JSON upload state
  const [jsonText, setJsonText] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [lastImportResult, setLastImportResult] = useState<{
    import: TrafficImportRecord;
    failedError?: string;
  } | null>(null);

  const importMutation = useImportTrafficMutation();
  const importsQuery = useTrafficImportsQuery({
    ...(selectedProject ? { project: selectedProject } : {}),
    environment: selectedEnvironment,
  });

  const analyticsQuery = useServiceTrafficQuery(effectiveServiceId, {
    environment: selectedEnvironment,
    ...(selectedProject ? { project: selectedProject } : {}),
    windowStart: windowStartIso,
    windowEnd: windowEndIso,
  });

  const coverageQuery = useServiceCoverageQuery(effectiveServiceId, {
    environment: selectedEnvironment,
    ...(selectedProject ? { project: selectedProject } : {}),
    windowStart: windowStartIso,
    windowEnd: windowEndIso,
  });

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setJsonText(content);
    setParseError(null);
  };

  const handleFillTemplate = () => {
    const target = effectiveServiceId || 'billing-v1';
    const now = new Date();
    const start = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    const sample = {
      project: selectedProject || 'default',
      environment: selectedEnvironment || 'production',
      monitoringSource: 'api-gateway',
      observationStart: start.toISOString(),
      observationEnd: now.toISOString(),
      coveredServiceIds: [target],
      coverageComplete: true,
      records: [
        {
          requestId: `req-${Date.now()}`,
          timestamp: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
          sourceServiceId: 'manual-probe-client',
          targetServiceId: target,
          method: 'GET',
          endpoint: '/v1/status',
          statusCode: 200,
        },
      ],
    };
    setJsonText(JSON.stringify(sample, null, 2));
    setParseError(null);
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setParseError(null);
    setLastImportResult(null);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(jsonText);
    } catch {
      setParseError('Invalid JSON syntax. Please check formatting before importing.');
      return;
    }

    const res = await importMutation.mutateAsync(parsedJson);
    setLastImportResult(res);
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Traffic Explorer</h1>
          <p className="mt-1 text-sm text-slate-400">
            Ingest runtime telemetry JSON exports, inspect import validation feedback, and explore
            service traffic &amp; monitoring coverage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="traffic-service-select" className="sr-only">
            Target Service
          </label>
          <select
            id="traffic-service-select"
            value={effectiveServiceId}
            onChange={(e) => setSelectedServiceId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
          >
            {services.length === 0 ? <option value="">No services registered</option> : null}
            {services.map((s) => (
              <option key={s.serviceId} value={s.serviceId}>
                {s.serviceId}
              </option>
            ))}
          </select>

          <label htmlFor="traffic-start-date" className="sr-only">
            Observation Window Start
          </label>
          <input
            id="traffic-start-date"
            type="date"
            value={windowStartDate}
            onChange={(e) => setWindowStartDate(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-200"
          />
          <span className="text-xs text-slate-500">to</span>
          <label htmlFor="traffic-end-date" className="sr-only">
            Observation Window End
          </label>
          <input
            id="traffic-end-date"
            type="date"
            value={windowEndDate}
            onChange={(e) => setWindowEndDate(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-200"
          />
        </div>
      </section>

      {/* JSON Upload Form */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UploadCloud className="h-4 w-4 text-sunset-500" />
            <h2 className="text-sm font-semibold text-white">JSON Evidence Upload</h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFillTemplate}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Insert Valid JSON Template
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800">
              <FileUp className="h-3.5 w-3.5 text-sunset-500" />
              <span>Choose .json File</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <form onSubmit={(e) => void handleImportSubmit(e)} className="space-y-3">
          <label htmlFor="traffic-json-input" className="sr-only">
            Traffic JSON payload
          </label>
          <textarea
            id="traffic-json-input"
            rows={7}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder='{"project":"core-commerce","environment":"production","monitoringSource":"api-gateway","observationStart":"...","observationEnd":"...","coveredServiceIds":["..."],"coverageComplete":true,"records":[]}'
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-sunset-500 focus:outline-none"
          />

          {parseError ? <ErrorBanner title="JSON Parse Error" message={parseError} /> : null}
          {importMutation.isError ? (
            <ErrorBanner
              title="Import Rejected"
              message={extractApiErrorMessage(importMutation.error)}
            />
          ) : null}

          {lastImportResult ? (
            <div
              className={`rounded-xl border p-4 text-xs space-y-2 ${
                lastImportResult.import.status === 'succeeded'
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
                  : lastImportResult.import.status === 'partial'
                    ? 'border-amber-500/40 bg-amber-950/30 text-amber-100'
                    : 'border-rose-500/40 bg-rose-950/30 text-rose-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImportStatusBadge status={lastImportResult.import.status} />
                  <span className="font-mono">{lastImportResult.import.importId}</span>
                </div>
                <span>
                  Inserted: <strong>{lastImportResult.import.insertedCount}</strong> · Duplicates:{' '}
                  <strong>{lastImportResult.import.duplicateCount}</strong> · Rejected:{' '}
                  <strong>{lastImportResult.import.rejectedCount}</strong> · Coverage Established:{' '}
                  <strong>{lastImportResult.import.coverageEstablished ? 'Yes' : 'No'}</strong>
                </span>
              </div>
              {lastImportResult.import.errors.length > 0 ? (
                <ul className="space-y-1 pt-2 border-t border-slate-800/70 font-mono text-[11px]">
                  {lastImportResult.import.errors.map((err, i) => (
                    <li key={i}>
                      [row {err.index}
                      {err.requestId ? ` · ${err.requestId}` : ''}] {err.code}: {err.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!jsonText.trim() || importMutation.isPending}
              className="rounded-lg bg-sunset-600 px-4 py-2 text-sm font-medium text-white hover:bg-sunset-500 disabled:opacity-50"
            >
              {importMutation.isPending ? 'Importing...' : 'Upload & Validate Traffic'}
            </button>
          </div>
        </form>
      </section>

      {/* Analytics + Coverage for selected service */}
      {effectiveServiceId ? (
        <>
          {analyticsQuery.isLoading || coverageQuery.isLoading ? (
            <LoadingState label={`Loading traffic analytics for ${effectiveServiceId}...`} />
          ) : null}

          {analyticsQuery.isError ? (
            <ErrorBanner message={extractApiErrorMessage(analyticsQuery.error)} />
          ) : null}

          {analyticsQuery.data ? (
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Request Volume ({effectiveServiceId})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Total Requests: {analyticsQuery.data.totals.totalRequests} · Errors:{' '}
                      {analyticsQuery.data.totals.totalErrors} · Most Recent:{' '}
                      {analyticsQuery.data.totals.mostRecentRequestAt
                        ? new Date(analyticsQuery.data.totals.mostRecentRequestAt).toLocaleString()
                        : 'None'}
                    </p>
                  </div>
                  {coverageQuery.data ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-400">Coverage:</span>
                      <CoverageBadge status={coverageQuery.data.overallStatus} />
                      <span className="font-mono text-slate-200">
                        {coverageQuery.data.coveragePercent}%
                      </span>
                    </div>
                  ) : null}
                </div>

                {analyticsQuery.data.dailyTrends.length === 0 ? (
                  <EmptyState
                    title="No requests observed in this window"
                    description="Zero traffic was matched for this service, environment, and date range."
                  />
                ) : (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analyticsQuery.data.dailyTrends}>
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
                        <Bar
                          dataKey="requestCount"
                          name="Requests"
                          fill="#f97316"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-white">Consumer Warnings</h2>

                {analyticsQuery.data.unregisteredConsumers.length === 0 &&
                analyticsQuery.data.undeclaredConsumers.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No unknown or undeclared runtime consumers observed in this window.
                  </p>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {analyticsQuery.data.unregisteredConsumers.map((c) => (
                      <div
                        key={c.consumerId}
                        className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-rose-200"
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                          <span>Unregistered: {c.consumerId}</span>
                        </div>
                        <p className="mt-1 text-rose-200/80">
                          {c.requestCount} requests · {c.endpoints.join(', ') || '—'}
                        </p>
                      </div>
                    ))}
                    {analyticsQuery.data.undeclaredConsumers.map((c) => (
                      <div
                        key={c.consumerId}
                        className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-amber-200"
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                          <span>Undeclared: {c.consumerId}</span>
                        </div>
                        <p className="mt-1 text-amber-200/80">
                          {c.requestCount} requests · Registered without declared dependency
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {coverageQuery.data && coverageQuery.data.reasons.length > 0 ? (
                  <div className="pt-3 border-t border-slate-800 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-300">Coverage Diagnostics</p>
                    <ul className="space-y-1 text-xs text-slate-400 list-disc pl-4">
                      {coverageQuery.data.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {analyticsQuery.data && analyticsQuery.data.consumers.length > 0 ? (
            <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              <h2 className="text-sm font-semibold text-white mb-3">Consumer Statistics</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="py-2 pr-4">Consumer</th>
                      <th className="py-2 pr-4">Classification</th>
                      <th className="py-2 pr-4">Requests</th>
                      <th className="py-2 pr-4">Errors</th>
                      <th className="py-2 pr-4">Endpoints</th>
                      <th className="py-2">Last Seen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {analyticsQuery.data.consumers.map((c) => (
                      <tr key={c.consumerId}>
                        <td className="py-2.5 pr-4 font-mono text-white">{c.consumerId}</td>
                        <td className="py-2.5 pr-4 capitalize text-slate-300">
                          {c.classification.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-200">
                          {c.requestCount}
                        </td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-200">
                          {c.errorCount}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-slate-400">
                          {c.endpoints.join(', ') || '—'}
                        </td>
                        <td className="py-2.5 text-slate-400">
                          {c.lastSeenAt ? new Date(c.lastSeenAt).toLocaleString() : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {/* Import History */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h2 className="text-sm font-semibold text-white mb-3">Import History</h2>
        {importsQuery.isLoading ? (
          <LoadingState label="Loading import history..." />
        ) : importsQuery.data && importsQuery.data.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Source</th>
                  <th className="py-2 pr-4">Environment</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Inserted / Dup / Rej</th>
                  <th className="py-2 pr-4">Coverage Established</th>
                  <th className="py-2">Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {importsQuery.data.map((imp) => (
                  <tr key={imp.importId}>
                    <td className="py-2.5 pr-4 font-medium text-white">{imp.monitoringSource}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-300">{imp.environment}</td>
                    <td className="py-2.5 pr-4">
                      <ImportStatusBadge status={imp.status} />
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-200">
                      {imp.insertedCount} / {imp.duplicateCount} / {imp.rejectedCount}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">
                      {imp.coverageEstablished ? 'Yes' : 'No'}
                    </td>
                    <td className="py-2.5 text-slate-400">
                      {new Date(imp.observationStart).toLocaleDateString()} &rarr;{' '}
                      {new Date(imp.observationEnd).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No traffic imports recorded"
            description="Upload a JSON telemetry file above or load the sample project to view import history."
          />
        )}
      </section>
    </div>
  );
}

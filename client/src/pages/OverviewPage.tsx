import { Activity, Database, RefreshCw, Server, ShieldAlert } from 'lucide-react';
import { useHealthQuery } from '../hooks/useHealthQuery';

export function OverviewPage() {
  const { data: health, isLoading, isError, refetch, isFetching } = useHealthQuery();

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Platform Overview</h1>
          <p className="mt-1 text-sm text-slate-400">
            SunsetOps foundation &mdash; service inventory, telemetry ingestion, and retirement
            evaluation modules are prepared for upcoming implementation phases.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
          <span>Refresh Health</span>
        </button>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              API Service
            </span>
            <Server className="h-4 w-4 text-sunset-500" />
          </div>
          <p className="mt-3 text-xl font-semibold text-white">
            {isLoading ? 'Checking...' : isError ? 'Offline' : (health?.service ?? 'sunsetops-api')}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {health ? `Environment: ${health.environment} · v${health.version}` : 'GET /api/health'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              MongoDB State
            </span>
            <Database className="h-4 w-4 text-sunset-500" />
          </div>
          <p className="mt-3 text-xl font-semibold text-white capitalize">
            {isLoading
              ? 'Checking...'
              : isError
                ? 'Unavailable'
                : (health?.database.status ?? 'unknown')}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {health?.database.name
              ? `Database: ${health.database.name} (state ${health.database.readyState})`
              : 'Waiting for database connection'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Runtime Uptime
            </span>
            <Activity className="h-4 w-4 text-sunset-500" />
          </div>
          <p className="mt-3 text-xl font-semibold text-white">
            {isLoading ? 'Checking...' : health ? `${health.uptimeSeconds}s` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {health
              ? `Last checked ${new Date(health.timestamp).toLocaleTimeString()}`
              : 'No telemetry'}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-sunset-500 mt-0.5 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-white">Phase 1 Foundation Active</h2>
            <p className="mt-1 text-sm text-slate-400 leading-relaxed">
              This workspace establishes the modular MERN + TypeScript foundation, environment
              validation, structured logging, centralized error handling, and live health
              diagnostics. Retirement assessment models and analysis rules are intentionally
              deferred to subsequent phases.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

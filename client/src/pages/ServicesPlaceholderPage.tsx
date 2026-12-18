import { Layers } from 'lucide-react';

export function ServicesPlaceholderPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Service Registry</h1>
        <p className="mt-1 text-sm text-slate-400">
          Declared service dependencies, observed API traffic, and monitoring coverage records
          will appear here once data models are added in the next phase.
        </p>
      </div>

      <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-10 text-center">
        <Layers className="mx-auto h-8 w-8 text-slate-500" />
        <h2 className="mt-3 text-sm font-medium text-slate-200">No service data loaded</h2>
        <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
          Phase 1 provides the application layout and API connectivity without retirement
          evaluation logic or mock assessment outcomes.
        </p>
      </div>
    </div>
  );
}

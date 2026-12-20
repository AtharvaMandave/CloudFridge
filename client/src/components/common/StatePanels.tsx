import type { ReactNode } from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';

export function LoadingState({ label = 'Loading data...' }: { label?: string }) {
  return (
    <div
      className="flex items-center justify-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/50 py-10 px-4 text-sm text-slate-300"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-4 w-4 animate-spin text-sunset-500" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({
  title = 'Failed to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200"
      role="alert"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-rose-400 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold text-rose-100">{title}</p>
            <p className="mt-0.5 text-rose-200/90">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-rose-500/40 bg-rose-950/80 px-3 py-1 text-xs font-medium text-rose-100 hover:bg-rose-900/60"
          >
            Retry
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-10 text-center">
      <Inbox className="mx-auto h-7 w-7 text-slate-500" />
      <h3 className="mt-3 text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto leading-relaxed">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

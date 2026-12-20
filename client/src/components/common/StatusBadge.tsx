import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import type {
  AssessmentStatus,
  OverallCoverageState,
  ServiceCriticality,
  ServiceStatus,
  TaskPriority,
  TaskStatus,
  TrafficImportStatus,
} from '../../types/api';

export function AssessmentStatusBadge({ status }: { status: AssessmentStatus }) {
  const config: Record<AssessmentStatus, { label: string; classes: string; icon: ReactNode }> = {
    BLOCKED: {
      label: 'BLOCKED',
      classes: 'border-rose-500/40 bg-rose-950/70 text-rose-200',
      icon: <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />,
    },
    INSUFFICIENT_EVIDENCE: {
      label: 'INSUFFICIENT_EVIDENCE',
      classes: 'border-amber-500/40 bg-amber-950/70 text-amber-200',
      icon: <HelpCircle className="h-3.5 w-3.5 text-amber-400" />,
    },
    ELIGIBLE_FOR_REVIEW: {
      label: 'ELIGIBLE_FOR_REVIEW',
      classes: 'border-emerald-500/40 bg-emerald-950/70 text-emerald-200',
      icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />,
    },
  };

  const item = config[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${item.classes}`}
    >
      {item.icon}
      <span>{item.label}</span>
    </span>
  );
}

export function CoverageBadge({ status }: { status: OverallCoverageState }) {
  const styles: Record<OverallCoverageState, string> = {
    complete: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
    partial: 'border-amber-500/40 bg-amber-950/60 text-amber-200',
    missing: 'border-rose-500/40 bg-rose-950/60 text-rose-200',
    outdated: 'border-orange-500/40 bg-orange-950/60 text-orange-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium uppercase ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function ServiceStatusBadge({ status }: { status: ServiceStatus }) {
  const styles: Record<ServiceStatus, string> = {
    active: 'border-sky-500/40 bg-sky-950/60 text-sky-200',
    deprecated: 'border-amber-500/40 bg-amber-950/60 text-amber-200',
    review: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
    retired: 'border-slate-600 bg-slate-800/80 text-slate-300',
    archived: 'border-slate-700 bg-slate-900 text-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function CriticalityBadge({ criticality }: { criticality: ServiceCriticality }) {
  const styles: Record<ServiceCriticality, string> = {
    critical: 'border-rose-500/40 bg-rose-950/60 text-rose-200',
    high: 'border-orange-500/40 bg-orange-950/60 text-orange-200',
    medium: 'border-slate-600 bg-slate-800 text-slate-200',
    low: 'border-slate-700 bg-slate-900 text-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${styles[criticality]}`}
    >
      {criticality}
    </span>
  );
}

export function ImportStatusBadge({ status }: { status: TrafficImportStatus }) {
  const styles: Record<TrafficImportStatus, string> = {
    succeeded: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
    partial: 'border-amber-500/40 bg-amber-950/60 text-amber-200',
    failed: 'border-rose-500/40 bg-rose-950/60 text-rose-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium uppercase ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const styles: Record<TaskStatus, string> = {
    pending: 'border-slate-600 bg-slate-800 text-slate-200',
    in_progress: 'border-sky-500/40 bg-sky-950/60 text-sky-200',
    completed: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
  };
  const label = status === 'in_progress' ? 'In Progress' : status;
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${styles[status]}`}
    >
      {label}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const styles: Record<TaskPriority, string> = {
    high: 'border-rose-500/40 bg-rose-950/60 text-rose-200',
    medium: 'border-amber-500/40 bg-amber-950/60 text-amber-200',
    low: 'border-slate-700 bg-slate-900 text-slate-300',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${styles[priority]}`}
    >
      {priority === 'high' ? <AlertTriangle className="h-3 w-3 text-rose-400" /> : null}
      {priority}
    </span>
  );
}

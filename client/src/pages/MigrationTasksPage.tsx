import { useState } from 'react';
import { CheckSquare, Plus, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/StatePanels';
import {
  AssessmentStatusBadge,
  PriorityBadge,
  TaskStatusBadge,
} from '../components/common/StatusBadge';
import {
  useAssessmentsQuery,
  useCreateMigrationTaskMutation,
  useCreateTasksFromAssessmentMutation,
  useDeleteMigrationTaskMutation,
  useMigrationTasksQuery,
  useServicesQuery,
  useUpdateMigrationTaskMutation,
} from '../hooks/useSunsetOpsQueries';
import { useWorkspace } from '../hooks/useWorkspace';
import { extractApiErrorMessage } from '../lib/sunsetopsApi';
import type { MigrationTaskRecord, TaskPriority, TaskStatus } from '../types/api';

export function MigrationTasksPage() {
  const { selectedProject, selectedEnvironment } = useWorkspace();
  const [statusFilter, setStatusFilter] = useState<TaskStatus | ''>('');
  const [serviceId, setServiceId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<MigrationTaskRecord | null>(null);

  const { data: services = [] } = useServicesQuery();
  const assessmentsQuery = useAssessmentsQuery({
    ...(selectedProject ? { project: selectedProject } : {}),
    ...(selectedEnvironment ? { environment: selectedEnvironment } : {}),
    limit: 25,
  });

  const tasksQuery = useMigrationTasksQuery({
    ...(selectedProject ? { project: selectedProject } : {}),
    ...(selectedEnvironment ? { environment: selectedEnvironment } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  const createMut = useCreateMigrationTaskMutation();
  const generateFromAssessmentMut = useCreateTasksFromAssessmentMutation();
  const updateMut = useUpdateMigrationTaskMutation();
  const deleteMut = useDeleteMigrationTaskMutation();

  const effectiveServiceId = serviceId || services[0]?.serviceId || '';
  const effectiveAssessmentId =
    selectedAssessmentId || assessmentsQuery.data?.[0]?.assessmentId || '';

  const tasks = tasksQuery.data?.tasks ?? [];
  const outstandingBlockersByService = tasksQuery.data?.outstandingBlockersByService ?? {};
  const blockerEntries = Object.values(outstandingBlockersByService).filter(
    (entry) => entry.blockers.length > 0 || entry.coverageLimitations.length > 0,
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveServiceId || !title.trim()) return;
    await createMut.mutateAsync({
      serviceId: effectiveServiceId,
      project: selectedProject || 'default',
      environment: selectedEnvironment || 'production',
      title: title.trim(),
      priority,
    });
    setTitle('');
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Migration Tasks</h1>
          <p className="mt-1 text-sm text-slate-400">
            Convert assessment findings into prioritized migration tasks and track execution state.
          </p>
        </div>

        <div>
          <label htmlFor="tasks-status-filter" className="sr-only">
            Filter tasks by status
          </label>
          <select
            id="tasks-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as TaskStatus | '')}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </section>

      <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200">
        <ShieldAlert className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
        <span>
          Completing migration tasks tracks remediation progress only and <strong>never</strong>{' '}
          changes retirement eligibility automatically. Update actual dependencies, collect fresh
          telemetry, and run a new assessment to re-evaluate eligibility.
        </span>
      </div>

      {/* Generate from Assessment */}
      {assessmentsQuery.data && assessmentsQuery.data.length > 0 ? (
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1">
            <label htmlFor="gen-assessment-select" className="block text-xs text-slate-400 mb-1">
              Generate Tasks from Assessment Findings (duplicates prevented automatically)
            </label>
            <select
              id="gen-assessment-select"
              value={effectiveAssessmentId}
              onChange={(e) => setSelectedAssessmentId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {assessmentsQuery.data.map((a) => (
                <option key={a.assessmentId} value={a.assessmentId}>
                  {a.service.serviceId} · {a.status} · {new Date(a.assessedAt).toLocaleString()}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={!effectiveAssessmentId || generateFromAssessmentMut.isPending}
            onClick={() => void generateFromAssessmentMut.mutateAsync(effectiveAssessmentId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sunset-500/40 bg-sunset-500/15 px-3.5 py-2 text-xs font-medium text-sunset-100 hover:bg-sunset-500/25 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-sunset-500" />
            <span>
              {generateFromAssessmentMut.isPending ? 'Generating...' : 'Generate from Assessment'}
            </span>
          </button>
        </section>
      ) : null}

      {generateFromAssessmentMut.isSuccess ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
          Created {generateFromAssessmentMut.data.createdCount} task(s); skipped{' '}
          {generateFromAssessmentMut.data.skippedDuplicateCount} duplicate(s).
        </div>
      ) : null}

      {/* Outstanding Blockers Summary */}
      {blockerEntries.length > 0 ? (
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white">Outstanding Blockers by Service</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {blockerEntries.map((entry) => (
              <div
                key={entry.serviceId}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-white">{entry.serviceId}</span>
                  <AssessmentStatusBadge status={entry.latestStatus} />
                </div>
                {entry.blockers.length > 0 ? (
                  <ul className="space-y-1 text-rose-200/90 list-disc pl-4">
                    {entry.blockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                ) : null}
                {entry.coverageLimitations.length > 0 ? (
                  <ul className="space-y-1 text-amber-200/90 list-disc pl-4">
                    {entry.coverageLimitations.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <form
        onSubmit={(e) => void handleCreate(e)}
        className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label htmlFor="task-service" className="block text-xs text-slate-400 mb-1">
            Service
          </label>
          <select
            id="task-service"
            value={effectiveServiceId}
            onChange={(e) => setServiceId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            {services.length === 0 ? <option value="">No services registered</option> : null}
            {services.map((s) => (
              <option key={s.serviceId} value={s.serviceId}>
                {s.serviceId}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="task-title" className="block text-xs text-slate-400 mb-1">
            Action Description
          </label>
          <input
            id="task-title"
            type="text"
            required
            placeholder="Migrate orders-service off legacy-tax-v1"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sunset-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="task-priority" className="block text-xs text-slate-400 mb-1">
            Priority
          </label>
          <select
            id="task-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={!effectiveServiceId || !title.trim() || createMut.isPending}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sunset-600 px-4 py-2 text-sm font-medium text-white hover:bg-sunset-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span>Add Task</span>
        </button>
      </form>

      {tasksQuery.isLoading ? <LoadingState label="Loading migration tasks..." /> : null}
      {tasksQuery.isError ? (
        <ErrorBanner message={extractApiErrorMessage(tasksQuery.error)} />
      ) : null}

      {!tasksQuery.isLoading && tasks.length === 0 ? (
        <EmptyState
          title="No migration tasks found"
          description="Generate tasks from a Retirement Assessment or create a manual task above."
        />
      ) : null}

      {tasks.length > 0 ? (
        <div className="space-y-3">
          {tasks.map((task) => (
            <div
              key={task.taskId}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <CheckSquare
                    className={`h-4 w-4 ${
                      task.status === 'completed' ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="font-mono text-xs text-sunset-300">{task.serviceId}</span>
                  <PriorityBadge priority={task.priority} />
                  <TaskStatusBadge status={task.status} />
                  <span className="text-[11px] text-slate-500 capitalize">({task.source})</span>
                  {task.assessmentId ? (
                    <span className="font-mono text-[10px] text-slate-400">
                      assessment: {task.assessmentId.slice(0, 8)}...
                    </span>
                  ) : null}
                </div>
                <p
                  className={`text-sm font-medium ${
                    task.status === 'completed' ? 'line-through text-slate-400' : 'text-white'
                  }`}
                >
                  {task.title}
                </p>
                {task.description ? (
                  <p className="text-xs text-slate-400">{task.description}</p>
                ) : null}
                {task.completedAt ? (
                  <p className="text-[11px] text-emerald-300">
                    Completed at: {new Date(task.completedAt).toLocaleString()}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor={`task-status-${task.taskId}`} className="sr-only">
                  Status for {task.title}
                </label>
                <select
                  id={`task-status-${task.taskId}`}
                  value={task.status}
                  onChange={(e) =>
                    void updateMut.mutateAsync({
                      taskId: task.taskId,
                      payload: { status: e.target.value as TaskStatus },
                    })
                  }
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(task)}
                  className="rounded-md border border-slate-700 bg-slate-950 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                  aria-label={`Delete task ${task.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Migration Task"
        description={
          deleteTarget
            ? `Delete task "${deleteTarget.title}" for service "${deleteTarget.serviceId}"?`
            : ''
        }
        confirmLabel="Delete Task"
        isBusy={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteMut.mutateAsync(deleteTarget.taskId);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

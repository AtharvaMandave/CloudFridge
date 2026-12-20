import crypto from 'node:crypto';
import type { AssessmentSnapshotPayload } from '../analysis/assessmentEngine';
import { AppError } from '../errors/AppError';
import {
  EvaluationSnapshot,
  MigrationTask,
  type TaskPriority,
  type TaskSource,
  type TaskStatus,
} from '../models';
import type {
  CreateMigrationTaskInput,
  ListMigrationTasksQueryInput,
  UpdateMigrationTaskInput,
} from '../validation';

export interface MigrationTaskDTO {
  taskId: string;
  serviceId: string;
  assessmentId?: string;
  project: string;
  environment: string;
  title: string;
  description?: string;
  priority: TaskPriority;
  status: TaskStatus;
  source: TaskSource;
  outstandingBlockers: string[];
  completedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface OutstandingBlockerSummary {
  serviceId: string;
  latestAssessmentId: string;
  latestStatus: AssessmentSnapshotPayload['status'];
  blockers: string[];
  coverageLimitations: string[];
}

export interface TaskDataStore {
  listTasks(query: ListMigrationTasksQueryInput): Promise<MigrationTaskDTO[]>;
  findTaskById(taskId: string): Promise<MigrationTaskDTO | null>;
  findTasksForServiceOrAssessment(
    serviceId: string,
    assessmentId: string,
  ): Promise<MigrationTaskDTO[]>;
  createTask(task: Omit<MigrationTaskDTO, 'createdAt' | 'updatedAt'>): Promise<MigrationTaskDTO>;
  createManyTasks(tasks: Array<Omit<MigrationTaskDTO, 'createdAt' | 'updatedAt'>>): Promise<void>;
  updateTask(
    taskId: string,
    patch: Partial<{
      title: string;
      description: string;
      priority: TaskPriority;
      status: TaskStatus;
      completedAt: Date | null;
    }>,
  ): Promise<MigrationTaskDTO | null>;
  deleteTask(taskId: string): Promise<MigrationTaskDTO | null>;
  findAssessmentSnapshotById(assessmentId: string): Promise<AssessmentSnapshotPayload | null>;
  findLatestSnapshotsForServices(
    serviceIds: string[],
  ): Promise<Map<string, AssessmentSnapshotPayload>>;
}

function normalizeTaskDoc(doc: {
  taskId: string;
  serviceId: string;
  assessmentId?: string | null;
  project?: string | null;
  environment?: string | null;
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  source: TaskSource;
  outstandingBlockers?: string[];
  completedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}): MigrationTaskDTO {
  return {
    taskId: doc.taskId,
    serviceId: doc.serviceId,
    ...(doc.assessmentId ? { assessmentId: doc.assessmentId } : {}),
    project: doc.project ?? 'default',
    environment: doc.environment ?? 'production',
    title: doc.title,
    ...(doc.description ? { description: doc.description } : {}),
    priority: doc.priority,
    status: doc.status,
    source: doc.source,
    outstandingBlockers: doc.outstandingBlockers ?? [],
    completedAt: doc.completedAt ? new Date(doc.completedAt) : null,
    ...(doc.createdAt ? { createdAt: new Date(doc.createdAt) } : {}),
    ...(doc.updatedAt ? { updatedAt: new Date(doc.updatedAt) } : {}),
  };
}

export const mongooseTaskDataStore: TaskDataStore = {
  async listTasks(query) {
    const filter: Record<string, unknown> = {};
    if (query.serviceId) filter.serviceId = query.serviceId;
    if (query.project) filter.project = query.project;
    if (query.environment) filter.environment = query.environment;
    if (query.status) filter.status = query.status;

    const docs = await MigrationTask.find(filter).sort({ createdAt: -1 }).lean();
    return docs.map(normalizeTaskDoc);
  },

  async findTaskById(taskId) {
    const doc = await MigrationTask.findOne({ taskId }).lean();
    return doc ? normalizeTaskDoc(doc) : null;
  },

  async findTasksForServiceOrAssessment(serviceId, assessmentId) {
    const docs = await MigrationTask.find({
      $or: [{ assessmentId }, { serviceId }],
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(normalizeTaskDoc);
  },

  async createTask(task) {
    const created = await MigrationTask.create(task);
    return normalizeTaskDoc(created.toObject());
  },

  async createManyTasks(tasks) {
    if (tasks.length === 0) return;
    await MigrationTask.insertMany(tasks, { ordered: false });
  },

  async updateTask(taskId, patch) {
    const updated = await MigrationTask.findOneAndUpdate(
      { taskId },
      { $set: patch },
      { new: true, runValidators: true },
    ).lean();
    return updated ? normalizeTaskDoc(updated) : null;
  },

  async deleteTask(taskId) {
    const deleted = await MigrationTask.findOneAndDelete({ taskId }).lean();
    return deleted ? normalizeTaskDoc(deleted) : null;
  },

  async findAssessmentSnapshotById(assessmentId) {
    const doc = await EvaluationSnapshot.findOne({ assessmentId }).lean();
    if (!doc || !doc.snapshot) return null;
    return doc.snapshot as AssessmentSnapshotPayload;
  },

  async findLatestSnapshotsForServices(serviceIds) {
    const result = new Map<string, AssessmentSnapshotPayload>();
    if (serviceIds.length === 0) return result;

    const docs = await EvaluationSnapshot.aggregate<{
      _id: string;
      snapshot: AssessmentSnapshotPayload;
    }>([
      { $match: { serviceId: { $in: serviceIds } } },
      { $sort: { assessedAt: -1 } },
      { $group: { _id: '$serviceId', snapshot: { $first: '$snapshot' } } },
    ]);

    for (const row of docs) {
      if (row.snapshot) {
        result.set(row._id, row.snapshot);
      }
    }
    return result;
  },
};

export interface TaskService {
  listTasks(query: ListMigrationTasksQueryInput): Promise<{
    tasks: MigrationTaskDTO[];
    count: number;
    outstandingBlockersByService: Record<string, OutstandingBlockerSummary>;
  }>;
  createTask(input: CreateMigrationTaskInput): Promise<MigrationTaskDTO>;
  createTasksFromAssessment(assessmentId: string): Promise<{
    tasks: MigrationTaskDTO[];
    count: number;
    createdCount: number;
    skippedDuplicateCount: number;
  }>;
  updateTask(taskId: string, input: UpdateMigrationTaskInput): Promise<MigrationTaskDTO>;
  deleteTask(taskId: string): Promise<MigrationTaskDTO>;
}

/**
 * Creates the migration task management service.
 * Task completion records timestamps for tracking only and never modifies
 * assessment eligibility, dependencies, traffic, or monitoring coverage.
 */
export function createTaskService(
  store: TaskDataStore = mongooseTaskDataStore,
  getNow: () => Date = () => new Date(),
): TaskService {
  return {
    async listTasks(query) {
      const tasks = await store.listTasks(query);
      const serviceIds = Array.from(new Set(tasks.map((t) => t.serviceId)));
      const latestSnapshots = await store.findLatestSnapshotsForServices(serviceIds);

      const outstandingBlockersByService: Record<string, OutstandingBlockerSummary> = {};
      for (const [serviceId, snapshot] of latestSnapshots.entries()) {
        outstandingBlockersByService[serviceId] = {
          serviceId,
          latestAssessmentId: snapshot.assessmentId,
          latestStatus: snapshot.status,
          blockers: snapshot.blockingConditions.map((b) => b.description),
          coverageLimitations: snapshot.coverageLimitations.map((l) => l.message),
        };
      }

      return {
        tasks,
        count: tasks.length,
        outstandingBlockersByService,
      };
    },

    async createTask(input) {
      return store.createTask({
        taskId: crypto.randomUUID(),
        serviceId: input.serviceId,
        ...(input.assessmentId ? { assessmentId: input.assessmentId } : {}),
        project: input.project,
        environment: input.environment,
        title: input.title,
        ...(input.description ? { description: input.description } : {}),
        priority: input.priority,
        status: input.status,
        source: input.source,
        outstandingBlockers: [],
        completedAt: input.status === 'completed' ? getNow() : null,
      });
    },

    async createTasksFromAssessment(assessmentId) {
      const snapshot = await store.findAssessmentSnapshotById(assessmentId);
      if (!snapshot) {
        throw AppError.notFound(`Assessment "${assessmentId}" was not found`);
      }

      const priority: TaskPriority =
        snapshot.status === 'BLOCKED'
          ? 'high'
          : snapshot.status === 'INSUFFICIENT_EVIDENCE'
            ? 'medium'
            : 'low';

      const outstandingBlockers = [
        ...snapshot.blockingConditions.map((b) => b.description),
        ...snapshot.coverageLimitations.map((l) => l.message),
      ];

      const existing = await store.findTasksForServiceOrAssessment(
        snapshot.service.serviceId,
        assessmentId,
      );

      // Deduplicate against tasks already generated for this assessment AND
      // open (non-completed) tasks with the same normalized title for this service.
      const existingKeys = new Set(
        existing
          .filter((t) => t.assessmentId === assessmentId || t.status !== 'completed')
          .map((t) => t.title.trim().toLowerCase()),
      );

      const newTasks: Array<Omit<MigrationTaskDTO, 'createdAt' | 'updatedAt'>> = [];
      let skippedDuplicateCount = 0;

      for (const action of snapshot.suggestedNextActions) {
        const normalizedTitle = action.trim().toLowerCase();
        if (existingKeys.has(normalizedTitle)) {
          skippedDuplicateCount += 1;
          continue;
        }
        existingKeys.add(normalizedTitle);
        newTasks.push({
          taskId: crypto.randomUUID(),
          serviceId: snapshot.service.serviceId,
          assessmentId: snapshot.assessmentId,
          project: snapshot.project ?? 'default',
          environment: snapshot.environment,
          title: action,
          description: `Generated from ${snapshot.status} assessment (${snapshot.assessmentId})`,
          priority,
          status: 'pending',
          source: 'recommendation',
          outstandingBlockers,
          completedAt: null,
        });
      }

      if (newTasks.length > 0) {
        await store.createManyTasks(newTasks);
      }

      const linkedTasks = (
        await store.findTasksForServiceOrAssessment(snapshot.service.serviceId, assessmentId)
      ).filter((t) => t.assessmentId === assessmentId);

      return {
        tasks: linkedTasks,
        count: linkedTasks.length,
        createdCount: newTasks.length,
        skippedDuplicateCount,
      };
    },

    async updateTask(taskId, input) {
      const existing = await store.findTaskById(taskId);
      if (!existing) {
        throw AppError.notFound(`Migration task "${taskId}" was not found`);
      }

      const patch: Partial<{
        title: string;
        description: string;
        priority: TaskPriority;
        status: TaskStatus;
        completedAt: Date | null;
      }> = { ...input };

      if (input.status === 'completed') {
        patch.completedAt = existing.completedAt ?? getNow();
      } else if (input.status === 'pending' || input.status === 'in_progress') {
        patch.completedAt = null;
      }

      const updated = await store.updateTask(taskId, patch);
      if (!updated) {
        throw AppError.notFound(`Migration task "${taskId}" was not found`);
      }
      return updated;
    },

    async deleteTask(taskId) {
      const deleted = await store.deleteTask(taskId);
      if (!deleted) {
        throw AppError.notFound(`Migration task "${taskId}" was not found`);
      }
      return deleted;
    },
  };
}

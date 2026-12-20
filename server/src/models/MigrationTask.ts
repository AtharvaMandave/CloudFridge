import crypto from 'node:crypto';
import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_SOURCES = ['recommendation', 'manual'] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

const MigrationTaskSchema = new Schema(
  {
    taskId: {
      type: String,
      required: true,
      trim: true,
      default: () => crypto.randomUUID(),
    },
    serviceId: { type: String, required: true, trim: true },
    assessmentId: { type: String, trim: true },
    project: { type: String, trim: true, default: 'default' },
    environment: { type: String, trim: true, default: 'production' },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: 'medium',
      required: true,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'pending',
      required: true,
    },
    source: {
      type: String,
      enum: TASK_SOURCES,
      default: 'manual',
      required: true,
    },
    outstandingBlockers: { type: [String], default: [], required: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

MigrationTaskSchema.index({ taskId: 1 }, { unique: true });
MigrationTaskSchema.index({ serviceId: 1, status: 1 });
MigrationTaskSchema.index({ project: 1, environment: 1, createdAt: -1 });
MigrationTaskSchema.index(
  { assessmentId: 1, title: 1 },
  { unique: true, partialFilterExpression: { assessmentId: { $type: 'string' } } },
);

export type MigrationTaskDocument = InferSchemaType<typeof MigrationTaskSchema>;

export const MigrationTask: Model<MigrationTaskDocument> =
  mongoose.models.MigrationTask ??
  mongoose.model<MigrationTaskDocument>('MigrationTask', MigrationTaskSchema);

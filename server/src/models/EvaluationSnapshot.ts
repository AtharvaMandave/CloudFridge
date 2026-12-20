import crypto from 'node:crypto';
import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';
import { ASSESSMENT_STATUSES } from '../analysis/assessmentEngine';

export const EVALUATION_VERDICTS = [
  'blocked',
  'insufficient_evidence',
  'eligible_for_review',
] as const;
export type EvaluationVerdict = (typeof EVALUATION_VERDICTS)[number];

const EvaluationEvidenceSchema = new Schema(
  {
    declaredDependencyCount: { type: Number, required: true, min: 0 },
    observedRequestCount: { type: Number, required: true, min: 0 },
    unknownConsumerCount: { type: Number, required: true, min: 0 },
    requiredCoverageComplete: { type: Boolean, required: true },
    missingCoverageSources: { type: [String], default: [], required: true },
  },
  { _id: false },
);

const EvaluationSnapshotSchema = new Schema(
  {
    assessmentId: {
      type: String,
      required: true,
      trim: true,
      immutable: true,
      default: () => crypto.randomUUID(),
    },
    serviceId: { type: String, required: true, trim: true, immutable: true },
    assessedAt: { type: Date, required: true, default: Date.now, immutable: true },
    evaluatedAt: { type: Date, required: true, default: Date.now, immutable: true },
    status: {
      type: String,
      enum: ASSESSMENT_STATUSES,
      immutable: true,
    },
    verdict: {
      type: String,
      enum: EVALUATION_VERDICTS,
      required: true,
      immutable: true,
    },
    project: { type: String, trim: true, default: null, immutable: true },
    environment: { type: String, trim: true, default: 'production', immutable: true },
    advisoryOnly: { type: Boolean, required: true, default: true, immutable: true },
    requiresHumanReview: { type: Boolean, required: true, default: true, immutable: true },
    automaticShutdownAllowed: { type: Boolean, required: true, default: false, immutable: true },
    summary: { type: String, required: true, trim: true, immutable: true },
    reasons: { type: [String], default: [], required: true, immutable: true },
    evidence: { type: EvaluationEvidenceSchema, required: true, immutable: true },
    snapshot: { type: Schema.Types.Mixed, immutable: true },
    ruleVersion: { type: String, required: true, trim: true, default: '1.0.0', immutable: true },
  },
  { timestamps: true },
);

EvaluationSnapshotSchema.index({ assessmentId: 1 }, { unique: true });
EvaluationSnapshotSchema.index({ serviceId: 1, evaluatedAt: -1 });
EvaluationSnapshotSchema.index({ serviceId: 1, environment: 1, assessedAt: -1 });
EvaluationSnapshotSchema.index({ verdict: 1 });
EvaluationSnapshotSchema.index({ status: 1, assessedAt: -1 });

// Enforce immutability at the persistence layer: historical snapshots can never be updated.
EvaluationSnapshotSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'],
  function rejectSnapshotMutation(next) {
    next(new Error('Assessment snapshots are immutable and cannot be modified'));
  },
);

export type EvaluationSnapshotDocument = InferSchemaType<typeof EvaluationSnapshotSchema>;

export const EvaluationSnapshot: Model<EvaluationSnapshotDocument> =
  mongoose.models.EvaluationSnapshot ??
  mongoose.model<EvaluationSnapshotDocument>('EvaluationSnapshot', EvaluationSnapshotSchema);

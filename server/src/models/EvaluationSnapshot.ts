import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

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
    serviceId: { type: String, required: true, trim: true },
    evaluatedAt: { type: Date, required: true, default: Date.now },
    verdict: {
      type: String,
      enum: EVALUATION_VERDICTS,
      required: true,
    },
    advisoryOnly: { type: Boolean, required: true, default: true, immutable: true },
    requiresHumanReview: { type: Boolean, required: true, default: true, immutable: true },
    summary: { type: String, required: true, trim: true },
    reasons: { type: [String], default: [], required: true },
    evidence: { type: EvaluationEvidenceSchema, required: true },
    ruleVersion: { type: String, required: true, trim: true, default: '1.0.0' },
  },
  { timestamps: true },
);

EvaluationSnapshotSchema.index({ serviceId: 1, evaluatedAt: -1 });
EvaluationSnapshotSchema.index({ verdict: 1 });

export type EvaluationSnapshotDocument = InferSchemaType<typeof EvaluationSnapshotSchema>;

export const EvaluationSnapshot: Model<EvaluationSnapshotDocument> =
  mongoose.models.EvaluationSnapshot ??
  mongoose.model<EvaluationSnapshotDocument>('EvaluationSnapshot', EvaluationSnapshotSchema);

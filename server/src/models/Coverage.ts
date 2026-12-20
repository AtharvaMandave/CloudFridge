import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const COVERAGE_STATUSES = ['complete', 'partial', 'missing'] as const;
export type CoverageStatus = (typeof COVERAGE_STATUSES)[number];

const CoverageSchema = new Schema(
  {
    project: { type: String, trim: true, default: 'default' },
    environment: { type: String, trim: true, default: 'production' },
    importId: { type: String, trim: true },
    serviceId: { type: String, required: true, trim: true },
    source: { type: String, required: true, trim: true },
    coveragePercent: { type: Number, required: true, min: 0, max: 100 },
    required: { type: Boolean, default: true, required: true },
    windowStart: { type: Date, required: true },
    windowEnd: { type: Date, required: true },
    lastReportedAt: { type: Date, required: true },
    status: {
      type: String,
      enum: COVERAGE_STATUSES,
      required: true,
    },
    declaredBySource: { type: Boolean, default: true, required: true },
    evidenceNote: {
      type: String,
      trim: true,
      default:
        'Declared by monitoring source; accuracy depends on source instrumentation and export completeness.',
    },
  },
  { timestamps: true },
);

CoverageSchema.index({ serviceId: 1, source: 1, windowEnd: -1 });
CoverageSchema.index({ serviceId: 1, required: 1 });
CoverageSchema.index({ project: 1, environment: 1, serviceId: 1, windowStart: 1, windowEnd: 1 });

export type CoverageDocument = InferSchemaType<typeof CoverageSchema>;

export const Coverage: Model<CoverageDocument> =
  mongoose.models.Coverage ?? mongoose.model<CoverageDocument>('Coverage', CoverageSchema);

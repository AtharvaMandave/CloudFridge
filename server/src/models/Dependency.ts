import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const DEPENDENCY_TYPES = ['runtime', 'build', 'data', 'messaging'] as const;
export type DependencyType = (typeof DEPENDENCY_TYPES)[number];

const DependencySchema = new Schema(
  {
    serviceId: { type: String, required: true, trim: true },
    dependencyId: { type: String, required: true, trim: true },
    dependencyType: {
      type: String,
      enum: DEPENDENCY_TYPES,
      default: 'runtime',
      required: true,
    },
    declaredBy: { type: String, trim: true },
    notes: { type: String, trim: true },
  },
  { timestamps: true },
);

DependencySchema.index({ serviceId: 1, dependencyId: 1 }, { unique: true });
DependencySchema.index({ dependencyId: 1 });

export type DependencyDocument = InferSchemaType<typeof DependencySchema>;

export const Dependency: Model<DependencyDocument> =
  mongoose.models.Dependency ?? mongoose.model<DependencyDocument>('Dependency', DependencySchema);

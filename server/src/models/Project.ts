import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const ProjectSchema = new Schema(
  {
    projectId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    environments: {
      type: [String],
      default: ['production', 'staging'],
      required: true,
    },
    defaultEnvironment: { type: String, trim: true, default: 'production', required: true },
  },
  { timestamps: true },
);

ProjectSchema.index({ projectId: 1 }, { unique: true });

export type ProjectDocument = InferSchemaType<typeof ProjectSchema>;

export const Project: Model<ProjectDocument> =
  mongoose.models.Project ?? mongoose.model<ProjectDocument>('Project', ProjectSchema);

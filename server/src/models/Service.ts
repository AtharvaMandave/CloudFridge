import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const SERVICE_STATUSES = ['active', 'deprecated', 'review', 'retired', 'archived'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const SERVICE_CRITICALITIES = ['low', 'medium', 'high', 'critical'] as const;
export type ServiceCriticality = (typeof SERVICE_CRITICALITIES)[number];

const ServiceSchema = new Schema(
  {
    serviceId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    project: { type: String, trim: true, default: 'default' },
    owner: { type: String, trim: true },
    version: { type: String, trim: true, default: '1.0.0' },
    criticality: {
      type: String,
      enum: SERVICE_CRITICALITIES,
      default: 'medium',
      required: true,
    },
    environment: { type: String, trim: true, default: 'production' },
    status: {
      type: String,
      enum: SERVICE_STATUSES,
      default: 'active',
      required: true,
    },
  },
  { timestamps: true },
);

ServiceSchema.index({ serviceId: 1 }, { unique: true });
ServiceSchema.index({ status: 1 });
ServiceSchema.index({ project: 1, environment: 1 });

export type ServiceDocument = InferSchemaType<typeof ServiceSchema>;

export const Service: Model<ServiceDocument> =
  mongoose.models.Service ?? mongoose.model<ServiceDocument>('Service', ServiceSchema);

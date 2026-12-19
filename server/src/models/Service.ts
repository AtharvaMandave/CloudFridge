import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const SERVICE_STATUSES = ['active', 'deprecated', 'review', 'retired'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

const ServiceSchema = new Schema(
  {
    serviceId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    owner: { type: String, trim: true },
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

export type ServiceDocument = InferSchemaType<typeof ServiceSchema>;

export const Service: Model<ServiceDocument> =
  mongoose.models.Service ?? mongoose.model<ServiceDocument>('Service', ServiceSchema);

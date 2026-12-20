import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

const TrafficLogSchema = new Schema(
  {
    project: { type: String, trim: true, default: 'default' },
    environment: { type: String, trim: true, default: 'production' },
    requestId: { type: String, trim: true },
    importId: { type: String, trim: true },
    serviceId: { type: String, required: true, trim: true },
    timestamp: { type: Date, required: true },
    requestCount: { type: Number, required: true, min: 0 },
    source: { type: String, required: true, trim: true },
    consumerId: { type: String, trim: true, default: null },
    method: { type: String, enum: HTTP_METHODS, trim: true },
    endpoint: { type: String, trim: true },
    statusCode: { type: Number, min: 100, max: 599 },
    errorCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

TrafficLogSchema.index({ serviceId: 1, timestamp: -1 });
TrafficLogSchema.index({ serviceId: 1, consumerId: 1 });
TrafficLogSchema.index({ project: 1, environment: 1, serviceId: 1, timestamp: -1 });
TrafficLogSchema.index(
  { project: 1, environment: 1, requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } },
);

export type TrafficLogDocument = InferSchemaType<typeof TrafficLogSchema>;

export const TrafficLog: Model<TrafficLogDocument> =
  mongoose.models.TrafficLog ?? mongoose.model<TrafficLogDocument>('TrafficLog', TrafficLogSchema);

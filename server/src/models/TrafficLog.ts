import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const TrafficLogSchema = new Schema(
  {
    serviceId: { type: String, required: true, trim: true },
    timestamp: { type: Date, required: true },
    requestCount: { type: Number, required: true, min: 0 },
    source: { type: String, required: true, trim: true },
    consumerId: { type: String, trim: true, default: null },
    endpoint: { type: String, trim: true },
    errorCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

TrafficLogSchema.index({ serviceId: 1, timestamp: -1 });
TrafficLogSchema.index({ serviceId: 1, consumerId: 1 });

export type TrafficLogDocument = InferSchemaType<typeof TrafficLogSchema>;

export const TrafficLog: Model<TrafficLogDocument> =
  mongoose.models.TrafficLog ?? mongoose.model<TrafficLogDocument>('TrafficLog', TrafficLogSchema);

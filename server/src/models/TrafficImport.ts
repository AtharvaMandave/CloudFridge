import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

export const TRAFFIC_IMPORT_STATUSES = ['succeeded', 'partial', 'failed'] as const;
export type TrafficImportStatus = (typeof TRAFFIC_IMPORT_STATUSES)[number];

const ImportRecordErrorSchema = new Schema(
  {
    index: { type: Number, required: true, min: 0 },
    requestId: { type: String, trim: true },
    code: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const TrafficImportSchema = new Schema(
  {
    importId: { type: String, required: true, trim: true },
    project: { type: String, required: true, trim: true },
    environment: { type: String, required: true, trim: true },
    monitoringSource: { type: String, required: true, trim: true },
    observationStart: { type: Date, required: true },
    observationEnd: { type: Date, required: true },
    coveredServiceIds: { type: [String], default: [], required: true },
    coverageCompleteDeclared: { type: Boolean, required: true },
    coverageEstablished: { type: Boolean, required: true, default: false },
    status: {
      type: String,
      enum: TRAFFIC_IMPORT_STATUSES,
      required: true,
    },
    totalRecords: { type: Number, required: true, min: 0 },
    insertedCount: { type: Number, required: true, min: 0 },
    duplicateCount: { type: Number, required: true, min: 0 },
    rejectedCount: { type: Number, required: true, min: 0 },
    errors: { type: [ImportRecordErrorSchema], default: [], required: true },
  },
  { timestamps: true, suppressReservedKeysWarning: true },
);

TrafficImportSchema.index({ importId: 1 }, { unique: true });
TrafficImportSchema.index({ project: 1, environment: 1, createdAt: -1 });
TrafficImportSchema.index({ status: 1, createdAt: -1 });

export type TrafficImportDocument = InferSchemaType<typeof TrafficImportSchema>;

export const TrafficImport: Model<TrafficImportDocument> =
  mongoose.models.TrafficImport ??
  mongoose.model<TrafficImportDocument>('TrafficImport', TrafficImportSchema);

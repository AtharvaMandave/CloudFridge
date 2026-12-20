import type { HttpMethod, TrafficImportStatus } from '../models';
import {
  trafficRequestRecordSchema,
  type TrafficImportEnvelopeInput,
  type TrafficRequestRecordInput,
} from '../validation';

export interface ExistingTrafficFingerprint {
  requestId: string;
  timestamp: Date;
  sourceServiceId: string;
  targetServiceId: string;
  method?: HttpMethod | string | null;
  endpoint?: string | null;
  statusCode?: number | null;
}

export interface ImportValidationErrorDetail {
  index: number;
  requestId?: string;
  code: 'INVALID_RECORD' | 'OUTSIDE_OBSERVATION_WINDOW' | 'CONFLICTING_DUPLICATE_REQUEST_ID';
  message: string;
}

export interface ValidatedImportEvaluation {
  status: TrafficImportStatus;
  coverageEstablished: boolean;
  totalRecords: number;
  acceptedRecords: TrafficRequestRecordInput[];
  duplicateCount: number;
  rejectedCount: number;
  errors: ImportValidationErrorDetail[];
}

function normalizeRecordComparable(record: {
  timestamp: Date;
  sourceServiceId: string;
  targetServiceId: string;
  method?: string | null;
  endpoint?: string | null;
  statusCode?: number | null;
}) {
  return {
    timestampMs: record.timestamp.getTime(),
    sourceServiceId: record.sourceServiceId.trim(),
    targetServiceId: record.targetServiceId.trim(),
    method: (record.method ?? '').toUpperCase(),
    endpoint: (record.endpoint ?? '').trim(),
    statusCode: record.statusCode ?? null,
  };
}

function findConflictingFields(
  incoming: TrafficRequestRecordInput,
  existing: ExistingTrafficFingerprint,
): string[] {
  const a = normalizeRecordComparable(incoming);
  const b = normalizeRecordComparable(existing);
  const diffs: string[] = [];

  if (a.timestampMs !== b.timestampMs) diffs.push('timestamp');
  if (a.sourceServiceId !== b.sourceServiceId) diffs.push('sourceServiceId');
  if (a.targetServiceId !== b.targetServiceId) diffs.push('targetServiceId');
  if (a.method !== b.method) diffs.push('method');
  if (a.endpoint !== b.endpoint) diffs.push('endpoint');
  if (a.statusCode !== b.statusCode) diffs.push('statusCode');

  return diffs;
}

/**
 * Pure validation & deduplication evaluator for a parsed traffic import envelope.
 *
 * Guarantees:
 *   - Every record is validated independently against `trafficRequestRecordSchema`.
 *   - Record timestamps must fall within `[observationStart, observationEnd]`.
 *   - Exact duplicate `requestId` values (within the batch or already persisted) are skipped idempotently.
 *   - Conflicting duplicate `requestId` values (same ID, differing attributes) are rejected with diffs.
 *   - Complete monitoring coverage can ONLY be established when `status === 'succeeded'`
 *     and `envelope.coverageComplete === true`.
 */
export function evaluateTrafficImportRecords(
  envelope: TrafficImportEnvelopeInput,
  existingByRequestId: ReadonlyMap<string, ExistingTrafficFingerprint>,
): ValidatedImportEvaluation {
  const windowStartMs = envelope.observationStart.getTime();
  const windowEndMs = envelope.observationEnd.getTime();

  const seenInBatch = new Map<string, ExistingTrafficFingerprint>();
  const acceptedRecords: TrafficRequestRecordInput[] = [];
  const errors: ImportValidationErrorDetail[] = [];
  let duplicateCount = 0;

  for (let index = 0; index < envelope.records.length; index += 1) {
    const rawRecord = envelope.records[index];
    const parsed = trafficRequestRecordSchema.safeParse(rawRecord);

    if (!parsed.success) {
      const candidateRequestId =
        typeof rawRecord === 'object' &&
        rawRecord !== null &&
        'requestId' in rawRecord &&
        typeof (rawRecord as { requestId?: unknown }).requestId === 'string'
          ? (rawRecord as { requestId: string }).requestId.trim()
          : undefined;

      const issueSummary = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'record'}: ${issue.message}`)
        .join('; ');

      errors.push({
        index,
        ...(candidateRequestId ? { requestId: candidateRequestId } : {}),
        code: 'INVALID_RECORD',
        message: issueSummary,
      });
      continue;
    }

    const record = parsed.data;
    const recordMs = record.timestamp.getTime();

    if (recordMs < windowStartMs || recordMs > windowEndMs) {
      errors.push({
        index,
        requestId: record.requestId,
        code: 'OUTSIDE_OBSERVATION_WINDOW',
        message: `Record timestamp ${record.timestamp.toISOString()} is outside the declared observation window [${envelope.observationStart.toISOString()}, ${envelope.observationEnd.toISOString()}]`,
      });
      continue;
    }

    const existingPersisted = existingByRequestId.get(record.requestId);
    if (existingPersisted) {
      const diffs = findConflictingFields(record, existingPersisted);
      if (diffs.length === 0) {
        duplicateCount += 1;
      } else {
        errors.push({
          index,
          requestId: record.requestId,
          code: 'CONFLICTING_DUPLICATE_REQUEST_ID',
          message: `requestId "${record.requestId}" already exists in persistence with conflicting fields: ${diffs.join(', ')}`,
        });
      }
      continue;
    }

    const seenBatchRecord = seenInBatch.get(record.requestId);
    if (seenBatchRecord) {
      const diffs = findConflictingFields(record, seenBatchRecord);
      if (diffs.length === 0) {
        duplicateCount += 1;
      } else {
        errors.push({
          index,
          requestId: record.requestId,
          code: 'CONFLICTING_DUPLICATE_REQUEST_ID',
          message: `requestId "${record.requestId}" appears multiple times in this import with conflicting fields: ${diffs.join(', ')}`,
        });
      }
      continue;
    }

    seenInBatch.set(record.requestId, {
      requestId: record.requestId,
      timestamp: record.timestamp,
      sourceServiceId: record.sourceServiceId,
      targetServiceId: record.targetServiceId,
      method: record.method,
      endpoint: record.endpoint,
      statusCode: record.statusCode,
    });
    acceptedRecords.push(record);
  }

  const rejectedCount = errors.length;
  const totalRecords = envelope.records.length;

  let status: TrafficImportStatus = 'succeeded';
  if (rejectedCount > 0) {
    status = acceptedRecords.length > 0 || duplicateCount > 0 ? 'partial' : 'failed';
  }

  const coverageEstablished = status === 'succeeded' && envelope.coverageComplete === true;

  return {
    status,
    coverageEstablished,
    totalRecords,
    acceptedRecords,
    duplicateCount,
    rejectedCount,
    errors,
  };
}

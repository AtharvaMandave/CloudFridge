# Runtime Traffic Ingestion & Monitoring Coverage Analysis

This document explains the Phase 4 traffic import validation strategy, MongoDB analytics aggregation pipelines, consumer classification, and monitoring coverage evaluation.

## 1. JSON Traffic Import Validation Strategy

Implemented in [trafficImport.schema.ts](file:///d:/cloudfridge/server/src/validation/trafficImport.schema.ts) and [trafficImportValidation.ts](file:///d:/cloudfridge/server/src/analysis/trafficImportValidation.ts).

SunsetOps uses a **two-tier validation pipeline**:

1. **Tier 1 — Envelope & Upload Guardrails (Zod + Express)**
   - Express JSON body limit: `2mb` (`MAX_IMPORT_PAYLOAD_LIMIT`).
   - Record count limit: `5000` records per import (`MAX_IMPORT_RECORDS`).
   - Validates `project`, `environment`, `monitoringSource`, `observationStart`, `observationEnd` (`observationEnd > observationStart`), `coveredServiceIds` (non-empty deduplicated strings), and `coverageComplete` (`boolean`).
   - Envelope failures immediately return HTTP `400` (`VALIDATION_ERROR`) without modifying traffic or coverage collections.

2. **Tier 2 — Per-Record Validation, Window Enforcement & Conflict Detection**
   - Each record is validated individually against `trafficRequestRecordSchema` (`requestId`, ISO `timestamp`, `sourceServiceId`, `targetServiceId`, normalized HTTP `method`, `endpoint`, integer `statusCode` `100..599`).
   - Every record's `timestamp` must fall within `[observationStart, observationEnd]`; out-of-window records are rejected with `OUTSIDE_OBSERVATION_WINDOW`.
   - **Duplicate & Conflict Detection** (scoped by `(project, environment, requestId)`):
     - Exact match (same normalized `timestamp`, `sourceServiceId`, `targetServiceId`, `method`, `endpoint`, `statusCode`): counted as an idempotent `duplicate` and skipped.
     - Mismatch on any field: rejected as `CONFLICTING_DUPLICATE_REQUEST_ID` with the exact differing field names reported in `errors[]`.
   - **Import Status & Coverage Integrity Gate**:
     - `succeeded`: zero rejected records. Establishes `complete` coverage **only** if `coverageComplete === true`.
     - `partial`: some records accepted/duplicated and some rejected. Persists valid new records, records `partial` coverage, and **never** establishes `complete` coverage (`coverageEstablished: false`).
     - `failed`: zero accepted/duplicated records and at least one rejected record. Persists no traffic records, writes no `complete` coverage (`coverageEstablished: false`), and returns HTTP `400` (`IMPORT_FAILED`) while saving the audit entry in `TrafficImport`.
   - **Empty Traffic Files**: `records: []` with `coverageComplete: true` establishes `complete` coverage for the declared window; `records: []` with `coverageComplete: false` records `missing` coverage and never implies zero observed traffic under complete monitoring.

## 2. MongoDB Aggregation Queries

Implemented in `buildServiceTrafficAggregationPipeline` inside [traffic.service.ts](file:///d:/cloudfridge/server/src/services/traffic.service.ts).

A single `TrafficLog.aggregate(...)` call combines a selective `$match` stage with `$facet`:

1. **`$match`**: filters by `serviceId` (target), `environment`, optional `project`, and optional `timestamp` range (`$gte: windowStart`, `$lte: windowEnd`), backed by the compound index `{ project: 1, environment: 1, serviceId: 1, timestamp: -1 }`.
2. **`$facet.totals`**: `$group` (`_id: null`) computing `totalRequests`, `totalErrors`, `mostRecentRequestAt` (`$max`), `oldestRequestAt` (`$min`), and distinct non-empty `uniqueEndpointCount`.
3. **`$facet.perConsumer`**: `$group` by `consumerId` (defaulting null to `'unknown'`) computing `requestCount`, `errorCount`, `lastSeenAt`, distinct `methods`, and distinct `endpoints`, sorted by `requestCount` descending.
4. **`$facet.dailyTrends`**: `$group` by UTC calendar day (`$dateToString` `%Y-%m-%d`) computing daily `requestCount` and `errorCount`, sorted chronologically.

After aggregation, [consumerClassification.ts](file:///d:/cloudfridge/server/src/analysis/consumerClassification.ts) cross-references `Service` and `Dependency` (`dependencyId === targetServiceId`) in two batched `.lean()` queries to separate runtime callers into:

- `declared_consumer`
- `undeclared_consumer` (registered service with no declared `Dependency` edge)
- `unregistered_consumer` (unknown caller absent from the `Service` catalog)

## 3. Monitoring Coverage Analysis

Implemented in [monitoringCoverage.ts](file:///d:/cloudfridge/server/src/analysis/monitoringCoverage.ts).

- **Environment, Project & Window Isolation**: excludes records from other environments/projects or completely outside `[windowStart, windowEnd]`, reporting exclusion counts in `diagnostics`.
- **Interval Clamping & Merging**: clamps `status === 'complete'` spans to `[windowStart, windowEnd]`, sorts them by start timestamp, and merges overlapping or contiguous intervals in `O(k log k)` time.
- **Gap & Staleness Detection**: walks merged intervals against `[windowStart, windowEnd]` to emit exact uncovered `gaps[]`, computes `coveragePercent`, flags `isOutdated` when `stalenessHours > maxStalenessHours` (default `24h`), and surfaces overlapping failed/partial `TrafficImport` runs.
- **Source Reliability Caveat**: every response includes `evidenceSourceDisclaimer` explicitly noting that coverage declarations are supplied by upstream telemetry sources and depend on source instrumentation and export completeness.

## 4. REST Endpoints

| Method | Endpoint                            | Purpose                                                                                                                                |
| ------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/traffic/imports`              | Validate and ingest a JSON runtime traffic batch and coverage declaration.                                                             |
| `GET`  | `/api/traffic/imports`              | List import history (`project`, `environment`, `monitoringSource`, `status`, `limit`).                                                 |
| `GET`  | `/api/traffic/imports/:importId`    | Retrieve detailed import results and per-record validation errors.                                                                     |
| `GET`  | `/api/traffic/services/:serviceId`  | Service traffic totals, most recent request, consumer classifications, and daily trends (`environment` required).                      |
| `GET`  | `/api/coverage/services/:serviceId` | Evaluate merged complete coverage, gaps, outdated status, and incomplete imports (`environment`, `windowStart`, `windowEnd` required). |

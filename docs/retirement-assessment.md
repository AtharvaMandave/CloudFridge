# Retirement Assessment Engine

This document describes the Phase 5 retirement assessment decision engine implemented in [assessmentEngine.ts](file:///d:/cloudfridge/server/src/analysis/assessmentEngine.ts) and exposed via `/api/assessments`.

## Deterministic Decision Rules

SunsetOps classifies every retirement evaluation into one of three deterministic statuses—without arbitrary percentage-based safety scores:

| Status                  | Trigger Conditions                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BLOCKED`               | One or more of: remaining declared direct consumers, any observed runtime request during the assessment window, or any active unregistered/undeclared consumer.                                                                                               |
| `INSUFFICIENT_EVIDENCE` | Zero blocking conditions, **and** at least one evidence limitation: missing coverage, partial coverage with gaps, outdated coverage, overlapping failed/partial imports, or an observation window shorter than `requiredObservationDays` (default `14` days). |
| `ELIGIBLE_FOR_REVIEW`   | Zero declared consumers, zero observed runtime requests, zero unknown/undeclared consumers, and complete non-outdated monitoring coverage covering 100% of a window `>= requiredObservationDays`.                                                             |

**Precedence rule**: Known blockers (`BLOCKED`) always take precedence over missing or incomplete evidence, while `coverageLimitations` are still recorded and surfaced in the report so engineers see all visibility blind spots.

## Immutability & Rule Integrity

1. **No Status Bypass**: `POST /api/assessments` uses a `.strict()` Zod schema (`runAssessmentSchema`) that accepts only target parameters (`serviceId`, `environment`, `project`, `windowStart`, `windowEnd`, `requiredObservationDays`, `maxStalenessHours`). Supplying `status`, `verdict`, or safety flags returns `400 VALIDATION_ERROR`.
2. **No Mutation Endpoints**: `/api/assessments` exposes only `POST` (run), `GET` (list / retrieve / compare)—never `PUT`, `PATCH`, or `DELETE`.
3. **Database-Level Immutability**: `EvaluationSnapshot` marks snapshot fields `immutable: true` and registers Mongoose `pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'])` guards rejecting modifications. Historical assessments remain unchanged even when services, dependencies, traffic, or coverage change later.

## What SunsetOps Establishes vs. What Remains Uncertain

### What the Application Can Establish

- Whether registered services declare direct or indirect dependencies on the target service (with shortest dependency paths and cycle detection).
- How many runtime requests targeted the service within the assessed environment and observation window, along with the most recent timestamp and daily request trends.
- Which observed callers are unregistered (`unregistered_consumer`) or registered without a declared dependency (`undeclared_consumer`).
- Whether declared monitoring coverage spans 100% of the assessed window without gaps, staleness, or failed/partial imports, and whether the window meets the required minimum duration.
- Exact evidence-backed comparison deltas between two historical assessment snapshots.

### What Remains Uncertain (Advisory-Only Boundary)

- **Upstream Telemetry Completeness**: Coverage declarations depend on upstream gateway/mesh/APM instrumentation, sampling settings, and export completeness.
- **Infrequent or Out-of-Window Workloads**: Annual/quarterly batch jobs, disaster-recovery failovers, or rare manual operations occurring outside the observation window may not appear in observed traffic.
- **Non-HTTP Couplings**: Shared databases, message queues, file shares, webhooks, or DNS/CLI scripts are not visible in HTTP traffic logs unless explicitly registered as declared dependencies.
- **Human Review Required**: `ELIGIBLE_FOR_REVIEW` is strictly advisory (`advisoryOnly: true`, `requiresHumanReview: true`, `automaticShutdownAllowed: false`). SunsetOps never automatically shuts down infrastructure.

## Assessment REST API

| Method | Endpoint                         | Purpose                                                                                                        |
| ------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/assessments`               | Execute the deterministic assessment engine and persist an immutable snapshot.                                 |
| `GET`  | `/api/assessments`               | List historical assessment snapshots (filterable by `serviceId`, `environment`, `project`, `status`, `limit`). |
| `GET`  | `/api/assessments/compare`       | Compare two historical snapshots (`?baselineId=...&candidateId=...`).                                          |
| `GET`  | `/api/assessments/:assessmentId` | Retrieve full details of an immutable snapshot.                                                                |

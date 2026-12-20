# SunsetOps Testing, Debugging & Security Report

This document summarizes the automated test suites, security hardening controls, confirmed defects resolved during Phase 9, remaining limitations, and reproduction commands.

## Test Suites Overview

All tests run cleanly without touching the normal local development database (`sunsetops`):

| Suite                            | Scope                                                                                                                                                                                    | Framework                        | Database Isolation                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------- |
| Backend Unit & API               | Pure domain algorithms, Zod schemas, Helmet/CORS/sanitization/rate-limit/error-masking, mocked Express API contracts                                                                     | Vitest + Supertest               | Mocked / No DB mutation                                                                             |
| Backend Real MongoDB Integration | Project/Service CRUD, duplicate rejection, project-scoped dependency validation, traffic import + `$facet` analytics, snapshot immutability, migration task timestamps, sample isolation | Vitest + Supertest + Mongoose    | Dedicated `sunsetops_integration_test` DB (verified `.includes('test')`, dropped in setup/teardown) |
| Frontend Component & UI          | Dashboard navigation, API health badge, JSON report download & migration task state UI                                                                                                   | Vitest + Testing Library (jsdom) | Mocked API module                                                                                   |
| End-to-End Browser Workflows     | Real Vite frontend + Express API + Chrome/Chromium against MongoDB                                                                                                                       | Playwright                       | Dedicated `sunsetops_e2e_test` DB on isolated ports (`4010` / `5179`)                               |

## Verified Test Coverage Areas

### Unit Tests

- **Dependency graph traversal (`dependencyGraph.test.ts`)**: empty graph, isolated service, direct/indirect BFS traversal, circular dependencies, self-reference blocking, multiple convergence paths (shortest path deduplication), direct + indirect overlap classification, unknown target lookup, and 500-node graph scalability.
- **Traffic & coverage analysis (`trafficAndCoverage.test.ts`)**: malformed records, out-of-window timestamps, duplicate `requestId` deduplication, conflicting duplicate `requestId` rejection, unregistered vs registered-undeclared consumer classification, interval merging, coverage gaps, staleness, and partial/failed import isolation.
- **Retirement assessment engine (`assessmentEngine.test.ts`)**: `BLOCKED`, `INSUFFICIENT_EVIDENCE`, and `ELIGIBLE_FOR_REVIEW` rules, blocker precedence over missing coverage, deterministic output, action generation, and snapshot diffs.
- **Validation & security (`modelsAndValidation.test.ts`, `securityAndHardening.test.ts`)**: recursive NoSQL operator/prototype-pollution stripping, strict CORS allowlist checks, `413 PAYLOAD_TOO_LARGE` above 2 MB, `429 RATE_LIMIT_EXCEEDED` rate limiter headers, and internal error detail masking on `500` responses.

### Integration & API Tests (`mongoIntegration.test.ts`, `*Api.test.ts`, `phase7Workflows.test.ts`, `phase8ShopSphere.test.ts`)

- Live MongoDB persistence for Projects, Services, Dependencies, TrafficImports, TrafficLogs, Coverages, EvaluationSnapshots, and MigrationTasks.
- Rejection of duplicate service/dependency/project records (`409 DUPLICATE_RESOURCE`), cross-project dependencies (`400`), archived targets (`400`), and missing services (`404`).
- Historical `EvaluationSnapshot` immutability enforced at both router level (no `PUT`/`PATCH`/`DELETE`) and Mongoose hook level.
- Verification that completing `MigrationTask` records timestamps `completedAt` without changing retirement status.

### Playwright End-to-End Scenarios (`e2e/sunsetops.spec.ts`)

1. Load ShopSphere sample project -> run `payment-v1` assessment -> verify `BLOCKED` status, blocking conditions, and unregistered consumer visibility.
2. Select `notification-service` -> run assessment -> verify `INSUFFICIENT_EVIDENCE` status and coverage warnings.
3. Remove `mobile-app-v1 -> payment-v1` and `refund-worker -> payment-v1` dependencies -> switch to `staging` -> upload `samples/shopsphere-scenario-c-complete-zero.json` -> run assessment across `2026-12-05` to `2026-12-19` -> verify `ELIGIBLE_FOR_REVIEW` with human-review advisory notice.
4. Submit malformed JSON -> verify `JSON Parse Error` -> submit incomplete JSON -> verify `Import Rejected` -> upload valid traffic payload -> verify `Inserted: 1` and `Coverage Established: Yes`.

## Confirmed Bugs Discovered & Fixed

1. **Cross-Project & Unregistered Dependencies (`workspace.service.ts`)**: `createDependency` previously checked only `serviceId !== dependencyId`. Updated to verify both endpoints exist, are not `archived`, and belong to the same project before creating an edge.
2. **Oversized JSON & Duplicate Key Status Codes (`errorHandler.ts`)**: Express body-parser `entity.too.large` and MongoDB duplicate key (`code: 11000`) errors previously fell through to generic `500` responses. Mapped to `413 PAYLOAD_TOO_LARGE` and `409 DUPLICATE_RESOURCE` without exposing database internals.
3. **Missing Request Operator Sanitization (`sanitizeInput.ts`)**: Added recursive request key sanitization before route handlers to strip `$`-prefixed, `.`-containing, `__proto__`, `constructor`, and `prototype` keys.
4. **Unbounded Public Demo Endpoints (`rateLimit.ts`, `env.ts`)**: Added configurable fixed-window API rate limiting across `/api` routes (excluding `/api/health`) via `RATE_LIMIT_WINDOW_MS` and `RATE_LIMIT_MAX_REQUESTS`.
5. **Strict `defaultEnvironment` Membership (`workspace.schema.ts`)**: Enforced that project `defaultEnvironment` must appear in the project's `environments` array.
6. **Duplicated Frontend Date Helpers (`dateUtils.ts`)**: Consolidated identical `toDateInputValue` and UTC window helpers used by `TrafficExplorerPage` and `RetirementAssessmentPage`.

## Reproduction Commands

Ensure MongoDB is running locally on `127.0.0.1:27017` (or override `TEST_MONGODB_URI` / `E2E_MONGODB_URI` with a dedicated `*test*` database URI):

```bash
npm ci
npm run format:check
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
```

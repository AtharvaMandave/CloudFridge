# SunsetOps Architecture (Phase 1 Foundation)

**Tagline:** _Know before you decommission._

SunsetOps is built as a **maintainable modular monolith** using TypeScript across both the React client and the Express/Mongoose API server.

## Design Principles

1. **Advisory-Only Safety Boundary**: SunsetOps evaluates decommissioning readiness and presents explainable evidence for human review. It never automates infrastructure shutdowns.
2. **Strict Layer Separation**: HTTP transport (`routes`, `controllers`, `middleware`), domain services (`services`), persistence (`models`), and pure analysis functions are isolated so business rules can be tested independently of Express or MongoDB.
3. **Testability by Construction**: `server/src/app.ts` constructs the Express application without binding ports or opening database connections, while `server/src/server.ts` owns environment loading, MongoDB lifecycle, HTTP listening, and graceful shutdown (`SIGINT`/`SIGTERM`).
4. **Fail-Fast Configuration**: Environment variables are validated at startup with Zod (`server/src/config/env.ts`) so invalid or missing configuration surfaces immediately.

## Directory Responsibilities

| Directory / File | Responsibility                                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client/`        | React + Vite + TypeScript frontend dashboard styled with Tailwind CSS. Manages routing (`react-router-dom`), server-state caching (`@tanstack/react-query`), HTTP requests (`axios`), and UI icons (`lucide-react`). |
| `server/`        | Node.js + Express + TypeScript backend API using Mongoose for MongoDB persistence, Zod for request/env validation, Helmet and CORS for HTTP security, structured logging, and centralized error handling.            |
| `samples/`       | Sanitized sample inputs (service dependency graphs, runtime traffic logs, and monitoring coverage records) for local development, demos, and integration testing.                                                    |
| `docs/`          | Architecture notes, domain decision records, API contracts, and operational guides.                                                                                                                                  |
| `scripts/`       | Repository helper scripts (e.g., future sample seeding, environment checks, or verification helpers).                                                                                                                |
| `.github/`       | GitHub Actions CI workflows (`ci.yml`) automating type checking, linting, testing, and production builds.                                                                                                            |
| `package.json`   | Root npm workspace configuration providing unified scripts for development, testing, linting, formatting, type checking, and builds.                                                                                 |

## Backend Module Layout (`server/src/`)

```text
server/src/
  analysis/
    dependencyGraph.ts          # Pure TS dependency graph, reverse BFS impact, cycle detection, React Flow projection
    trafficImportValidation.ts  # Pure TS per-record validation, window checks, duplicate/conflict detection
    monitoringCoverage.ts       # Pure TS coverage interval merging, gap detection, staleness & import integrity
    consumerClassification.ts   # Pure TS declared vs undeclared vs unregistered runtime consumer classification
    assessmentEngine.ts         # Pure TS deterministic retirement decision & comparison engine
  app.ts                  # Express app factory & default app export (Helmet, CORS, JSON/urlencoded, logger, routes, error handler)
  index.ts                # Process entrypoint & Supertest-safe app export (starts only when require.main === module)
  config/
    env.ts                # Zod environment schema and parser
  controllers/
    health.controller.ts  # GET /api/health handler reporting API and database readiness
    graph.controller.ts   # GET /api/graph and GET /api/graph/impact/:serviceId handlers
    traffic.controller.ts # POST/GET /api/traffic/imports and GET /api/traffic/services/:serviceId
    coverage.controller.ts # GET /api/coverage/services/:serviceId
    assessment.controller.ts # POST/GET /api/assessments and /api/assessments/compare
  errors/
    AppError.ts           # Typed operational error hierarchy
  middleware/
    requestLogger.ts      # Correlation X-Request-Id assignment and structured HTTP request logs
    validateRequest.ts    # Reusable Zod middleware for body, query, and params
    notFoundHandler.ts    # 404 normalization
    errorHandler.ts       # Centralized error serializer (AppError, ZodError, Mongoose errors)
  models/
    Service.ts            # Service inventory model & unique serviceId index
    Dependency.ts         # Declared dependency model & compound indexes
    TrafficLog.ts         # Runtime request log model & project/env/requestId/timestamp indexes
    TrafficImport.ts      # Traffic import audit history & per-record error summaries
    Coverage.ts           # Monitoring coverage declaration model & environment/window indexes
    EvaluationSnapshot.ts # Advisory-only retirement snapshot model & compound indexes
    index.ts              # Model barrel exports
  routes/
    index.ts              # Root /api router
    health.ts             # /api/health route bindings
    graph.ts              # /api/graph and /api/graph/impact/:serviceId routes
    traffic.ts            # /api/traffic/* route bindings
    coverage.ts           # /api/coverage/* route bindings
    assessments.ts        # /api/assessments/* route bindings (immutable; no update routes)
  services/
    dependencyGraph.service.ts # Batched MongoDB loader orchestrating pure graph analysis
    traffic.service.ts         # Traffic ingestion, import history, and MongoDB $facet analytics
    coverage.service.ts        # Monitoring coverage evaluation orchestrator
    assessment.service.ts      # Assessment orchestration and immutable snapshot persistence
  utils/
    db.ts                 # Mongoose connectDB (with retry), closeDB, getDbConnectionStatus, getDatabaseHealth
    logger.ts             # Structured JSON / dev-pretty logger
  validation/
    service.schema.ts     # Zod schemas for Service payloads and params
    dependency.schema.ts  # Zod schema for Dependency payloads
    trafficLog.schema.ts  # Zod schema for TrafficLog payloads
    trafficImport.schema.ts # Zod schemas for JSON traffic imports, history, analytics, and coverage queries
    assessment.schema.ts    # Strict Zod schemas for running, listing, and comparing assessments
    coverage.schema.ts    # Zod schema for Coverage payloads
    evaluationSnapshot.schema.ts # Zod schema enforcing advisory-only human review
    index.ts              # Validation schema barrel exports
```

## Frontend Module Layout (`client/src/`)

```text
client/src/
  App.tsx                 # QueryClientProvider, BrowserRouter, and top-level route definitions
  main.tsx                # React DOM mount
  components/layout/
    AppLayout.tsx         # Responsive sidebar/header shell with live API/DB status indicator
  hooks/
    useHealthQuery.ts     # TanStack Query hook polling /api/health
  lib/
    apiClient.ts          # Configured Axios instance (VITE_API_BASE_URL)
    healthApi.ts          # Typed /api/health client wrapper
  pages/
    OverviewPage.tsx      # System overview & live diagnostic cards
    ServicesPlaceholderPage.tsx # Placeholder route reserved for upcoming phases
```

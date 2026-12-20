# SunsetOps Architecture

**Tagline:** _Know before you decommission._

SunsetOps is built as a **maintainable modular monolith** using strict TypeScript across the React frontend (`client/`) and the Express/Mongoose API server (`server/`).

## Design Principles

1. **Advisory-Only Safety Boundary**: SunsetOps evaluates decommissioning readiness and presents explainable evidence for human review. It never automatically shuts down infrastructure.
2. **Strict Layer Separation**: HTTP transport (`routes`, `controllers`, `middleware`), domain services (`services`), persistence (`models`), and pure TypeScript analysis functions (`analysis/`) are cleanly separated.
3. **Testability by Construction**: `server/src/app.ts` creates the Express application without opening database connections or binding ports, enabling isolated Supertest suites alongside live MongoDB integration tests.
4. **Fail-Fast Configuration**: Startup environment variables are validated with Zod (`server/src/config/env.ts`), while incoming payloads are sanitized (`sanitizeInput.ts`), bounded (`2mb`), and rate-limited (`rateLimit.ts`).

## System Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind UI<br/>(client/)"] -->|Axios / REST JSON| GW["Express API & Middleware<br/>Helmet · CORS · Sanitize · RateLimit · Zod"]
  GW --> CTRL["Controllers<br/>Workspace · Graph · Traffic · Coverage · Assessment"]
  CTRL --> SVC["Domain Services<br/>Workspace · Graph · Traffic · Coverage · Assessment · Tasks"]
  SVC --> PURE["Pure Analysis Modules (server/src/analysis/)<br/>dependencyGraph · monitoringCoverage · consumerClassification · assessmentEngine"]
  SVC --> DB[("MongoDB via Mongoose<br/>(server/src/models/)")]
```

## Directory Responsibilities

| Directory / File     | Responsibility                                                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `client/`            | React + Vite + TypeScript dashboard (Overview, Projects & Services, Dependency Map, Traffic Explorer, Assessments, History, Tasks) |
| `server/`            | Node.js + Express + TypeScript modular monolith backend API, Zod schemas, pure analysis engine, and Mongoose models                |
| `e2e/`               | Playwright end-to-end browser workflow tests running against an isolated `sunsetops_e2e_test` MongoDB database                     |
| `samples/`           | Synthetic `shopsphere` telemetry datasets and scenarios A, B, and C (zero real customer data)                                      |
| `docs/`              | Architecture, API reference, testing report, ADRs, algorithm guides, deployment guide, and Code0 log template                      |
| `scripts/`           | Standalone Express demo gateway (`demoService.ts`) and synthetic HTTP traffic exporter (`generateTraffic.ts`)                      |
| `.github/`           | GitHub Actions CI pipeline (`ci.yml`) with isolated MongoDB 7 service containers for unit/integration and E2E verification         |
| `render.yaml`        | Render Node.js web service deployment blueprint for `server/`                                                                      |
| `client/vercel.json` | Vercel SPA rewrite and Vite build configuration for `client/`                                                                      |

## Backend Module Layout (`server/src/`)

```text
server/src/
  analysis/
    dependencyGraph.ts          # Pure TS adjacency lists, reverse BFS impact, cycle detection, React Flow projection
    trafficImportValidation.ts  # Pure TS per-record validation, window checks, duplicate/conflict detection
    monitoringCoverage.ts       # Pure TS coverage interval merging, gap detection, staleness & import integrity
    consumerClassification.ts   # Pure TS declared vs undeclared vs unregistered runtime consumer classification
    assessmentEngine.ts         # Pure TS deterministic retirement decision, recommendations & diff engine
  app.ts                        # Express app factory (Helmet, CORS allowlist, size limits, sanitizeInput, rateLimit, routes, errorHandler)
  index.ts                      # Process entrypoint (env validation, MongoDB connection, HTTP server, graceful shutdown)
  config/
    env.ts                      # Zod environment schema and parser (supports RATE_LIMIT_* tuning)
  controllers/                  # HTTP adapters: health, workspace, graph, traffic, coverage, assessment
  errors/                       # AppError hierarchy
  middleware/
    requestLogger.ts            # Correlation X-Request-Id assignment and structured HTTP logs
    sanitizeInput.ts            # Recursive NoSQL ($ / .) & prototype-pollution key sanitizer
    rateLimit.ts                # Fixed-window rate limiter on /api (excluding /api/health)
    validateRequest.ts          # Reusable Zod validation middleware for body, query, params
    notFoundHandler.ts          # 404 JSON normalization
    errorHandler.ts             # Safe error serializer (masks 5xx, maps 413 payload & 409 duplicate key)
  models/                       # Mongoose schemas: Project, Service, Dependency, TrafficImport, TrafficLog, Coverage, EvaluationSnapshot, MigrationTask
  routes/                       # /api/health, workspace/projects/services/dependencies/tasks/samples, /api/graph, /api/traffic, /api/coverage, /api/assessments
  services/                     # Orchestration & MongoDB queries ($facet analytics, sample seeding, immutable snapshots)
  utils/                        # Mongoose lifecycle (db.ts) and structured JSON logger (logger.ts)
  validation/                   # Strict Zod schemas across all request envelopes
```

## Frontend Module Layout (`client/src/`)

```text
client/src/
  App.tsx                       # QueryClientProvider, WorkspaceProvider, BrowserRouter & route map
  components/
    common/                     # ConfirmDialog, StatePanels, StatusBadge
    layout/                     # AppLayout sidebar, mobile drawer, project/env selectors, health badge
    reports/                    # Printable & JSON downloadable assessment report actions
  context/                      # Selected project & environment workspace context
  hooks/                        # TanStack Query hooks (useSunsetOpsQueries, useHealthQuery, useWorkspace)
  lib/                          # Axios client, typed API adapters, UTC date helpers, JSON report exporter
  pages/
    OverviewPage.tsx            # System KPIs, recent assessments, coverage summary, 1-click ShopSphere loader
    ProjectsAndServicesPage.tsx # Project/environment management, service CRUD & archive, dependency editor
    DependencyMapPage.tsx       # Interactive React Flow graph highlighting direct/indirect dependents & unknown callers
    TrafficExplorerPage.tsx     # JSON telemetry upload, import validation feedback, Recharts volume trends
    RetirementAssessmentPage.tsx # Deterministic engine runner, evidence panels, blockers & migration task creation
    AssessmentHistoryPage.tsx   # Filterable immutable snapshots & side-by-side comparison diff
    MigrationTasksPage.tsx      # Checklist state tracking with linked assessment evidence
```

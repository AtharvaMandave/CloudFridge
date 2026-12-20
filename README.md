# SunsetOps

> **Know before you decommission.**

## 1. Project Description

SunsetOps is an evidence-based API and microservice decommissioning platform built for engineering teams to evaluate whether retiring a service could disrupt existing applications. By combining declared service dependencies, ingested runtime API telemetry, unknown-consumer detection, and monitoring coverage boundaries, SunsetOps produces deterministic, auditable retirement assessments.

> **Advisory Boundary:** Every assessment is strictly advisory and requires human review. SunsetOps **never** shuts down infrastructure automatically.

---

## 2. Real-World Problem Statement

Retiring legacy APIs and microservices is high-risk in distributed organizations:

- Service catalogs and architecture diagrams drift out of sync with live callers.
- Third-party partners, cron jobs, or batch workers frequently call endpoints without registering formal dependencies.
- Observing "zero requests" in a dashboard is dangerously ambiguous if telemetry agents dropped data or covered only part of the observation window.

Teams either delay decommissioning indefinitely (paying ongoing compute and maintenance costs) or shut down services prematurely and cause production outages. SunsetOps solves this by replacing guesswork with explainable evidence rules.

---

## 3. Core Features

- **Project & Service Registry**: Organize services by project and environment with ownership, version, criticality, and archive states.
- **Dependency Graph & Impact Analysis**: Interactive React Flow topology map highlighting direct/indirect dependents, shortest impact paths, circular dependencies, unaffected services, and non-destructive retirement simulation.
- **Runtime Traffic Ingestion & Coverage Analysis**: Schema-validated JSON telemetry uploads (`Zod`), duplicate/conflict `requestId` detection, unknown/undeclared consumer warnings, `$facet` request analytics, interval merging, and coverage gap detection.
- **Deterministic Retirement Assessment Engine**: Pure TypeScript evaluator returning `BLOCKED`, `INSUFFICIENT_EVIDENCE`, or `ELIGIBLE_FOR_REVIEW` with actionable next steps, persisted as immutable `EvaluationSnapshot` records.
- **Assessment History & Comparison**: Filterable historical audit log with side-by-side diffs highlighting removed dependencies, traffic changes, unknown consumers, coverage changes, and status transitions, plus printable/downloadable JSON reports.
- **Migration Task Tracking**: Generate deduplicated migration tasks from assessment blockers and track `pending` / `in_progress` / `completed` checklists cleanly without auto-approving retirement.
- **One-Click ShopSphere Demo & Live Traffic Generator**: Reproducible e-commerce sample project (`shopsphere`) covering all three assessment outcomes alongside an Express demo service and HTTP request generator script.

---

## 4. Technology Stack

| Layer                 | Technologies                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend**          | React 18, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, Axios, React Flow (`@xyflow/react`), Recharts, Lucide Icons |
| **Backend**           | Node.js, Express, TypeScript, Mongoose, Zod, Helmet, CORS                                                                           |
| **Database**          | MongoDB                                                                                                                             |
| **Testing & Quality** | Vitest, Supertest, Testing Library, Playwright, ESLint, Prettier                                                                    |
| **CI & Deployment**   | GitHub Actions (`mongo:7` service containers), Vercel (`client/vercel.json`), Render (`render.yaml`), MongoDB Atlas                 |

---

## 5. Application Architecture

SunsetOps follows a **modular monolithic architecture** (`client/` + `server/`) with pure domain analysis functions decoupled from Express HTTP handlers and Mongoose persistence models.

```mermaid
flowchart LR
  User["Engineer / Reviewer"] --> Client["React + Vite + Tailwind UI<br/>(client/)"]
  Client -->|REST JSON via Axios| MW["Express Middleware<br/>Helmet · CORS · 2MB Limit · Sanitize · RateLimit · Zod"]
  MW --> Routes["Routes & Controllers<br/>(server/src/routes, controllers)"]
  Routes --> Services["Domain Services<br/>(server/src/services)"]
  Services --> Engine["Pure Analysis Modules (server/src/analysis/)<br/>Graph BFS · Traffic Validation · Coverage Merge · Assessment Engine"]
  Services --> Mongo[("MongoDB<br/>(server/src/models/)")]
```

```mermaid
flowchart TD
  Start["Assess Service Retirement Window"] --> CheckBlocker{"Remaining direct dependents<br/>OR observed traffic<br/>OR unknown callers?"}
  CheckBlocker -- Yes --> Blocked["Status: BLOCKED<br/>(Report blockers + coverage limits)"]
  CheckBlocker -- No --> CheckCov{"Required complete coverage<br/>satisfied across full window?"}
  CheckCov -- No --> Insuff["Status: INSUFFICIENT_EVIDENCE<br/>(Report coverage gaps or staleness)"]
  CheckCov -- Yes --> Eligible["Status: ELIGIBLE_FOR_REVIEW<br/>(Advisory only: Human review required)"]
```

For full module-by-module responsibilities, see [docs/architecture.md](docs/architecture.md) and [docs/decisions.md](docs/decisions.md).

---

## 6. Prerequisites

- **Node.js** `>= 20.0.0` (verified on Node 22 in CI)
- **npm** `>= 10.0.0`
- **MongoDB** `>= 7.0` (local `mongod` on `127.0.0.1:27017` or MongoDB Atlas URI)

---

## 7. Installation Instructions

```bash
git clone <your-repository-url>
cd sunsetops
npm install
```

Optional for running browser end-to-end tests locally on Linux/fresh environments:

```bash
npx playwright install --with-deps chromium
```

---

## 8. Environment Variable Configuration

Copy the tracked `.env.example` templates into local untracked `.env` files (`.env` files are excluded in `.gitignore`):

- **Backend** ([server/.env.example](server/.env.example) -> `server/.env`):
  - `NODE_ENV=development`
  - `PORT=4000`
  - `MONGODB_URI=mongodb://127.0.0.1:27017/sunsetops`
  - `CLIENT_ORIGIN=http://localhost:5173`
  - `LOG_LEVEL=info`
  - `RATE_LIMIT_WINDOW_MS=900000` _(optional; fixed-window rate limit duration)_
  - `RATE_LIMIT_MAX_REQUESTS=300` _(optional; max `/api` requests per IP per window)_
- **Frontend** ([client/.env.example](client/.env.example) -> `client/.env`):
  - `VITE_API_BASE_URL=/api` _(proxied to `http://localhost:4000` in local Vite dev mode; set to deployed API URL in production)_

---

## 9. Running Frontend & Backend

Start both Express API and Vite dev server concurrently from the repository root:

```bash
npm run dev
```

Or run each workspace individually:

```bash
npm run dev:server   # Express API on http://localhost:4000
npm run dev:client   # React UI on http://localhost:5173
```

Health check verification:

```bash
curl http://localhost:4000/api/health
```

Production build & start:

```bash
npm run build
npm --workspace=server run start
```

For hosted deployment instructions (Vercel + Render + MongoDB Atlas), see [docs/deployment.md](docs/deployment.md).

---

## 10. Sample Project & Demonstration Instructions

SunsetOps ships with the synthetic **ShopSphere** (`shopsphere`) e-commerce microservice architecture (zero real customer data or PII; multi-day historical coverage is explicitly tagged `*-simulated-historical`):

1. Start MongoDB and `npm run dev`.
2. Open `http://localhost:5173` and click **Load Sample Project** on the **Overview Dashboard**.
   - **Scenario A (`payment-v1`, `production`) -> `BLOCKED`**: Blocked by direct declared dependents (`mobile-app-v1`, `refund-worker`), indirect dependent (`admin-dashboard`), and runtime requests including unregistered external caller `external-partner-pos`.
   - **Scenario B (`notification-service`, `production`) -> `INSUFFICIENT_EVIDENCE`**: Zero dependencies and zero observed traffic, but monitoring coverage covers only 7 days of the 15-day window (plus sample [shopsphere-scenario-b-incomplete.json](samples/shopsphere-scenario-b-incomplete.json)).
   - **Scenario C (`payment-v1`, `staging`) -> `ELIGIBLE_FOR_REVIEW`**: Remove `mobile-app-v1 -> payment-v1` and `refund-worker -> payment-v1` in **Projects & Services**, switch the environment selector to `staging`, import [shopsphere-scenario-c-complete-zero.json](samples/shopsphere-scenario-c-complete-zero.json), and run an assessment across `2026-12-05` to `2026-12-19`.

To run the live Express demo gateway and export real HTTP traffic logs:

```bash
npm run demo:service   # Terminal 1: demo gateway on port 4100
npm run demo:traffic   # Terminal 2: executes real HTTP requests and writes SunsetOps JSON logs
```

See [docs/demo-scenarios.md](docs/demo-scenarios.md), [samples/README.md](samples/README.md), and [scripts/README.md](scripts/README.md).

---

## 11. REST API Documentation

Full endpoint contracts and payload rules are documented in [docs/api.md](docs/api.md). Summary of core endpoints:

- **Health**: `GET /api/health`
- **Projects, Services & Dependencies**: `/api/projects`, `/api/services`, `/api/dependencies`, `GET /api/dashboard/overview`, `POST /api/samples/load`
- **Dependency Graph & Simulation**: `GET /api/graph`, `GET /api/graph/impact/:serviceId`, `POST /api/graph/simulate`
- **Traffic & Coverage**: `POST/GET /api/traffic/imports`, `GET /api/traffic/imports/:importId`, `GET /api/traffic/services/:serviceId`, `GET /api/coverage/services/:serviceId`
- **Immutable Assessments**: `POST/GET /api/assessments`, `GET /api/assessments/:assessmentId`, `GET /api/assessments/compare` _(no `PUT`/`PATCH`/`DELETE` routes exist)_
- **Migration Tasks**: `GET/POST /api/tasks`, `POST /api/tasks/from-assessment`, `PATCH/DELETE /api/tasks/:taskId`

---

## 12. MongoDB Data Model Summary

Defined via Mongoose schemas in `server/src/models/`:

| Model                | Purpose                                                                 | Key Indexes / Guarantees                                                                         |
| -------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Project`            | Workspace project & supported environments                              | Unique `projectId`; `defaultEnvironment` validated in `environments`                             |
| `Service`            | Registered APIs/microservices with owner, version, criticality, status  | Unique `serviceId`, `{ project, status }`                                                        |
| `Dependency`         | Declared directed edge (`serviceId -> dependencyId`)                    | Unique `{ project, serviceId, dependencyId }`                                                    |
| `TrafficImport`      | Audit log for JSON telemetry uploads (`succeeded`, `partial`, `failed`) | Unique `importId`, `{ project, environment, createdAt }`                                         |
| `TrafficLog`         | Normalized runtime request records                                      | Unique `{ project, environment, requestId }`, `{ targetServiceId, environment, timestamp }`      |
| `Coverage`           | Supplied monitoring coverage intervals per environment                  | `{ project, environment, coveredServiceIds, observationStart, observationEnd }`                  |
| `EvaluationSnapshot` | Immutable historical assessment records                                 | Unique `assessmentId`, `{ serviceId, environment, assessedAt }`, pre-update hooks block mutation |
| `MigrationTask`      | Actionable cleanup checklist items linked to assessments                | Unique `taskId`, deduplication key, records `completedAt`                                        |

---

## 13. Dependency Analysis Algorithm & Complexity

Implemented as pure TypeScript functions in `server/src/analysis/dependencyGraph.ts` (detailed in [docs/dependency-graph.md](docs/dependency-graph.md)):

- Builds forward (`A -> B`) and reverse (`B <- A`) adjacency lists in a single batched pass over MongoDB data (`O(V + E)` — zero per-node queries).
- Executes Breadth-First Search (**BFS**) on the reverse graph starting from the retirement candidate to find **direct** (`depth === 1`) and **indirect** (`depth > 1`) consumers in $O(V + E)$ time and $O(V + E)$ space.
- Uses a `visited` set and depth tracking so cyclic graphs terminate cleanly, a consumer reachable by both direct and indirect paths is classified once as **direct**, and the shortest dependency path is preserved as explainable evidence.
- Detects circular dependency chains and identifies unaffected registered services.

---

## 14. Retirement Assessment Rules

Implemented as a pure decision engine in `server/src/analysis/assessmentEngine.ts` (detailed in [docs/retirement-assessment.md](docs/retirement-assessment.md)):

1. **Known blockers always take precedence -> `BLOCKED`**:
   - Any remaining direct declared dependent, **or**
   - Any observed runtime request targeting the service during the assessment window, **or**
   - Any active unregistered or registered-undeclared runtime consumer.
   - Even when blocked, monitoring coverage limitations are still surfaced cleanly.
2. **Missing/incomplete monitoring without known blockers -> `INSUFFICIENT_EVIDENCE`**:
   - Zero declared dependents and zero observed traffic, but merged complete coverage from succeeded imports does not span the full window, contains stale/gapped intervals, or fails the required observation duration.
   - Failed or partially successful imports **never** establish complete coverage.
3. **Full negative evidence -> `ELIGIBLE_FOR_REVIEW`**:
   - Zero declared dependents, zero observed traffic, zero unknown/undeclared callers, and full required monitoring coverage established.
   - Remains strictly advisory; completing migration tasks alone never bypasses reassessment.

---

## 15. Automated Testing Instructions & Actual Results

All destructive integration and Playwright E2E tests target isolated test databases (`sunsetops_integration_test` and `sunsetops_e2e_test`) and refuse to drop any database whose name does not include `test`.

```bash
npm run format:check
npm run typecheck
npm run lint
npm run test        # Server unit, API, security, and MongoDB integration tests + Client tests
npm run build
npm run test:e2e    # Playwright end-to-end tests against isolated test ports & DB
```

**Verified local execution results (after final changes):**

- `npm run format:check`: Passed cleanly (`All matched files use Prettier code style`).
- `npm run typecheck`: Passed cleanly across `@sunsetops/server` and `@sunsetops/client`.
- `npm run lint`: Passed cleanly (`eslint .` with zero errors).
- `npm run build`: Passed cleanly (TypeScript `server/dist` + Vite `client/dist`).
- `npm --workspace=server run test`: **12 test files passed, 60 tests passed** (unit, Supertest API, security hardening, and real MongoDB `sunsetops_integration_test` persistence).
- `npm --workspace=client run test`: **2 test files passed, 3 tests passed**.
- `npm run test:e2e`: **4 Playwright E2E scenarios passed (Chromium / Chrome)** covering blocked sample assessment, incomplete-coverage insufficient evidence, full dependency removal + Scenario C complete zero-traffic eligible assessment, and malformed/invalid JSON recovery.

For full suite breakdowns and resolved bug notes, see [docs/testing.md](docs/testing.md).

---

## 16. Known Limitations

- **Single-User MVP / No Authentication**: Authentication and RBAC are omitted in this MVP. Deployed demos must isolate demonstration data (never store sensitive infrastructure data or customer PII) and keep CORS allowlists and API rate limiting active ([docs/deployment.md](docs/deployment.md)).
- **Trust Boundary of Supplied Coverage**: SunsetOps verifies import integrity, environment matching, interval gaps, and staleness, but relies on external telemetry exporters to accurately populate `coverageComplete` declarations and request logs.
- **Static Telemetry Ingestion**: Runtime telemetry is ingested via structured JSON batches rather than a live Prometheus/OpenTelemetry streaming collector.
- **Simulated Historical Windows**: ShopSphere sample multi-day traffic includes simulated historical logs explicitly labeled `*-simulated-historical`.

---

## 17. Future Improvements

- Direct OpenTelemetry / Prometheus / API Gateway streaming adapters to eliminate manual JSON batch uploads.
- Role-based access control (SSO/OIDC) and formal two-person human sign-off audit records attached to `ELIGIBLE_FOR_REVIEW` snapshots.
- Scheduled background re-evaluation alerts when newly observed traffic breaks an active decommissioning review.

---

## 18. Visual Overview & Interactive Walkthrough

Static screenshot image captures are not committed to this repository; live interactive verification covers all 7 views:

1. **Overview Dashboard (`/`)** — Fleet metrics, coverage summary, recent assessment snapshots, daily traffic trend chart, and one-click `Load Sample Project`.
2. **Projects & Service Registry (`/services`)** — Searchable service inventory, metadata editor, archive confirmation, and project-scoped dependency editor.
3. **Dependency Map (`/graph`)** — Interactive React Flow graph distinguishing declared vs. observed edges and unknown runtime consumers.
4. **Traffic Explorer (`/traffic`)** — JSON file/text upload, per-record Zod validation feedback, import history, Recharts volume chart, and coverage gaps.
5. **Retirement Assessment (`/assessments`)** — Deterministic runner, evidence report cards, blocking condition breakdown, JSON export, and printable view.
6. **Assessment History (`/history`)** — Historical filters and side-by-side snapshot comparison view.
7. **Migration Tasks (`/tasks`)** — Linked checklist workflow generated from assessment recommendations.

---

## 19. AI-Assisted Development Experience

Initial architectural review and scope refinement using Frigga's **Code0** VS Code extension (exported 18 December 2026 transcript) are documented in [docs/code0-usage.md](docs/code0-usage.md), covering modular monolith boundaries, API/data model refinement, deterministic retirement rules over numeric scoring, and 72-hour MVP scope trade-offs.

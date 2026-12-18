# SunsetOps Architecture (Phase 1 Foundation)

**Tagline:** *Know before you decommission.*

SunsetOps is built as a **maintainable modular monolith** using TypeScript across both the React client and the Express/Mongoose API server.

## Design Principles

1. **Advisory-Only Safety Boundary**: SunsetOps evaluates decommissioning readiness and presents explainable evidence for human review. It never automates infrastructure shutdowns.
2. **Strict Layer Separation**: HTTP transport (`routes`, `controllers`, `middleware`), domain services (`services`), persistence (`models`), and pure analysis functions are isolated so business rules can be tested independently of Express or MongoDB.
3. **Testability by Construction**: `server/src/app.ts` constructs the Express application without binding ports or opening database connections, while `server/src/server.ts` owns environment loading, MongoDB lifecycle, HTTP listening, and graceful shutdown (`SIGINT`/`SIGTERM`).
4. **Fail-Fast Configuration**: Environment variables are validated at startup with Zod (`server/src/config/env.ts`) so invalid or missing configuration surfaces immediately.

## Directory Responsibilities

| Directory / File | Responsibility |
| --- | --- |
| `client/` | React + Vite + TypeScript frontend dashboard styled with Tailwind CSS. Manages routing (`react-router-dom`), server-state caching (`@tanstack/react-query`), HTTP requests (`axios`), and UI icons (`lucide-react`). |
| `server/` | Node.js + Express + TypeScript backend API using Mongoose for MongoDB persistence, Zod for request/env validation, Helmet and CORS for HTTP security, structured logging, and centralized error handling. |
| `samples/` | Sanitized sample inputs (service dependency graphs, runtime traffic logs, and monitoring coverage records) for local development, demos, and integration testing. |
| `docs/` | Architecture notes, domain decision records, API contracts, and operational guides. |
| `scripts/` | Repository helper scripts (e.g., future sample seeding, environment checks, or verification helpers). |
| `.github/` | GitHub Actions CI workflows (`ci.yml`) automating type checking, linting, testing, and production builds. |
| `package.json` | Root npm workspace configuration providing unified scripts for development, testing, linting, formatting, type checking, and builds. |

## Backend Module Layout (`server/src/`)

```text
server/src/
  app.ts                  # Express app factory (security, CORS, JSON parser, routes, error handlers)
  server.ts               # Process entrypoint: env load, DB connect, HTTP listen, graceful shutdown
  config/
    env.ts                # Zod environment schema and parser
    database.ts           # Mongoose connection, disconnect, and sanitized health state inspector
  controllers/
    health.controller.ts  # GET /api/health handler reporting API and database readiness
  errors/
    AppError.ts           # Typed operational error hierarchy
  middleware/
    requestLogger.ts      # Correlation X-Request-Id assignment and structured HTTP request logs
    validateRequest.ts    # Reusable Zod middleware for body, query, and params
    notFoundHandler.ts    # 404 normalization
    errorHandler.ts       # Centralized error serializer (AppError, ZodError, Mongoose errors)
  routes/
    index.ts              # Root /api router
    health.routes.ts      # /api/health route bindings
  utils/
    logger.ts             # Structured JSON / dev-pretty logger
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

# SunsetOps

> **Know before you decommission.**

SunsetOps is an evidence-based API and microservice decommissioning platform that helps engineering teams determine whether retiring a service could disrupt existing applications.

All assessments are strictly advisory and require human review. SunsetOps never automatically shuts down infrastructure.

## Current Status

**Phase 1 — Project Foundation** is implemented:

- Modular MERN + TypeScript monorepo (`client/` and `server/` npm workspaces)
- Express API with `GET /api/health`, Helmet, CORS, Zod env/request validation, structured logging, centralized error handling, and graceful shutdown
- React + Vite + TypeScript dashboard shell with Tailwind CSS, React Router, TanStack Query, Axios, and Lucide icons
- ESLint, Prettier, Vitest, Supertest, and GitHub Actions CI configuration

## Repository Structure

```text
sunsetops/
  client/        # React + Vite + TypeScript frontend application
  server/        # Node.js + Express + Mongoose + TypeScript backend API
  samples/       # Sample telemetry and dependency datasets (upcoming phases)
  docs/          # Architecture and technical documentation
  scripts/       # Repository automation and seed scripts
  .github/       # CI workflows
  package.json   # Root npm workspaces and unified verification scripts
  .gitignore     # Excludes dependencies, build artifacts, logs, and .env secrets
```

See [docs/architecture.md](docs/architecture.md) for detailed module responsibilities.

## Prerequisites

- Node.js `>= 20.0.0`
- npm `>= 10.0.0`
- MongoDB (local instance or connection URI)

## Getting Started

1. **Install dependencies** from the repository root:

   ```bash
   npm install
   ```

2. **Configure environment variables**:
   - Copy `server/.env.example` to `server/.env` and verify `MONGODB_URI`, `PORT`, and `CLIENT_ORIGIN`.
   - Optionally copy `client/.env.example` to `client/.env` if overriding `VITE_API_BASE_URL`.

3. **Run in development mode** (starts both API server and Vite dev server):

   ```bash
   npm run dev
   ```

   - Frontend: `http://localhost:5173`
   - Backend Health Check: `http://localhost:4000/api/health`

## Root Scripts

| Script                 | Description                                               |
| ---------------------- | --------------------------------------------------------- |
| `npm run dev`          | Run `server` and `client` concurrently in watch mode      |
| `npm run build`        | Compile TypeScript backend and build Vite frontend bundle |
| `npm run test`         | Run Vitest suites across `server` and `client`            |
| `npm run typecheck`    | Run strict `tsc --noEmit` across `server` and `client`    |
| `npm run lint`         | Run ESLint across `server` and `client`                   |
| `npm run format`       | Format codebase with Prettier                             |
| `npm run format:check` | Check formatting without modifying files                  |
| `npm run verify`       | Run `typecheck`, `lint`, `test`, and `build` sequentially |
| `npm run demo:service` | Start standalone ShopSphere Express demo gateway (`4100`) |
| `npm run demo:traffic` | Send real HTTP requests & export SunsetOps JSON logs      |

## Documentation

- [Architecture Overview](docs/architecture.md)
- [Dependency Graph & Impact Analysis](docs/dependency-graph.md)
- [Traffic Ingestion & Monitoring Coverage](docs/traffic-and-coverage.md)
- [Retirement Assessment Engine](docs/retirement-assessment.md)
- [ShopSphere Demo Scenarios & Reproduction Guide](docs/demo-scenarios.md)

## Health Endpoint

`GET /api/health`

Returns HTTP `200` (`status: "ok", db: "connected"`) when MongoDB is connected, or HTTP `500` (`status: "error"`) when MongoDB is not connected, along with database state, service version, environment, timestamp, and process uptime.

# CloudFridge

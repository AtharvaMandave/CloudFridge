# SunsetOps REST API Reference

Base URL (local development): `http://localhost:4000/api`

All API errors return a consistent JSON envelope without stack traces or internal database details:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error description",
    "details": {},
    "requestId": "req-uuid"
  }
}
```

Security and reliability defaults:

- **Payload limit**: `2mb` for JSON and URL-encoded bodies (`413 PAYLOAD_TOO_LARGE` when exceeded).
- **Rate limiting**: Fixed-window IP limiter on `/api/*` excluding `/api/health` (`429 RATE_LIMIT_EXCEEDED`, configurable via `RATE_LIMIT_WINDOW_MS` and `RATE_LIMIT_MAX_REQUESTS`).
- **Input sanitization**: Strips keys starting with `$` or containing `.`, plus prototype-pollution keys (`__proto__`, `constructor`, `prototype`).

---

## Health

| Method | Path          | Description                                    |
| ------ | ------------- | ---------------------------------------------- |
| `GET`  | `/api/health` | Returns API status, MongoDB state, uptime, env |

Returns `200 OK` when MongoDB is connected (`{ status: "ok", db: "connected", ... }`) or `500` when disconnected.

---

## Projects, Services & Dependencies

| Method   | Path                                         | Description                                            |
| -------- | -------------------------------------------- | ------------------------------------------------------ |
| `GET`    | `/api/projects`                              | List projects sorted by creation time                  |
| `POST`   | `/api/projects`                              | Create a project (`projectId`, `name`, `environments`) |
| `GET`    | `/api/services`                              | List services (`?project=&search=&status=`)            |
| `POST`   | `/api/services`                              | Register a new service                                 |
| `PATCH`  | `/api/services/:serviceId`                   | Update service metadata or status                      |
| `POST`   | `/api/services/:serviceId/archive`           | Archive a service                                      |
| `GET`    | `/api/dependencies`                          | List declared dependencies (`?project=`)               |
| `POST`   | `/api/dependencies`                          | Declare dependency (`serviceId -> dependencyId`)       |
| `DELETE` | `/api/dependencies/:serviceId/:dependencyId` | Remove declared dependency edge                        |
| `GET`    | `/api/dashboard/overview`                    | Aggregated overview metrics, trends, recent snapshots  |
| `POST`   | `/api/samples/load`                          | Seed isolated `shopsphere` sample project & scenarios  |

Note: `POST /api/dependencies` verifies both `serviceId` and `dependencyId` exist, are not `archived`, belong to the same project, and are not self-references (`serviceId !== dependencyId`).

---

## Dependency Graph & Impact Analysis

| Method | Path                           | Description                                                    |
| ------ | ------------------------------ | -------------------------------------------------------------- |
| `GET`  | `/api/graph`                   | Retrieve React Flow nodes & edges (`?project=&environment=`)   |
| `GET`  | `/api/graph/impact/:serviceId` | Direct/indirect dependents, shortest paths, cycles, unaffected |
| `POST` | `/api/graph/simulate`          | Non-destructive retirement impact simulation preview           |

---

## Runtime Traffic Ingestion & Monitoring Coverage

| Method | Path                                | Description                                                |
| ------ | ----------------------------------- | ---------------------------------------------------------- |
| `POST` | `/api/traffic/imports`              | Validate and persist JSON traffic log & coverage batch     |
| `GET`  | `/api/traffic/imports`              | List import history (`?project=&environment=&limit=`)      |
| `GET`  | `/api/traffic/imports/:importId`    | Retrieve detailed import result & per-row error feedback   |
| `GET`  | `/api/traffic/services/:serviceId`  | Service traffic totals, consumers, daily volume (`$facet`) |
| `GET`  | `/api/coverage/services/:serviceId` | Coverage evaluation, merged intervals, gap warnings        |

---

## Retirement Assessments

> **Immutability Guarantee**: `/api/assessments` intentionally exposes **no** `PUT`, `PATCH`, or `DELETE` endpoints.

| Method | Path                             | Description                                                  |
| ------ | -------------------------------- | ------------------------------------------------------------ |
| `POST` | `/api/assessments`               | Execute deterministic assessment engine & save snapshot      |
| `GET`  | `/api/assessments`               | List historical assessments (`?serviceId=&status=&project=`) |
| `GET`  | `/api/assessments/compare`       | Diff two snapshots (`?baselineId=...&candidateId=...`)       |
| `GET`  | `/api/assessments/:assessmentId` | Retrieve full immutable `EvaluationSnapshot`                 |

---

## Migration Tasks

| Method   | Path                         | Description                                                     |
| -------- | ---------------------------- | --------------------------------------------------------------- |
| `GET`    | `/api/tasks`                 | List tasks (`?project=&serviceId=&status=&assessmentId=`)       |
| `POST`   | `/api/tasks`                 | Create a standalone migration task                              |
| `POST`   | `/api/tasks/from-assessment` | Generate deduplicated tasks from assessment blockers            |
| `PATCH`  | `/api/tasks/:taskId`         | Update priority or status (`pending`/`in_progress`/`completed`) |
| `DELETE` | `/api/tasks/:taskId`         | Delete a migration task                                         |

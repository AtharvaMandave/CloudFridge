# SunsetOps Architectural Decision Records (ADRs)

## ADR-001: Modular Monolith with Pure Analysis Modules

- **Decision**: Structure the backend as a modular monolith (`routes` -> `controllers` -> `services` -> `models`) while isolating graph traversal, traffic validation, coverage interval analysis, consumer classification, and retirement decisions as pure TypeScript functions under `server/src/analysis/`.
- **Rationale**: A small-to-medium assessment platform benefits from zero microservice coordination overhead while keeping domain rules deterministic, dependency-free, and straightforward to exhaustively unit-test without Express or MongoDB mocks.

## ADR-002: Three Deterministic Advisory Statuses (No Arbitrary Percentage Scores)

- **Decision**: Classify every evaluation exclusively as `BLOCKED`, `INSUFFICIENT_EVIDENCE`, or `ELIGIBLE_FOR_REVIEW`.
- **Rationale**: Reducing decommissioning risk to an arbitrary percentage (e.g., "82% safe") obscures critical single points of failure such as one unknown external consumer or a 4-day monitoring blackout. Known blockers always take precedence over missing coverage, and `ELIGIBLE_FOR_REVIEW` remains strictly advisory pending human sign-off.

## ADR-003: Immutable Assessment Snapshots (`EvaluationSnapshot`)

- **Decision**: Store completed assessments as immutable MongoDB documents with no `PUT`, `PATCH`, or `DELETE` HTTP routes, enforced additionally by Mongoose pre-update hooks (`updateOne`, `findOneAndUpdate`, `replaceOne`).
- **Rationale**: Engineering teams need an auditable record of what dependencies, traffic counts, and coverage intervals supported a retirement review at a specific point in time, even after services or dependencies evolve later.

## ADR-004: Task Completion Never Auto-Approves Retirement

- **Decision**: Completing `MigrationTask` items records `completedAt` and updates checklist progress, but never modifies `EvaluationSnapshot` records or grants `ELIGIBLE_FOR_REVIEW`.
- **Rationale**: Marking a task done does not prove traffic stopped or monitoring succeeded. Teams must remove actual dependencies, collect fresh runtime evidence, and execute a new assessment.

## ADR-005: Supplied Monitoring Coverage Declarations with Honest Limits

- **Decision**: Evaluate monitoring completeness only within `(project, environment, serviceId, observation window)` across merged complete intervals from succeeded imports, clearly labeling coverage as externally supplied evidence.
- **Rationale**: Empty traffic logs (`records: []`) are ambiguous without coverage proof—they could represent zero traffic or broken instrumentation. Failed or partial imports never establish complete coverage.

## ADR-006: Request Sanitization & Bounded Rate Limiting Without Auth Overhead (MVP)

- **Decision**: Apply recursive key sanitization (stripping `$`-prefixed and `.`-containing keys and prototype-pollution vectors), 2 MB JSON upload bounds, strict CORS allowlists, and configurable API rate limiting across `/api` routes while documenting the absence of user authentication as an explicit single-user MVP boundary.
- **Rationale**: Protects deployed demonstration instances against common injection, payload exhaustion, and excessive traffic without inventing premature RBAC complexity outside the scope of the assessment.

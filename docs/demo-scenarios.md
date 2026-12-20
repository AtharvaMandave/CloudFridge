# ShopSphere Demonstration Scenarios & Traffic Environment

This guide explains how to reproduce all three SunsetOps retirement scenarios using the **ShopSphere** e-commerce sample architecture, the one-click sample loader, and the live Express HTTP traffic generator.

> **Privacy & Simulation Labeling:** All sample data and demo traffic are 100% synthetic (no real customer data or PII). Multi-day observation windows use monitoring sources explicitly labeled `*-simulated-historical`.

## Architecture Overview (`shopsphere`)

- **Registered Services (8)**:
  - `checkout-web`, `mobile-app-v1`, `refund-worker`, `admin-dashboard`, `payment-v1`, `payment-v2`, `inventory-service`, `notification-service`
- **Declared Dependencies (5)**:
  - `checkout-web -> payment-v2`
  - `checkout-web -> inventory-service`
  - `mobile-app-v1 -> payment-v1`
  - `refund-worker -> payment-v1`
  - `admin-dashboard -> refund-worker` (indirect dependent of `payment-v1`)
- **Unregistered External Caller**:
  - `external-partner-pos` (not in the `Service` registry, calls `payment-v1`)

---

## One-Click Setup

1. Start MongoDB and run `npm run dev` from the repository root.
2. Open the **Overview Dashboard** (`http://localhost:5173/`) and click **Load Sample Project**.
   - Seeds the isolated `shopsphere` project (`$setOnInsert` ensures unrelated existing user data is never overwritten).
   - Evaluates **Scenario A** (`payment-v1`) and **Scenario B** (`notification-service`) through the actual backend assessment engine.

---

## Reproducing the Three Scenarios

### Scenario A: `BLOCKED` (`payment-v1`)

- **Why it blocks**:
  - Direct declared consumers: `mobile-app-v1`, `refund-worker` (plus indirect consumer `admin-dashboard`).
  - Observed runtime requests in the 15-day window from `mobile-app-v1`, `refund-worker`, and unregistered `external-partner-pos`.
- **Where to inspect**:
  - **Dependency Map**: select `payment-v1` to see direct/indirect impact paths and the dashed `Unknown Consumer` node `external-partner-pos`.
  - **Traffic Explorer**: select `payment-v1` to inspect consumer statistics and unknown-consumer warnings.
  - **Retirement Assessment / History**: inspect the persisted `BLOCKED` snapshot and generated migration tasks.

### Scenario B: `INSUFFICIENT_EVIDENCE` (`notification-service`)

- **Why it yields insufficient evidence**:
  - Zero declared consumers and zero observed runtime requests.
  - Simulated historical coverage (`istio-mesh-simulated-historical`) covers only 7 days of the 15-day assessment window (leaving an 8-day gap).
- **Alternate check via JSON upload**:
  - Upload [samples/shopsphere-scenario-b-incomplete.json](../samples/shopsphere-scenario-b-incomplete.json) in **Traffic Explorer** (`coverageComplete: false`, `records: []`) to verify that an empty traffic file without complete coverage never implies eligible zero traffic.

### Scenario C: `ELIGIBLE_FOR_REVIEW` (`payment-v1` Post-Migration)

To transition `payment-v1` from `BLOCKED` to `ELIGIBLE_FOR_REVIEW` using the actual backend engine:

1. Navigate to **Projects & Services** (`/services`) and remove the two direct declared dependencies on `payment-v1`:
   - `mobile-app-v1 -> payment-v1`
   - `refund-worker -> payment-v1`
     _(Optionally add `mobile-app-v1 -> payment-v2` and `refund-worker -> payment-v2`.)_
2. Navigate to **Traffic Explorer** (`/traffic`), switch the header environment selector to `staging`, and upload [samples/shopsphere-scenario-c-complete-zero.json](../samples/shopsphere-scenario-c-complete-zero.json), which declares `coverageComplete: true` and `records: []` for the 15-day `staging` window `2026-12-05` to `2026-12-20`.
3. Navigate to **Retirement Assessment** (`/assessments`) with environment `staging`, select `payment-v1`, set the window to `2026-12-05` &rarr; `2026-12-20`, and click **Run Assessment**.
4. The backend engine evaluates zero remaining dependencies, zero observed requests, and 100% coverage over >=14 days, returning **`ELIGIBLE_FOR_REVIEW`** (advisory only; human review required).
5. Visit **Assessment History** (`/history`) and compare the initial `BLOCKED` snapshot against the new `ELIGIBLE_FOR_REVIEW` snapshot.

---

## Live Express Demo Service & Real HTTP Traffic Generator

1. Terminal 1 — start the standalone Express demo gateway on port `4100`:
   ```bash
   npm run demo:service
   ```
2. Terminal 2 — send real HTTP requests and export SunsetOps-compatible runtime logs:
   ```bash
   npm run demo:traffic
   ```
   To also upload the exported logs directly to SunsetOps (`POST /api/traffic/imports`):
   ```bash
   npm run demo:traffic -- --import
   ```

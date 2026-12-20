# Sample Datasets (ShopSphere)

All files in this directory contain **synthetic, non-PII** sample telemetry for the
**ShopSphere** e-commerce architecture. Multi-day historical windows are explicitly labeled
`*-simulated-historical` so reviewers can distinguish simulated history from live HTTP captures.

| File                                       | Scenario                             | Purpose                                                                                                                                |
| ------------------------------------------ | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `shopsphere-scenario-a-traffic.json`       | Scenario A (`BLOCKED`)               | Simulated historical traffic to `payment-v1` from `mobile-app-v1`, `refund-worker`, and unregistered `external-partner-pos`.           |
| `shopsphere-scenario-b-incomplete.json`    | Scenario B (`INSUFFICIENT_EVIDENCE`) | Empty traffic export (`records: []`) for `notification-service` with `coverageComplete: false` (incomplete monitoring).                |
| `shopsphere-scenario-c-complete-zero.json` | Scenario C (`ELIGIBLE_FOR_REVIEW`)   | Post-migration 15-day `staging` window (`2026-12-05` to `2026-12-20`) with zero requests to `payment-v1` and `coverageComplete: true`. |
| `traffic-import.sample.json`               | Generic sample                       | Minimal Phase 4 schema validation example.                                                                                             |

See [docs/demo-scenarios.md](../docs/demo-scenarios.md) for step-by-step reproduction instructions.

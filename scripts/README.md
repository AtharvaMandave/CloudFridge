# Operational & Demo Traffic Scripts

## ShopSphere Express Demo Environment

A lightweight Express gateway (`scripts/demo-traffic/demoService.ts`) and an HTTP traffic
generator (`scripts/demo-traffic/generateTraffic.ts`) let reviewers generate **real HTTP
requests** and export SunsetOps-compatible JSON logs without collecting any customer data.

### Quick Start

1. Start the demo Express service (default port `4100`):
   ```bash
   npm run demo:service
   ```
2. Send real synthetic HTTP requests and export `samples/shopsphere-live-export.json`:
   ```bash
   npm run demo:traffic
   ```
   Pass `-- --import` to also ingest the exported logs directly into SunsetOps (`POST /api/traffic/imports`).

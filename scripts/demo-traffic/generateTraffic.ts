import fs from 'node:fs/promises';
import path from 'node:path';

interface TrafficStep {
  sourceServiceId: string;
  method: 'GET' | 'POST';
  path: string;
}

const TRAFFIC_STEPS: TrafficStep[] = [
  // Scenario A callers hitting legacy payment-v1
  { sourceServiceId: 'mobile-app-v1', method: 'POST', path: '/v1/payments/charge' },
  { sourceServiceId: 'mobile-app-v1', method: 'POST', path: '/v1/payments/charge' },
  { sourceServiceId: 'refund-worker', method: 'POST', path: '/v1/payments/refund' },
  { sourceServiceId: 'external-partner-pos', method: 'GET', path: '/v1/payments/reconcile' },
  // Healthy checkout-web traffic to payment-v2 and inventory-service
  { sourceServiceId: 'checkout-web', method: 'POST', path: '/v2/payments/charge' },
  { sourceServiceId: 'checkout-web', method: 'GET', path: '/v1/inventory/stock/SKU-DEMO-101' },
];

async function run(): Promise<void> {
  const demoBaseUrl = (process.env.DEMO_SERVICE_URL ?? 'http://localhost:4100').replace(/\/$/, '');
  const sunsetopsApiUrl = (process.env.SUNSETOPS_API_URL ?? 'http://localhost:4000/api').replace(
    /\/$/,
    '',
  );
  const shouldImport = process.argv.includes('--import');
  const outPath = path.resolve(
    process.cwd(),
    process.env.DEMO_EXPORT_PATH ?? 'samples/shopsphere-live-export.json',
  );

  // Reset buffer cleanly before generating a fresh synthetic batch
  await fetch(`${demoBaseUrl}/__demo/reset`, { method: 'POST' });

  for (let i = 0; i < TRAFFIC_STEPS.length; i += 1) {
    const step = TRAFFIC_STEPS[i]!;
    const requestId = `live-demo-${Date.now()}-${i + 1}`;
    const res = await fetch(`${demoBaseUrl}${step.path}`, {
      method: step.method,
      headers: {
        'x-source-service': step.sourceServiceId,
        'x-request-id': requestId,
      },
    });
    console.log(
      `[demo-traffic] ${step.sourceServiceId} -> ${step.method} ${step.path} (${res.status})`,
    );
  }

  const exportRes = await fetch(`${demoBaseUrl}/__demo/export-logs`);
  if (!exportRes.ok) {
    throw new Error(`Failed to export demo logs: HTTP ${exportRes.status}`);
  }

  const exportedEnvelope = (await exportRes.json()) as Record<string, unknown>;
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(exportedEnvelope, null, 2)}\n`, 'utf8');
  console.log(`[demo-traffic] Exported SunsetOps runtime logs to ${outPath}`);

  if (shouldImport) {
    const importRes = await fetch(`${sunsetopsApiUrl}/traffic/imports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exportedEnvelope),
    });
    const body = await importRes.json();
    console.log(`[demo-traffic] SunsetOps import response (${importRes.status}):`, body);
  }
}

run().catch((error) => {
  console.error('[demo-traffic] Error:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});

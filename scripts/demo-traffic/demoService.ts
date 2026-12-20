import crypto from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';

export interface DemoCapturedRequest {
  requestId: string;
  timestamp: string;
  sourceServiceId: string;
  targetServiceId: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  endpoint: string;
  statusCode: number;
}

const TARGET_SERVICE_BY_PREFIX: Array<{ prefix: string; targetServiceId: string }> = [
  { prefix: '/v1/payments', targetServiceId: 'payment-v1' },
  { prefix: '/v2/payments', targetServiceId: 'payment-v2' },
  { prefix: '/v1/inventory', targetServiceId: 'inventory-service' },
  { prefix: '/v1/notifications', targetServiceId: 'notification-service' },
];

function resolveTargetService(path: string): string | null {
  for (const rule of TARGET_SERVICE_BY_PREFIX) {
    if (path.startsWith(rule.prefix)) {
      return rule.targetServiceId;
    }
  }
  return null;
}

/**
 * Small standalone Express demo service simulating ShopSphere runtime traffic.
 * Records only synthetic service-to-service metadata (no customer info or payloads).
 */
export function createDemoApp(): Express {
  const app = express();
  const capturedRecords: DemoCapturedRequest[] = [];
  let startedAt = new Date();

  app.use((req, res, next) => {
    const targetServiceId = resolveTargetService(req.path);
    if (!targetServiceId) {
      next();
      return;
    }

    const requestIdHeader = req.header('x-request-id');
    const sourceHeader = req.header('x-source-service');
    const requestId =
      requestIdHeader && requestIdHeader.trim().length > 0
        ? requestIdHeader.trim()
        : `demo-req-${crypto.randomUUID()}`;
    const sourceServiceId =
      sourceHeader && sourceHeader.trim().length > 0
        ? sourceHeader.trim()
        : 'unknown-external-caller';

    res.on('finish', () => {
      capturedRecords.push({
        requestId,
        timestamp: new Date().toISOString(),
        sourceServiceId,
        targetServiceId,
        method: req.method.toUpperCase() as DemoCapturedRequest['method'],
        endpoint: req.path,
        statusCode: res.statusCode,
      });
    });

    next();
  });

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', service: 'shopsphere-demo-gateway' });
  });

  // Legacy payment-v1 endpoints (Scenario A)
  app.post('/v1/payments/charge', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, gateway: 'payment-v1', syntheticRef: 'PAY-DEMO-01' });
  });

  app.post('/v1/payments/refund', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, gateway: 'payment-v1', syntheticRef: 'REF-DEMO-01' });
  });

  app.get('/v1/payments/reconcile', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true, gateway: 'payment-v1', reconciledCount: 3 });
  });

  // Modern payment-v2 and inventory-service endpoints
  app.post('/v2/payments/charge', (_req: Request, res: Response) => {
    res.status(201).json({ ok: true, gateway: 'payment-v2', syntheticRef: 'PAY2-DEMO-01' });
  });

  app.get('/v1/inventory/stock/:sku', (req: Request, res: Response) => {
    res.status(200).json({ ok: true, sku: req.params.sku, available: 42 });
  });

  app.post('/v1/notifications/send', (_req: Request, res: Response) => {
    res.status(202).json({ ok: true, service: 'notification-service' });
  });

  // Export captured HTTP traffic in SunsetOps JSON import format
  app.get('/__demo/export-logs', (req: Request, res: Response) => {
    const now = new Date();
    const firstTimestamp =
      capturedRecords.length > 0 ? new Date(capturedRecords[0]!.timestamp) : startedAt;
    const observationStart = new Date(
      Math.min(firstTimestamp.getTime(), startedAt.getTime()) - 1000,
    );
    const observationEnd = new Date(now.getTime() + 1000);

    const coveredServiceIds =
      typeof req.query.coveredServiceIds === 'string' && req.query.coveredServiceIds.trim()
        ? req.query.coveredServiceIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : ['payment-v1', 'payment-v2', 'inventory-service'];

    res.status(200).json({
      project: 'shopsphere',
      environment: 'production',
      monitoringSource: 'shopsphere-demo-express-gateway',
      observationStart: observationStart.toISOString(),
      observationEnd: observationEnd.toISOString(),
      coveredServiceIds,
      coverageComplete: true,
      records: capturedRecords,
    });
  });

  app.post('/__demo/reset', (_req: Request, res: Response) => {
    capturedRecords.length = 0;
    startedAt = new Date();
    res.status(200).json({ reset: true });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.DEMO_PORT ?? 4100);
  const app = createDemoApp();
  const server = app.listen(port, () => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        service: 'shopsphere-demo-gateway',
        message: `ShopSphere Express demo service listening on http://localhost:${port}`,
      }),
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

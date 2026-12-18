import type { Request, Response } from 'express';
import { getDatabaseHealth, type DatabaseHealth } from '../config/database';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  database: DatabaseHealth;
}

export interface HealthControllerDeps {
  environment: string;
  version?: string;
  getDbHealth?: () => DatabaseHealth;
}

/**
 * Creates the health endpoint handler reporting API liveness and database readiness.
 */
export function createHealthController(deps: HealthControllerDeps) {
  const resolveDbHealth = deps.getDbHealth ?? getDatabaseHealth;
  const version = deps.version ?? '0.1.0';

  return (_req: Request, res: Response<HealthResponse>): void => {
    const database = resolveDbHealth();
    const isDatabaseConnected = database.status === 'connected';
    const statusCode = isDatabaseConnected ? 200 : 503;

    res.status(statusCode).json({
      status: isDatabaseConnected ? 'ok' : 'degraded',
      service: 'sunsetops-api',
      version,
      environment: deps.environment,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      database,
    });
  };
}

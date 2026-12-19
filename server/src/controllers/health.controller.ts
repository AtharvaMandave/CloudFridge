import type { Request, Response } from 'express';
import { getDatabaseHealth, type DatabaseHealth, type DatabaseStatus } from '../utils/db';

export interface HealthResponse {
  status: 'ok' | 'error';
  db: DatabaseStatus;
  error?: string;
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
 * Returns HTTP 200 `{ status: 'ok', db: 'connected', ... }` when MongoDB is connected,
 * or HTTP 500 `{ status: 'error', db: ..., error: ..., ... }` otherwise.
 */
export function createHealthController(deps: HealthControllerDeps) {
  const resolveDbHealth = deps.getDbHealth ?? getDatabaseHealth;
  const version = deps.version ?? '0.1.0';

  return (_req: Request, res: Response<HealthResponse>): void => {
    const database = resolveDbHealth();
    const isDatabaseConnected = database.status === 'connected';
    const statusCode = isDatabaseConnected ? 200 : 500;

    res.status(statusCode).json({
      status: isDatabaseConnected ? 'ok' : 'error',
      db: database.status,
      ...(isDatabaseConnected
        ? {}
        : {
            error: `Database connection is not available (current state: ${database.status})`,
          }),
      service: 'sunsetops-api',
      version,
      environment: deps.environment,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      database,
    });
  };
}

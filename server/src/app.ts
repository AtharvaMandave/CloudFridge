import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { createErrorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/notFoundHandler';
import { createRateLimiter, type RateLimitOptions } from './middleware/rateLimit';
import { createRequestLogger } from './middleware/requestLogger';
import { sanitizeInput } from './middleware/sanitizeInput';
import { createApiRouter } from './routes';
import type { AssessmentSnapshotStore } from './services/assessment.service';
import type { CoverageDataStore } from './services/coverage.service';
import type { GraphDataLoader } from './services/dependencyGraph.service';
import type { TaskDataStore } from './services/task.service';
import type { TrafficDataStore } from './services/traffic.service';
import type { DatabaseHealth } from './utils/db';
import { createLogger, type Logger } from './utils/logger';
import { MAX_IMPORT_PAYLOAD_LIMIT } from './validation';

export interface CreateAppOptions {
  environment?: string;
  clientOrigin?: string;
  logger?: Logger;
  rateLimit?: Partial<RateLimitOptions>;
  getDbHealth?: () => DatabaseHealth;
  graphDataLoader?: GraphDataLoader;
  trafficDataStore?: TrafficDataStore;
  coverageDataStore?: CoverageDataStore;
  assessmentSnapshotStore?: AssessmentSnapshotStore;
  taskDataStore?: TaskDataStore;
  getNow?: () => Date;
}

/**
 * Constructs and configures the Express application without binding a network port
 * or opening database connections, enabling fast isolated testing via Supertest.
 */
export function createApp(options: CreateAppOptions = {}): Express {
  const environment = options.environment ?? process.env.NODE_ENV ?? 'development';
  const clientOrigin = options.clientOrigin ?? process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
  const logger =
    options.logger ??
    createLogger({
      level: environment === 'test' ? 'silent' : 'info',
      pretty: environment === 'development',
    });

  const allowedOrigins = new Set(
    clientOrigin
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        // Allow same-origin / server-to-server requests with no Origin header
        if (!requestOrigin || allowedOrigins.has(requestOrigin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: MAX_IMPORT_PAYLOAD_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: MAX_IMPORT_PAYLOAD_LIMIT }));
  app.use(sanitizeInput);
  app.use(createRequestLogger(logger));

  const rateLimitWindowMs =
    options.rateLimit?.windowMs ?? Number(process.env.RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000);
  const rateLimitMaxRequests =
    options.rateLimit?.maxRequests ?? Number(process.env.RATE_LIMIT_MAX_REQUESTS ?? 300);

  app.use(
    '/api',
    createRateLimiter({
      windowMs: rateLimitWindowMs,
      maxRequests: rateLimitMaxRequests,
      enabled: options.rateLimit?.enabled ?? environment !== 'test',
      skipPaths: ['/health'],
    }),
  );

  app.use(
    '/api',
    createApiRouter({
      environment,
      getDbHealth: options.getDbHealth,
      graphDataLoader: options.graphDataLoader,
      trafficDataStore: options.trafficDataStore,
      coverageDataStore: options.coverageDataStore,
      assessmentSnapshotStore: options.assessmentSnapshotStore,
      taskDataStore: options.taskDataStore,
      getNow: options.getNow,
      logger,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger, environment !== 'production'));

  return app;
}

export const app = createApp();
export default app;

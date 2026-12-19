import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { createErrorHandler } from './middleware/errorHandler';
import { notFoundHandler } from './middleware/notFoundHandler';
import { createRequestLogger } from './middleware/requestLogger';
import { createApiRouter } from './routes';
import type { GraphDataLoader } from './services/dependencyGraph.service';
import type { DatabaseHealth } from './utils/db';
import { createLogger, type Logger } from './utils/logger';

export interface CreateAppOptions {
  environment?: string;
  clientOrigin?: string;
  logger?: Logger;
  getDbHealth?: () => DatabaseHealth;
  graphDataLoader?: GraphDataLoader;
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

  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: clientOrigin.split(',').map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(createRequestLogger(logger));

  app.use(
    '/api',
    createApiRouter({
      environment,
      getDbHealth: options.getDbHealth,
      graphDataLoader: options.graphDataLoader,
      logger,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger, environment !== 'production'));

  return app;
}

export const app = createApp();
export default app;

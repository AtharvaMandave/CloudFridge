import type http from 'node:http';
import app, { createApp } from './app';
import { loadEnv } from './config/env';
import { closeDB, connectDB } from './utils/db';
import { createLogger } from './utils/logger';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function startServer(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger({
    level: env.LOG_LEVEL,
    pretty: env.NODE_ENV === 'development',
  });

  logger.info('Starting SunsetOps API server', {
    environment: env.NODE_ENV,
    port: env.PORT,
  });

  await connectDB(env.MONGODB_URI, { logger });

  const runtimeApp = createApp({
    environment: env.NODE_ENV,
    clientOrigin: env.CLIENT_ORIGIN,
    logger,
  });

  const server: http.Server = runtimeApp.listen(env.PORT, () => {
    logger.info('SunsetOps API server listening', {
      port: env.PORT,
      healthEndpoint: `http://localhost:${env.PORT}/api/health`,
    });
  });

  let isShuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    logger.info('Graceful shutdown initiated', { signal });

    const forceExitTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out; forcing process exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
      logger.info('HTTP server closed');

      await closeDB(logger);
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (error) {
      logger.error('Error during graceful shutdown', {
        error: error instanceof Error ? error.message : String(error),
      });
      clearTimeout(forceExitTimer);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
    });
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', {
      error: error.message,
      stack: error.stack,
    });
    void shutdown('uncaughtException');
  });
}

if (require.main === module) {
  startServer().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        service: 'sunsetops-api',
        message: 'Failed to start SunsetOps API server',
        error: message,
      }),
    );
    process.exit(1);
  });
}

export { app };
export default app;

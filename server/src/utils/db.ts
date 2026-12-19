import mongoose from 'mongoose';
import { createLogger, type Logger } from './logger';

export type DatabaseStatus =
  'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown';

export interface DatabaseHealth {
  status: DatabaseStatus;
  readyState: number;
  name: string | null;
}

export interface ConnectDBOptions {
  logger?: Logger;
  maxRetries?: number;
  retryDelayMs?: number;
  serverSelectionTimeoutMS?: number;
  exitOnFailure?: boolean;
}

const READY_STATE_MAP: Record<number, DatabaseStatus> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const defaultLogger = createLogger({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  pretty: process.env.NODE_ENV === 'development',
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Returns the readable Mongoose connection status.
 */
export function getDbConnectionStatus(): DatabaseStatus {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? 'unknown';
}

/**
 * Returns the current Mongoose connection state without exposing credentials or host strings.
 */
export function getDatabaseHealth(): DatabaseHealth {
  const readyState = mongoose.connection.readyState;
  const status = READY_STATE_MAP[readyState] ?? 'unknown';
  const name = status === 'connected' ? mongoose.connection.name || null : null;

  return {
    status,
    readyState,
    name,
  };
}

/**
 * Connects Mongoose to MongoDB with retry logic and structured lifecycle logging.
 * Logs any fatal failure and exits with a non-zero status code by default.
 */
export async function connectDB(
  mongoUri = process.env.MONGODB_URI,
  options: ConnectDBOptions = {},
): Promise<void> {
  const logger = options.logger ?? defaultLogger;
  const maxRetries = options.maxRetries ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 1500;
  const serverSelectionTimeoutMS = options.serverSelectionTimeoutMS ?? 5000;
  const exitOnFailure = options.exitOnFailure ?? true;

  if (!mongoUri || mongoUri.trim().length === 0) {
    const error = new Error('MONGODB_URI environment variable is required to connect to MongoDB');
    logger.error('MongoDB connection failed', { error: error.message });
    if (exitOnFailure) {
      process.exit(1);
    }
    throw error;
  }

  mongoose.set('strictQuery', true);

  mongoose.connection.removeAllListeners('connected');
  mongoose.connection.removeAllListeners('error');
  mongoose.connection.removeAllListeners('disconnected');

  mongoose.connection.on('connected', () => {
    logger.info('MongoDB connection established', {
      database: mongoose.connection.name || null,
    });
  });

  mongoose.connection.on('error', (error: Error) => {
    logger.error('MongoDB connection error', {
      error: error.message,
    });
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      logger.info('Connecting to MongoDB', { attempt, maxRetries });
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS,
      });
      return;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      logger.error('MongoDB connection attempt failed', {
        attempt,
        maxRetries,
        error: message,
      });

      if (attempt < maxRetries) {
        const backoffMs = retryDelayMs * attempt;
        logger.info('Retrying MongoDB connection', { nextAttemptInMs: backoffMs });
        await delay(backoffMs);
      }
    }
  }

  const finalMessage = lastError instanceof Error ? lastError.message : String(lastError);
  logger.error('Exhausted MongoDB connection retries; shutting down', {
    maxRetries,
    error: finalMessage,
  });

  if (exitOnFailure) {
    process.exit(1);
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to connect to MongoDB after ${maxRetries} attempts`);
}

/**
 * Gracefully closes the active MongoDB connection if open.
 */
export async function closeDB(logger: Logger = defaultLogger): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  logger.info('MongoDB connection closed cleanly');
}

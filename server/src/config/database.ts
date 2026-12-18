import mongoose from 'mongoose';
import type { Logger } from '../utils/logger';

export type DatabaseStatus = 'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown';

export interface DatabaseHealth {
  status: DatabaseStatus;
  readyState: number;
  name: string | null;
}

const READY_STATE_MAP: Record<number, DatabaseStatus> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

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
 * Connects Mongoose to MongoDB and attaches lifecycle logging listeners.
 */
export async function connectDatabase(mongoUri: string, logger: Logger): Promise<void> {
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

  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 5000,
  });
}

/**
 * Gracefully closes the active MongoDB connection if open.
 */
export async function disconnectDatabase(logger: Logger): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  logger.info('MongoDB connection closed cleanly');
}

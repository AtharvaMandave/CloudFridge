import type { LogLevel } from '../config/env';

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 50,
};

export interface LogMetadata {
  [key: string]: unknown;
}

export interface Logger {
  debug(message: string, meta?: LogMetadata): void;
  info(message: string, meta?: LogMetadata): void;
  warn(message: string, meta?: LogMetadata): void;
  error(message: string, meta?: LogMetadata): void;
}

export interface CreateLoggerOptions {
  level?: LogLevel;
  service?: string;
  pretty?: boolean;
}

/**
 * Creates a structured logger that emits JSON logs in production and readable
 * structured lines in local development.
 */
export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const level = options.level ?? 'info';
  const service = options.service ?? 'sunsetops-api';
  const pretty = options.pretty ?? false;
  const threshold = LOG_LEVEL_WEIGHT[level];

  const emit = (
    entryLevel: Exclude<LogLevel, 'silent'>,
    message: string,
    meta?: LogMetadata,
  ): void => {
    if (LOG_LEVEL_WEIGHT[entryLevel] < threshold) {
      return;
    }

    const timestamp = new Date().toISOString();
    const record = {
      timestamp,
      level: entryLevel,
      service,
      message,
      ...(meta && Object.keys(meta).length > 0 ? meta : {}),
    };

    const serialized = pretty
      ? `[${timestamp}] ${entryLevel.toUpperCase().padEnd(5)} [${service}] ${message}${
          meta && Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : ''
        }`
      : JSON.stringify(record);

    if (entryLevel === 'error') {
      console.error(serialized);
    } else if (entryLevel === 'warn') {
      console.warn(serialized);
    } else {
      console.log(serialized);
    }
  };

  return {
    debug: (message, meta) => emit('debug', message, meta),
    info: (message, meta) => emit('info', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    error: (message, meta) => emit('error', message, meta),
  };
}

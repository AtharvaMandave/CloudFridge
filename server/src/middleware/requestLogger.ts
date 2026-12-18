import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from '../utils/logger';

/**
 * Assigns a correlation request ID and logs structured HTTP request lifecycle metrics.
 */
export function createRequestLogger(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const incomingId = req.header('x-request-id');
    const requestId =
      incomingId && incomingId.trim().length > 0 ? incomingId.trim() : crypto.randomUUID();
    const startTime = process.hrtime.bigint();

    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const elapsedMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
      const meta = {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Number(elapsedMs.toFixed(2)),
      };

      if (res.statusCode >= 500) {
        logger.error('HTTP request failed', meta);
      } else if (res.statusCode >= 400) {
        logger.warn('HTTP request completed with client error', meta);
      } else {
        logger.info('HTTP request completed', meta);
      }
    });

    next();
  };
}

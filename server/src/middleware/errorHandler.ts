import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError } from '../errors/AppError';
import type { Logger } from '../utils/logger';

interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

function isEntityTooLargeError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: unknown }).type === 'entity.too.large'
  );
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

/**
 * Centralized Express error-handling middleware.
 * Normalizes operational, validation, payload-limit, and unexpected errors
 * without exposing stack traces, credentials, or internal collection names.
 */
export function createErrorHandler(logger: Logger, includeStack = false): ErrorRequestHandler {
  return (err: unknown, req, res, _next) => {
    const requestId = typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined;

    let statusCode = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected internal error occurred';
    let details: unknown;

    if (err instanceof AppError) {
      statusCode = err.statusCode;
      code = err.code;
      message = err.message;
      details = err.details;
    } else if (err instanceof ZodError) {
      statusCode = 400;
      code = 'VALIDATION_ERROR';
      message = 'Request validation failed';
      details = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
    } else if (isEntityTooLargeError(err)) {
      statusCode = 413;
      code = 'PAYLOAD_TOO_LARGE';
      message = 'Request payload exceeds the maximum allowed upload size';
    } else if (isMongoDuplicateKeyError(err)) {
      statusCode = 409;
      code = 'DUPLICATE_RESOURCE';
      message = 'A record with the same unique identifier already exists';
    } else if (err instanceof mongoose.Error.ValidationError) {
      statusCode = 400;
      code = 'DATABASE_VALIDATION_ERROR';
      message = 'Database validation failed';
      details = Object.values(err.errors).map((item) => ({
        path: item.path,
        message: item.message,
      }));
    } else if (err instanceof mongoose.Error.CastError) {
      statusCode = 400;
      code = 'INVALID_IDENTIFIER';
      message = `Invalid value for ${err.path}`;
    } else if (err instanceof SyntaxError && 'body' in err) {
      statusCode = 400;
      code = 'INVALID_JSON';
      message = 'Malformed JSON request payload';
    }

    const errorMessage = err instanceof Error ? err.message : String(err);
    const errorStack = err instanceof Error ? err.stack : undefined;

    if (statusCode >= 500) {
      logger.error('Unhandled server error', {
        requestId,
        method: req.method,
        path: req.originalUrl,
        error: errorMessage,
        ...(includeStack && errorStack ? { stack: errorStack } : {}),
      });
    } else {
      logger.warn('Operational request error', {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        code,
        error: errorMessage,
      });
    }

    const payload: ErrorResponseBody = {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
        ...(requestId ? { requestId } : {}),
      },
    };

    res.status(statusCode).json(payload);
  };
}

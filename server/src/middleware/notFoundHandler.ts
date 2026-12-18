import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';

/**
 * Forwards unmatched routes as structured 404 errors.
 */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

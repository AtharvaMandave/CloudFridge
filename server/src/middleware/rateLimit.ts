import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  enabled?: boolean;
  skipPaths?: string[];
}

interface BucketEntry {
  count: number;
  resetAtMs: number;
}

/**
 * Lightweight fixed-window rate limiter middleware for protecting API and demo endpoints.
 * Emits standard `RateLimit-*` headers and forwards `429 RATE_LIMIT_EXCEEDED` on overflow.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, BucketEntry>();
  const enabled = options.enabled ?? true;
  const skipPaths = new Set(options.skipPaths ?? []);

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!enabled || skipPaths.has(req.path)) {
      next();
      return;
    }

    const now = Date.now();
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(clientKey);

    let bucket: BucketEntry;
    if (!existing || now >= existing.resetAtMs) {
      bucket = { count: 1, resetAtMs: now + options.windowMs };
      buckets.set(clientKey, bucket);
    } else {
      existing.count += 1;
      bucket = existing;
    }

    // Periodic lazy prune to bound memory if many unique clients connect
    if (buckets.size > 5_000) {
      for (const [key, entry] of buckets.entries()) {
        if (now >= entry.resetAtMs) {
          buckets.delete(key);
        }
      }
    }

    const remaining = Math.max(0, options.maxRequests - bucket.count);
    const resetSeconds = Math.max(0, Math.ceil((bucket.resetAtMs - now) / 1000));

    res.setHeader('RateLimit-Limit', String(options.maxRequests));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (bucket.count > options.maxRequests) {
      res.setHeader('Retry-After', String(resetSeconds));
      next(
        new AppError(`Too many requests; retry after ${resetSeconds}s`, 429, 'RATE_LIMIT_EXCEEDED'),
      );
      return;
    }

    next();
  };
}

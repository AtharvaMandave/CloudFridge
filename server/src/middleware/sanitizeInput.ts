import type { NextFunction, Request, Response } from 'express';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isUnsafeKey(key: string): boolean {
  return key.startsWith('$') || key.includes('.') || DANGEROUS_KEYS.has(key);
}

/**
 * Recursively clones and strips MongoDB operator keys (`$...`, keys with `.`)
 * and prototype-pollution keys from plain objects/arrays.
 */
export function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }

  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const record = value as Record<string, unknown>;
    const sanitized: Record<string, unknown> = {};

    for (const [key, entry] of Object.entries(record)) {
      if (isUnsafeKey(key)) {
        continue;
      }
      sanitized[key] = sanitizeValue(entry);
    }

    return sanitized;
  }

  return value;
}

/**
 * Express middleware providing defense-in-depth against NoSQL operator injection
 * and prototype pollution across `req.body`, `req.query`, and `req.params`.
 */
export function sanitizeInput(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query) as Request['query'];
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params) as Request['params'];
  }
  next();
}

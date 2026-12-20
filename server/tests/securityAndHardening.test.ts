import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createErrorHandler } from '../src/middleware/errorHandler';
import { sanitizeValue } from '../src/middleware/sanitizeInput';
import { createLogger } from '../src/utils/logger';

describe('Security & reliability hardening', () => {
  it('strips NoSQL operator keys and prototype-pollution keys while preserving legitimate values', () => {
    const dirty = JSON.parse(
      '{"serviceId":{"$ne":""},"name":"payments.v1","nested":{"$gt":0,"a.b":"x","ok":true},"__proto__":{"polluted":true},"records":[{"$where":"1==1","endpoint":"/v1/a.b"}]}',
    ) as Record<string, unknown>;

    const clean = sanitizeValue(dirty) as Record<string, unknown>;
    expect(clean.serviceId).toEqual({});
    expect(clean.name).toBe('payments.v1');
    expect(clean.nested).toEqual({ ok: true });
    expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
    expect(clean.records).toEqual([{ endpoint: '/v1/a.b' }]);
  });

  it('enforces configured CORS allowlist and rejects disallowed origins', async () => {
    const app = createApp({
      environment: 'test',
      clientOrigin: 'http://localhost:5173',
      getDbHealth: () => ({ status: 'connected', readyState: 1, name: 'sunsetops' }),
    });

    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const disallowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns 413 PAYLOAD_TOO_LARGE when JSON body exceeds upload size limit', async () => {
    const app = createApp({
      environment: 'test',
      getDbHealth: () => ({ status: 'connected', readyState: 1, name: 'sunsetops' }),
    });

    const oversizedPayload = {
      project: 'p',
      environment: 'production',
      monitoringSource: 'gw',
      observationStart: '2026-12-01T00:00:00.000Z',
      observationEnd: '2026-12-16T00:00:00.000Z',
      coveredServiceIds: ['svc-1'],
      coverageComplete: true,
      records: [{ pad: 'x'.repeat(2_200_000) }],
    };

    const res = await request(app).post('/api/traffic/imports').send(oversizedPayload);
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('enforces API rate limits and emits standard RateLimit headers', async () => {
    const app = createApp({
      environment: 'test',
      rateLimit: { enabled: true, windowMs: 60_000, maxRequests: 2 },
      getDbHealth: () => ({ status: 'connected', readyState: 1, name: 'sunsetops' }),
    });

    const r1 = await request(app).get('/api/does-not-exist-1');
    expect(r1.status).toBe(404);
    expect(r1.headers['ratelimit-limit']).toBe('2');
    expect(r1.headers['ratelimit-remaining']).toBe('1');

    const r2 = await request(app).get('/api/does-not-exist-2');
    expect(r2.status).toBe(404);
    expect(r2.headers['ratelimit-remaining']).toBe('0');

    const r3 = await request(app).get('/api/does-not-exist-3');
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(r3.headers['retry-after']).toBeTruthy();
  });

  it('omits sensitive error details and stack traces in production error responses', async () => {
    const testApp = express();
    testApp.get('/boom', () => {
      throw new Error('mongodb://admin:supersecret@10.0.0.5:27017 failed');
    });
    testApp.use(createErrorHandler(createLogger({ level: 'silent' }), false));

    const res = await request(testApp).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('An unexpected internal error occurred');
    expect(JSON.stringify(res.body)).not.toContain('supersecret');
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });
});

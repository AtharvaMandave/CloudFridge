import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { parseEnv } from '../src/config/env';
import entryApp from '../src/index';

describe('GET /api/health', () => {
  it('returns 200 ok with db=connected when MongoDB is connected', async () => {
    const app = createApp({
      environment: 'test',
      getDbHealth: () => ({
        status: 'connected',
        readyState: 1,
        name: 'sunsetops',
      }),
    });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.body).toMatchObject({
      status: 'ok',
      db: 'connected',
      service: 'sunsetops-api',
      version: '0.1.0',
      environment: 'test',
      database: {
        status: 'connected',
        readyState: 1,
        name: 'sunsetops',
      },
    });
    expect(typeof response.body.timestamp).toBe('string');
    expect(typeof response.body.uptimeSeconds).toBe('number');
  });

  it('returns 500 error with explanatory message when MongoDB is disconnected', async () => {
    const app = createApp({
      environment: 'test',
      getDbHealth: () => ({
        status: 'disconnected',
        readyState: 0,
        name: null,
      }),
    });

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({
      status: 'error',
      db: 'disconnected',
      service: 'sunsetops-api',
      database: {
        status: 'disconnected',
        readyState: 0,
        name: null,
      },
    });
    expect(response.body.error).toMatch(/disconnected/i);
  });

  it('exports the Express app from src/index.ts without side effects for Supertest', async () => {
    const response = await request(entryApp).get('/api/health');

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({
      status: 'error',
      db: 'disconnected',
    });
  });

  it('returns structured 404 JSON for unknown routes', async () => {
    const app = createApp({
      environment: 'test',
      getDbHealth: () => ({
        status: 'connected',
        readyState: 1,
        name: 'sunsetops',
      }),
    });

    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: {
        code: 'NOT_FOUND',
      },
    });
    expect(typeof response.body.error.message).toBe('string');
    expect(typeof response.body.error.requestId).toBe('string');
  });
});

describe('Environment configuration validation', () => {
  it('parses valid environment variables with defaults', () => {
    const parsed = parseEnv({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/sunsetops',
    });

    expect(parsed).toEqual({
      NODE_ENV: 'development',
      PORT: 4000,
      MONGODB_URI: 'mongodb://127.0.0.1:27017/sunsetops',
      CLIENT_ORIGIN: 'http://localhost:5173',
      LOG_LEVEL: 'info',
    });
  });

  it('rejects missing or invalid MONGODB_URI and PORT', () => {
    expect(() => parseEnv({})).toThrow(/MONGODB_URI/);
    expect(() =>
      parseEnv({
        MONGODB_URI: 'http://localhost:27017/sunsetops',
        PORT: '99999',
      }),
    ).toThrow(/Invalid server environment configuration/);
  });
});

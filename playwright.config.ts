import { defineConfig, devices } from '@playwright/test';

const E2E_API_PORT = 4010;
const E2E_CLIENT_PORT = 5179;
export const E2E_MONGODB_URI =
  process.env.E2E_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/sunsetops_e2e_test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${E2E_CLIENT_PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    headless: true,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
  ],
  webServer: [
    {
      command: 'npx tsx server/src/index.ts',
      url: `http://localhost:${E2E_API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(E2E_API_PORT),
        MONGODB_URI: E2E_MONGODB_URI,
        CLIENT_ORIGIN: `http://localhost:${E2E_CLIENT_PORT}`,
        RATE_LIMIT_WINDOW_MS: '60000',
        RATE_LIMIT_MAX_REQUESTS: '1000',
      },
    },
    {
      command: `npm --workspace=client exec -- vite --port ${E2E_CLIENT_PORT} --strictPort`,
      url: `http://localhost:${E2E_CLIENT_PORT}`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        VITE_PORT: String(E2E_CLIENT_PORT),
        VITE_API_TARGET: `http://localhost:${E2E_API_PORT}`,
      },
    },
  ],
});

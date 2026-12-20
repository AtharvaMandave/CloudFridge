import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import mongoose from 'mongoose';

const E2E_MONGODB_URI =
  process.env.E2E_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/sunsetops_e2e_test';

async function resetIsolatedE2eDatabase(): Promise<void> {
  if (!E2E_MONGODB_URI.includes('sunsetops_e2e_test')) {
    throw new Error(`Refusing to drop non-E2E database: ${E2E_MONGODB_URI}`);
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(E2E_MONGODB_URI);
  }
  await mongoose.connection.dropDatabase();
}

test.describe('SunsetOps end-to-end decommissioning workflows', () => {
  test.beforeEach(async ({ page }) => {
    await resetIsolatedE2eDatabase();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Overview Dashboard' })).toBeVisible();
  });

  test.afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      if (E2E_MONGODB_URI.includes('sunsetops_e2e_test')) {
        await mongoose.connection.dropDatabase();
      }
      await mongoose.disconnect();
    }
  });

  test('1. Loads ShopSphere sample project and runs a BLOCKED assessment for payment-v1', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Load Sample Project' }).click();
    await expect(page.getByText(/Loaded sample project shopsphere/i)).toBeVisible();

    await expect(page.locator('#global-project-select')).toHaveValue('shopsphere');
    await expect(page.locator('#global-env-select')).toHaveValue('production');

    await page.getByRole('link', { name: 'Retirement Assessment', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Retirement Assessment' })).toBeVisible();

    await page.locator('#assess-service').selectOption('payment-v1');
    await page.getByRole('button', { name: 'Run Assessment' }).click();

    await expect(page.getByText('BLOCKED', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Blocking Conditions/i)).toBeVisible();
    await expect(page.getByText(/external-partner-pos/i).first()).toBeVisible();
  });

  test('2. Evaluates notification-service and reports INSUFFICIENT_EVIDENCE for incomplete coverage', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Load Sample Project' }).click();
    await expect(page.getByText(/Loaded sample project shopsphere/i)).toBeVisible();

    await page.getByRole('link', { name: 'Retirement Assessment', exact: true }).click();
    await page.locator('#assess-service').selectOption('notification-service');
    await page.getByRole('button', { name: 'Run Assessment' }).click();

    await expect(page.getByText('INSUFFICIENT_EVIDENCE', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Coverage/i).first()).toBeVisible();
  });

  test('3. Removes payment-v1 dependencies, imports complete zero-traffic coverage, and produces ELIGIBLE_FOR_REVIEW', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Load Sample Project' }).click();
    await expect(page.getByText(/Loaded sample project shopsphere/i)).toBeVisible();

    // Remove both declared dependencies targeting payment-v1 via Services page
    await page.getByRole('link', { name: 'Projects & Services', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Projects & Service Registry' })).toBeVisible();

    await page
      .getByRole('button', { name: 'Remove dependency mobile-app-v1 to payment-v1' })
      .click();
    await page.getByRole('button', { name: 'Remove Dependency', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Remove dependency mobile-app-v1 to payment-v1' }),
    ).toHaveCount(0);

    await page
      .getByRole('button', { name: 'Remove dependency refund-worker to payment-v1' })
      .click();
    await page.getByRole('button', { name: 'Remove Dependency', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Remove dependency refund-worker to payment-v1' }),
    ).toHaveCount(0);

    // Switch workspace environment to staging and upload Scenario C zero-traffic complete coverage
    await page.locator('#global-env-select').selectOption('staging');
    await page.getByRole('link', { name: 'Traffic Explorer', exact: true }).click();

    const scenarioCJson = readFileSync(
      path.resolve(process.cwd(), 'samples', 'shopsphere-scenario-c-complete-zero.json'),
      'utf8',
    );
    await page.locator('#traffic-json-input').fill(scenarioCJson);
    await page.getByRole('button', { name: 'Upload & Validate Traffic' }).click();
    await expect(page.getByText(/Coverage Established:\s*Yes/i)).toBeVisible();

    // Run assessment across the matching complete 15-day staging window (2026-12-05 .. 2026-12-19)
    await page.getByRole('link', { name: 'Retirement Assessment', exact: true }).click();
    await page.locator('#assess-service').selectOption('payment-v1');
    await page.locator('#assess-start').fill('2026-12-05');
    await page.locator('#assess-end').fill('2026-12-19');
    await page.locator('#assess-days').fill('14');
    await page.getByRole('button', { name: 'Run Assessment' }).click();

    await expect(page.getByText('ELIGIBLE_FOR_REVIEW', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Human Review Required/i)).toBeVisible();
  });

  test('4. Rejects malformed JSON and schema-invalid traffic uploads, then recovers with a valid import', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Load Sample Project' }).click();
    await expect(page.getByText(/Loaded sample project shopsphere/i)).toBeVisible();

    await page.getByRole('link', { name: 'Traffic Explorer', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Traffic Explorer' })).toBeVisible();

    // Step A: Client-side malformed JSON rejection
    await page.locator('#traffic-json-input').fill('{ "project": "shopsphere", invalid }');
    await page.getByRole('button', { name: 'Upload & Validate Traffic' }).click();
    await expect(page.getByText('JSON Parse Error')).toBeVisible();

    // Step B: Backend Zod schema validation rejection
    await page
      .locator('#traffic-json-input')
      .fill(JSON.stringify({ project: 'shopsphere', environment: 'production' }));
    await page.getByRole('button', { name: 'Upload & Validate Traffic' }).click();
    await expect(page.getByText('Import Rejected')).toBeVisible();

    // Step C: Recover by uploading a valid traffic evidence payload
    const validRecoveryPayload = {
      project: 'shopsphere',
      environment: 'staging',
      monitoringSource: 'e2e-recovery-probe',
      observationStart: '2026-12-05T00:00:00.000Z',
      observationEnd: '2026-12-20T00:00:00.000Z',
      coveredServiceIds: ['payment-v2'],
      coverageComplete: true,
      records: [
        {
          requestId: 'e2e-rec-001',
          timestamp: '2026-12-10T12:00:00.000Z',
          sourceServiceId: 'checkout-web',
          targetServiceId: 'payment-v2',
          method: 'POST',
          endpoint: '/api/v2/payments',
          statusCode: 200,
        },
      ],
    };

    await page.locator('#traffic-json-input').fill(JSON.stringify(validRecoveryPayload, null, 2));
    await page.getByRole('button', { name: 'Upload & Validate Traffic' }).click();

    await expect(page.getByText('JSON Parse Error')).toHaveCount(0);
    await expect(page.getByText('Import Rejected')).toHaveCount(0);
    await expect(page.getByText(/Inserted:\s*1/i)).toBeVisible();
    await expect(page.getByText(/Coverage Established:\s*Yes/i)).toBeVisible();
  });
});

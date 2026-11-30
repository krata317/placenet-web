import { defineConfig } from '@playwright/test';

/**
 * Browser tests run against a live stack (API on :4000, web on :5173) and use
 * the locally installed Chrome, so no browser download is needed:
 *
 *   npm run db:seed
 *   E2E_STUDENT_CODE=<code> npm run test:e2e
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
});

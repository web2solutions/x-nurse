import { defineConfig, devices } from '@playwright/test';
import BrowserReporter from './tools/e2e/src/browser-reporter';
import base from './playwright.config';

// 010/T-011: real browser acceptance for the Bun-hosted development stack. The normal,
// empty-catalog and guide-seed configurations retain Node production-host acceptance.
if (process.env.E2E_APPLICATION_RUNTIME !== 'bun' || process.env.E2E_SITE_PRODUCTION === '1') {
  throw new Error('Development smoke requires E2E_APPLICATION_RUNTIME=bun and E2E_SITE_PRODUCTION=0.');
}

export default defineConfig({
  ...base,
  testDir: 'e2e/development',
  testIgnore: [],
  retries: 0,
  workers: 1,
  reporter: BrowserReporter.reporters('playwright-report-development'),
  projects: [{ name: 'development', use: { ...devices['Desktop Chrome'] }, testIgnore: [] }],
});

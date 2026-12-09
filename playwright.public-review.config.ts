import { defineConfig } from '@playwright/test';

/** Read-only review of an already-running real site; no seeds or shared database writes. */
export default defineConfig({
  testDir: './e2e',
  testMatch: 'public-route-interactions.spec.ts',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: { browserName: 'chromium', trace: 'retain-on-failure' },
});

import { defineConfig, devices } from '@playwright/test';
import { origins, ports } from './e2e/origins';

// XNU-112: the empty-catalog suite. Run it with `pnpm e2e:empty-catalog`, which migrates the
// isolated database and points DATABASE_URL at it before this file loads. Real screens, real
// API, real Postgres, as in playwright.config.ts, on a database where nothing is published.
if (process.env.E2E_SUITE !== 'empty-catalog') {
  throw new Error('Run the empty-catalog suite with `pnpm e2e:empty-catalog`.');
}

const env = {
  ...process.env,
  API_PORT: String(ports.api),
  API_ORIGIN: origins.api,
  APP_ORIGIN: origins.web,
  BACKOFFICE_ORIGIN: origins.backoffice,
  APP_URL: origins.web,
  SITE_URL: origins.site,
  NEXT_PUBLIC_APP_URL: origins.web,
  NEXT_PUBLIC_SITE_URL: origins.site,
  ALLOWED_ORIGINS: [origins.web, origins.site].join(','),
  ATTEMPT_LIMIT_SCALE: '50',
  GUIDE_SEED: 'off',
} as Record<string, string>;

const siteMode = process.env.E2E_SITE_PRODUCTION === '1' ? 'start' : 'dev --webpack';

export default defineConfig({
  testDir: 'e2e/empty-catalog',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report-empty-catalog' }]]
    : 'list',
  expect: { timeout: 15_000 },
  use: {
    baseURL: origins.web,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Never reuse a running server: one started by the main suite reads the shared database.
  webServer: [
    {
      command: 'pnpm --filter @x-nurse/api start',
      url: `${origins.api}/v1/health`,
      env,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @x-nurse/web exec vite --host 127.0.0.1 --port ${ports.web} --strictPort`,
      url: origins.web,
      env,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @x-nurse/site exec next ${siteMode} --hostname 127.0.0.1 --port ${ports.site}`,
      url: `${origins.site}/calculadoras`,
      env: process.env.E2E_SITE_PRODUCTION === '1' ? { ...env, NODE_ENV: 'production' } : env,
      reuseExistingServer: false,
      // A cold Next compile on a busy machine can take more than two minutes.
      timeout: 180_000,
    },
  ],
});

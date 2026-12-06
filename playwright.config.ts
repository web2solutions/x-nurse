import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Local runs read the same .env as `pnpm dev`; values already set (CI) win.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

// The public site port; E2E_SITE_PORT moves it when another checkout already serves 3100.
const sitePort = process.env.E2E_SITE_PORT ?? '3100';

// End-to-end proof of AGENTS.md section 9: real screen, real API, real Postgres.
// Locally `pnpm dev` (or these web servers) must run against the Docker database;
// CI starts Postgres as a service, migrates, and lets Playwright start the servers.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:5176',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @x-nurse/api start',
      url: 'http://127.0.0.1:8788/v1/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @x-nurse/web dev',
      url: 'http://127.0.0.1:5176',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @x-nurse/backoffice-web dev',
      url: 'http://127.0.0.1:5177',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @x-nurse/site exec next dev --hostname 127.0.0.1 --port ${sitePort}`,
      url: `http://127.0.0.1:${sitePort}/calculadoras`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});

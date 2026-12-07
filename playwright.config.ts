import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { origins, ports } from './e2e/origins';

// Local runs read the same .env as `pnpm dev`; values already set (CI) win.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
  // Decision 0012: a .env made before HEALTH_DATA_KEY existed gets one, as `pnpm dev` does.
  if (!process.env.HEALTH_DATA_KEY) {
    process.env.HEALTH_DATA_KEY = randomBytes(32).toString('base64');
    appendFileSync('.env', `\nHEALTH_DATA_KEY=${process.env.HEALTH_DATA_KEY}\n`);
  }
}

// Every server gets the ports from e2e/origins.ts, and the API trusts exactly those origins.
const env = {
  ...process.env,
  API_PORT: String(ports.api),
  API_ORIGIN: origins.api,
  APP_ORIGIN: origins.web,
  ALLOWED_ORIGINS: [origins.web, origins.backoffice, origins.site].join(','),
  // XNU-93: an automated suite exceeds the human-scale per-address mail budgets from the
  // single loopback address on the shared database (20 recovery mails / 15 min / address,
  // 002/FR-021). The e2e API raises ONLY the mail budgets (sign_up, confirm, recovery) 50x;
  // the limiter mechanism stays real and the sign-in, follow_request and comment budgets
  // keep production values, so the suite still proves the limiter (007/AC-008.9, AC-008.12).
  ATTEMPT_LIMIT_SCALE: '50',
} as Record<string, string>;

// End-to-end proof of AGENTS.md section 9: real screen, real API, real Postgres.
// Locally `pnpm dev` (or these web servers) must run against the Docker database, migrated with
// `pnpm db:migrate` after each new migration;
// CI starts Postgres as a service, migrates, and lets Playwright start the servers.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // Password hashing and a cold Vite make the first answers slow on a busy machine; a
  // 15-second assertion wait keeps the suite stable without hiding a missing element.
  expect: { timeout: 15_000 },
  use: {
    baseURL: origins.web,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @x-nurse/api start',
      url: `${origins.api}/v1/health`,
      env,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @x-nurse/web exec vite --host 127.0.0.1 --port ${ports.web} --strictPort`,
      url: origins.web,
      env,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @x-nurse/backoffice-web exec vite --host 127.0.0.1 --port ${ports.backoffice} --strictPort`,
      url: origins.backoffice,
      env,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `pnpm --filter @x-nurse/site exec next dev --hostname 127.0.0.1 --port ${ports.site}`,
      url: `${origins.site}/calculadoras`,
      env,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});

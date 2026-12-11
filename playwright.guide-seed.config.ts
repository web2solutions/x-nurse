import { defineConfig, devices } from '@playwright/test';
import { origins, ports } from './e2e/origins';

// XNU-135 (must-fix 2): the guide-seed suite. Run it with `pnpm e2e:guide-seed`, which creates
// and migrates an isolated database and points DATABASE_URL at it before this file loads.
// Unlike the main suite, GUIDE_SEED stays ON so the API server seeds the peptide guide on
// boot — the real serve.ts path — and the specs prove the imported guide renders UI → API →
// Postgres with zero e2e rows in the public catalog (AGENTS.md section 9, 006/NFR-005).
if (process.env.E2E_SUITE !== 'guide-seed') {
  throw new Error('Run the guide-seed suite with `pnpm e2e:guide-seed`.');
}
if (process.env.GUIDE_SEED === 'off') {
  throw new Error('The guide-seed suite needs GUIDE_SEED on; do not set GUIDE_SEED=off.');
}

const env = {
  ...process.env,
  API_PORT: String(ports.api),
  API_ORIGIN: origins.api,
  APP_ORIGIN: origins.web,
  BACKOFFICE_ORIGIN: origins.backoffice,
  ALLOWED_ORIGINS: [origins.web, origins.site].join(','),
  ATTEMPT_LIMIT_SCALE: '50',
} as Record<string, string>;

export default defineConfig({
  testDir: 'e2e/guide-seed',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report-guide-seed' }]]
    : 'list',
  expect: { timeout: 15_000 },
  use: {
    baseURL: origins.web,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Never reuse a running server: one started by another suite may read another database or
  // run with GUIDE_SEED off.
  webServer: [
    {
      command: 'pnpm --filter @x-nurse/api start',
      url: `${origins.api}/v1/health`,
      env,
      reuseExistingServer: false,
      // Seeding 102 guides on boot takes longer than an empty start.
      timeout: 180_000,
    },
    {
      command: `pnpm --filter @x-nurse/site exec next ${process.env.E2E_SITE_PRODUCTION === '1' ? 'start' : 'dev'} --hostname 127.0.0.1 --port ${ports.site}`,
      url: `${origins.site}/calculadoras`,
      env,
      reuseExistingServer: false,
      // A cold Next compile on a busy machine can take more than two minutes.
      timeout: 180_000,
    },
  ],
});

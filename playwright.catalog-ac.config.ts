import './tools/tooling/optional-env.mjs';
import { defineConfig, devices } from '@playwright/test';
import SeedTests from './tools/affected/src/seed-tests';
import BrowserReporter from './tools/e2e/src/browser-reporter';
import EngineeringProcess from './tools/tooling/engineering-process.mjs';
import { origins, ports } from './e2e/origins';
import assertProductionSiteStamp from './tools/e2e/src/assert-production-site-stamp';
import IsolatedServices from './tools/e2e/src/isolated-services';

// XNU-72: the home-and-catalog acceptance criteria of spec 005 (T-008/T-009). Run it with
// `bun run e2e:catalog-ac`, which creates and migrates an isolated database and points
// DATABASE_URL at it before this file loads. AC-002.1 pins the exact published count "3", so
// this suite owns a database no other suite publishes into; the shared e2e database always
// holds products other suites published. Real screens, real API, real Postgres. The tagged
// site cache stays off here, as in the main config: these tests write beside the publish flow.
if (process.env.E2E_SUITE !== 'catalog-ac') {
  throw new Error('Run the catalog-ac suite with `bun run e2e:catalog-ac`.');
}

const tooling = new EngineeringProcess();
const env = {
  ...process.env,
  ...IsolatedServices.of(origins.site),
  API_PORT: String(ports.api),
  API_ORIGIN: origins.api,
  APP_ORIGIN: origins.web,
  BACKOFFICE_ORIGIN: origins.backoffice,
  APP_URL: origins.web,
  SITE_URL: origins.site,
  NEXT_PUBLIC_APP_URL: origins.web,
  NEXT_PUBLIC_SITE_URL: origins.site,
  NEXT_PUBLIC_API_URL: origins.api,
  VITE_API_URL: origins.api,
  ALLOWED_ORIGINS: [origins.site, origins.web].join(','),
  ATTEMPT_LIMIT_SCALE: '50',
  SITE_REFRESH_SECRET: process.env.SITE_REFRESH_SECRET
    ?? 'e2e-local-only-site-refresh-secret-0123456789abcdef',
  // These tests drive the publish flow themselves, so the site reads stay uncached here; the
  // dedicated site-cache suite (bun run e2e:site-cache) owns the cached production read path.
  SITE_PUBLIC_READS_CACHE: 'off',
} as Record<string, string>;

const siteMode = process.env.E2E_SITE_PRODUCTION === '1' ? 'start' : 'dev --webpack';
assertProductionSiteStamp(origins);

export default defineConfig({
  testDir: 'e2e/catalog-ac',
  // 026/FR-014: `bun run e2e:seed` runs these.
  testIgnore: SeedTests.ignored(),
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: BrowserReporter.reporters('playwright-report-catalog-ac'),
  expect: { timeout: 15_000 },
  use: {
    baseURL: origins.site,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Never reuse a running server: one started by another suite reads another database.
  webServer: [
    {
      ...tooling.vite('web', env, ports.web),
      url: origins.web,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.api(env),
      url: `${origins.api}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.site(process.env.E2E_SITE_PRODUCTION === '1' ? { ...env, NODE_ENV: 'production' } : env, siteMode, ports.site),
      url: `${origins.site}/pt/calculators`,
      reuseExistingServer: false,
      // A cold Next compile on a busy machine can take more than two minutes; parallel local
      // e2e runs push it past three.
      timeout: 300_000,
    },
  ],
});

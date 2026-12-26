import './tools/tooling/optional-env.mjs';
import { defineConfig, devices } from '@playwright/test';
import BrowserReporter from './tools/e2e/src/browser-reporter';
import EngineeringProcess from './tools/tooling/engineering-process.mjs';
import { origins, ports } from './e2e/origins';
import assertProductionSiteStamp from './tools/e2e/src/assert-production-site-stamp';
import IsolatedServices from './tools/e2e/src/isolated-services';

// XNU-112: the empty-catalog suite. Run it with `bun run e2e:empty-catalog`, which migrates the
// isolated database and points DATABASE_URL at it before this file loads. Real screens, real
// API, real Postgres, as in playwright.config.ts, on a database where nothing is published.
if (process.env.E2E_SUITE !== 'empty-catalog') {
  throw new Error('Run the empty-catalog suite with `bun run e2e:empty-catalog`.');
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
  ALLOWED_ORIGINS: [origins.web, origins.site].join(','),
  ATTEMPT_LIMIT_SCALE: '50',
  GUIDE_SEED: 'off',
  // XNU-156: same deterministic CI-only secret as playwright.config.ts, so the API's
  // fail-closed boot (SITE_REFRESH_SECRET required) starts on every suite, not only the main
  // one; CI exports no secret of its own.
  SITE_REFRESH_SECRET: process.env.SITE_REFRESH_SECRET
    ?? 'e2e-local-only-site-refresh-secret-0123456789abcdef',
  // XNU-165: this suite asserts the empty-catalog states on a live database; reads stay
  // no-store here, as in the main suite.
  SITE_PUBLIC_READS_CACHE: 'off',
} as Record<string, string>;

const siteMode = process.env.E2E_SITE_PRODUCTION === '1' ? 'start' : 'dev --webpack';
assertProductionSiteStamp(origins);

export default defineConfig({
  testDir: 'e2e/empty-catalog',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: BrowserReporter.reporters('playwright-report-empty-catalog'),
  expect: { timeout: 15_000 },
  use: {
    baseURL: origins.web,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Never reuse a running server: one started by the main suite reads the shared database.
  webServer: [
    {
      ...tooling.api(env),
      url: `${origins.api}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.vite('web', env, ports.web),
      url: origins.web,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.site(process.env.E2E_SITE_PRODUCTION === '1' ? { ...env, NODE_ENV: 'production' } : env, siteMode, ports.site),
      url: `${origins.site}/calculadoras`,
      reuseExistingServer: false,
      // A cold Next compile on a busy machine can take more than two minutes.
      timeout: 180_000,
    },
  ],
});

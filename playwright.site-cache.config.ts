import './tools/tooling/optional-env.mjs';
import { defineConfig, devices } from '@playwright/test';
import BrowserReporter from './tools/e2e/src/browser-reporter';
import EngineeringProcess from './tools/tooling/engineering-process.mjs';
import { origins, ports } from './e2e/origins';
import assertProductionSiteStamp from './tools/e2e/src/assert-production-site-stamp';
import IsolatedServices from './tools/e2e/src/isolated-services';

// XNU-165: the site-cache suite. Run it with `bun run e2e:site-cache`, which creates and
// migrates an isolated database and points DATABASE_URL at it before this file loads. Unlike
// every other suite, the site's tagged data cache stays ON here: this is the production read
// path (005/FR-019, T-026) and the specs prove AC-019.1 (a publish revalidates the cached read)
// and AC-019.2 (a missed write is picked up by the 60-second self-revalidate). Real screens,
// real API, real Postgres, on a database no other suite touches.
if (process.env.E2E_SUITE !== 'site-cache') {
  throw new Error('Run the site-cache suite with `bun run e2e:site-cache`.');
}

const production = process.env.E2E_SITE_PRODUCTION === '1';
// 035/AC-016.3: two instances of one production build, as on the server. The development server
// allows one process for each folder, so there the suite has one instance.
const sites = production ? [ports.site, ports.secondSite] : [ports.site];

const tooling = new EngineeringProcess();
const env = {
  ...process.env,
  ...IsolatedServices.of(origins.site),
  SITE_INTERNAL_URL: sites.map((port) => `http://127.0.0.1:${port}`).join(','),
  API_PORT: String(ports.api),
  API_ORIGIN: origins.api,
  APP_ORIGIN: origins.web,
  BACKOFFICE_ORIGIN: origins.backoffice,
  APP_URL: origins.web,
  // 035/FR-003: the public address answers nothing here, so this suite passes only when the
  // signed refresh goes to the internal addresses, which SITE_INTERNAL_URL lists.
  SITE_URL: 'https://site.invalid',
  NEXT_PUBLIC_APP_URL: origins.web,
  NEXT_PUBLIC_SITE_URL: origins.site,
  NEXT_PUBLIC_API_URL: origins.api,
  VITE_API_URL: origins.api,
  ALLOWED_ORIGINS: [origins.backoffice, origins.site].join(','),
  ATTEMPT_LIMIT_SCALE: '50',
  // XNU-156: same deterministic CI-only secret as playwright.config.ts, so the API's
  // fail-closed boot (SITE_REFRESH_SECRET required) starts on every suite, not only the main
  // one; CI exports no secret of its own.
  SITE_REFRESH_SECRET: process.env.SITE_REFRESH_SECRET
    ?? 'e2e-local-only-site-refresh-secret-0123456789abcdef',
  // Deliberately no SITE_PUBLIC_READS_CACHE: this suite keeps the tagged data cache on, the
  // production default; e2e/site-cache/tagged-cache.spec.ts is the proof that owns it.
} as Record<string, string>;

// 039: the public reads go through a real Redis. Its answers live less than the 60 seconds after
// which the site reads again by itself, so a write that nobody announced is found as soon.
Object.assign(env, {
  REDIS_URL: process.env.REDIS_URL ?? 'redis://127.0.0.1:6399',
  READ_CACHE_SECONDS: '30',
  RELEASE_ID: `site-cache-${ports.api}`,
});
// 039/FR-001: as on the server, one instance keeps the pages. The runner empties the directory.
const siteEnv = (port: number) => ({
  ...env,
  ...(production ? { NODE_ENV: 'production' } : {}),
  PORT: String(port),
  SITE_PAGES_DIR: production && port === ports.site ? process.env.SITE_PAGES_DIR ?? '' : '',
});

const siteMode = production ? 'start' : 'dev --webpack';
assertProductionSiteStamp(origins);

export default defineConfig({
  testDir: 'e2e/site-cache',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: BrowserReporter.reporters('playwright-report-site-cache'),
  expect: { timeout: 15_000 },
  use: {
    baseURL: origins.backoffice,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Never reuse a running server: one started by another suite reads another database and may
  // run with the tagged data cache off.
  webServer: [
    {
      ...tooling.api(env),
      url: `${origins.api}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.vite('backoffice-web', env, ports.backoffice),
      url: origins.backoffice,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    ...sites.map((port) => ({
      ...tooling.site(siteEnv(port), siteMode, port),
      url: `http://127.0.0.1:${port}/calculadoras`,
      reuseExistingServer: false,
      // A cold Next compile on a busy machine can take more than two minutes.
      timeout: 180_000,
    })),
  ],
});

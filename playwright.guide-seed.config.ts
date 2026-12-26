import './tools/tooling/optional-env.mjs';
import { defineConfig, devices } from '@playwright/test';
import BrowserReporter from './tools/e2e/src/browser-reporter';
import EngineeringProcess from './tools/tooling/engineering-process.mjs';
import { origins, ports } from './e2e/origins';
import assertProductionSiteStamp from './tools/e2e/src/assert-production-site-stamp';
import IsolatedServices from './tools/e2e/src/isolated-services';

// XNU-135 (must-fix 2): the guide-seed suite. Run it with `bun run e2e:guide-seed`, which creates
// and migrates an isolated database and points DATABASE_URL at it before this file loads.
// Unlike the main suite, GUIDE_SEED stays ON so the API server seeds the peptide guide on
// boot — the real serve.ts path — and the specs prove the imported guide renders UI → API →
// Postgres with zero e2e rows in the public catalog (AGENTS.md section 9, 006/NFR-005).
if (process.env.E2E_SUITE !== 'guide-seed') {
  throw new Error('Run the guide-seed suite with `bun run e2e:guide-seed`.');
}
if (process.env.GUIDE_SEED === 'off') {
  throw new Error('The guide-seed suite needs GUIDE_SEED on; do not set GUIDE_SEED=off.');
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
  // XNU-156: same deterministic CI-only secret as playwright.config.ts, so the API's
  // fail-closed boot (SITE_REFRESH_SECRET required) starts on every suite, not only the main
  // one; CI exports no secret of its own.
  SITE_REFRESH_SECRET: process.env.SITE_REFRESH_SECRET
    ?? 'e2e-local-only-site-refresh-secret-0123456789abcdef',
  // XNU-165: reads stay no-store here, as in the main suite; the site-cache suite owns the
  // cache-on proof.
  SITE_PUBLIC_READS_CACHE: 'off',
} as Record<string, string>;

assertProductionSiteStamp(origins);

export default defineConfig({
  testDir: 'e2e/guide-seed',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: BrowserReporter.reporters('playwright-report-guide-seed'),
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
      ...tooling.api(env),
      url: `${origins.api}/v1/health`,
      reuseExistingServer: false,
      // Seeding peptide guides plus compound guides takes longer than an empty start.
      timeout: 180_000,
    },
    {
      ...tooling.site(process.env.E2E_SITE_PRODUCTION === '1' ? { ...env, NODE_ENV: 'production' } : env, process.env.E2E_SITE_PRODUCTION === '1' ? 'start' : 'dev --webpack', ports.site),
      url: `${origins.site}/calculadoras`,
      reuseExistingServer: false,
      // A cold Next compile on a busy machine can take more than two minutes.
      timeout: 180_000,
    },
  ],
});

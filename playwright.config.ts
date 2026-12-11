import { existsSync } from 'node:fs';
import os from 'node:os';
import { defineConfig, devices } from '@playwright/test';
import { origins, ports } from './e2e/origins';
import PatternSource from './tools/name-guard/src/pattern-source';

// Local runs read the same .env as `pnpm dev`; values already set (CI) win.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

// Test-only identity proof: retain private CI/local patterns without logging them, and make
// the fictitious marker available to both browser-test fixtures and the actual API process.
const blockedMarker = process.env.E2E_PUBLIC_BLOCKED_NAME?.trim() || 'Public Test Publisher';
const privatePatterns = new PatternSource(process.env, os.homedir()).load() ?? [];
process.env.NAME_GUARD_PATTERNS = [...new Set([...privatePatterns, blockedMarker]
  .map((pattern) => pattern.trim()).filter(Boolean))].join('\n');
process.env.E2E_PUBLIC_BLOCKED_NAME = blockedMarker;

// XNU-135: a local run writes its seeds into its own database, xnurse_e2e_<E2E_PORT_OFFSET>,
// created and migrated by tools/e2e/local-database.mjs (`pnpm e2e`). Refuse a direct
// `playwright test` pointed anywhere else, so e2e data can never leak into the shared
// development database again. CI is exempt: its Postgres service is dedicated to the job.
if (!process.env.CI) {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname.slice(1);
  if (!/^xnurse_e2e_\d+$/u.test(database)) {
    throw new Error(
      `Refusing to run the e2e suites against the shared database "${database}"; use \`pnpm e2e\` (XNU-135).`,
    );
  }
}

// Every server gets the ports from e2e/origins.ts, and the API trusts exactly those origins.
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
  ALLOWED_ORIGINS: [origins.web, origins.backoffice, origins.site].join(','),
  // XNU-93: an automated suite exceeds the human-scale per-address mail budgets from the
  // single loopback address on the shared database (20 recovery mails / 15 min / address,
  // 002/FR-021). The e2e API raises ONLY the mail budgets (sign_up, confirm, recovery) 50x;
  // the limiter mechanism stays real and the sign-in, follow_request and comment budgets
  // keep production values, so the suite still proves the limiter (007/AC-008.9, AC-008.12).
  ATTEMPT_LIMIT_SCALE: '50',
  GUIDE_SEED: 'off',
} as Record<string, string>;

// A cached Turbopack development manifest can return 404 before reaching a published route.
// Webpack keeps development browser proof deterministic; production proof still uses start.
const siteMode = process.env.E2E_SITE_PRODUCTION === '1' ? 'start' : 'dev --webpack';

// End-to-end proof of AGENTS.md section 9: real screen, real API, real Postgres.
// Locally `pnpm dev` (or these web servers) must run against the Docker database, migrated with
// `pnpm db:migrate` after each new migration;
// CI starts Postgres as a service, migrates, and lets Playwright start the servers.
// Constitution XII: unit and integration suites (vitest) run locally on PGlite. This harness
// stays on real Postgres even locally because PGlite is in-process and single-connection: the
// API below starts as its own child process and the specs seed and verify over TCP with
// MIGRATION_DATABASE_URL, so one PGlite instance cannot serve both sides. Local runs isolate
// themselves on the shared container with E2E_PORT_OFFSET (e2e/origins.ts) and with a database
// of their own, xnurse_e2e_<offset> (XNU-135, tools/e2e/local-database.mjs).
export default defineConfig({
  testDir: 'e2e',
  // The empty-catalog suite needs a database with no published product: `pnpm e2e:empty-catalog`.
  // Both run under their own configs and databases: pnpm e2e:empty-catalog, pnpm e2e:guide-seed.
  testIgnore: ['empty-catalog/**', 'guide-seed/**'],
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
  // 003/FR-024: publishing a terms version changes what every account must accept, so that spec
  // runs in its own project once the rest of the suite is done.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // A project testIgnore replaces the top-level one, so it repeats those folders.
      testIgnore: ['empty-catalog/**', 'guide-seed/**', /legal-acceptance\.spec\.ts$/u],
    },
    {
      name: 'legal',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /legal-acceptance\.spec\.ts$/u,
      dependencies: ['chromium'],
    },
  ],
  // Never reuse a running server, not even locally (XNU-135): a server left over from another
  // checkout or an interrupted run can serve another database or another tree, and the suite
  // would prove nothing. An occupied port fails fast instead of being silently reused.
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
      command: `pnpm --filter @x-nurse/backoffice-web exec vite --host 127.0.0.1 --port ${ports.backoffice} --strictPort`,
      url: origins.backoffice,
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

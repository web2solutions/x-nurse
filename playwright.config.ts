import './tools/tooling/optional-env.mjs';
import os from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import SeedTests from './tools/affected/src/seed-tests';
import BrowserReporter from './tools/e2e/src/browser-reporter';
import EngineeringProcess from './tools/tooling/engineering-process.mjs';
import { origins, ports } from './e2e/origins';
import ensurePushTls from './e2e/push-tls.mjs';
import PatternSource from './tools/name-guard/src/pattern-source';
import assertProductionSiteStamp from './tools/e2e/src/assert-production-site-stamp';
import IsolatedServices from './tools/e2e/src/isolated-services';

// Test-only identity proof: retain private CI/local patterns without logging them, and make
// the fictitious marker available to both browser-test fixtures and the actual API process.
const blockedMarker = process.env.E2E_PUBLIC_BLOCKED_NAME?.trim() || 'Public Test Publisher';
const privatePatterns = new PatternSource(process.env, os.homedir()).load() ?? [];
process.env.NAME_GUARD_PATTERNS = [...new Set([...privatePatterns, blockedMarker]
  .map((pattern) => pattern.trim()).filter(Boolean))].join('\n');
process.env.E2E_PUBLIC_BLOCKED_NAME = blockedMarker;

// XNU-135: a local run writes its seeds into its own database, xnurse_e2e_<E2E_PORT_OFFSET>,
// created and migrated by tools/e2e/local-database.mjs (`bun run e2e`). Refuse a direct
// `playwright test` pointed anywhere else, so e2e data can never leak into the shared
// development database again. CI is exempt: its Postgres service is dedicated to the job.
if (!process.env.CI) {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname.slice(1);
  if (!/^xnurse_e2e_\d+$/u.test(database)) {
    throw new Error(
      `Refusing to run the e2e suites against the shared database "${database}"; use \`bun run e2e\` (XNU-135).`,
    );
  }
}

// Every server gets the ports from e2e/origins.ts, and the API trusts exactly those origins.
const tooling = new EngineeringProcess();
// 034/T-009: one isolated database keeps one authority across local reruns of the same suite.
process.env.LAKE_CUSTOMER_ROOT ??= join(os.tmpdir(), `x-nurse-lake-e2e-${process.env.E2E_PORT_OFFSET ?? '0'}`);
// XNU-62 (001/FR-047, 002/FR-011): the device-alerts job posts to a Web Push endpoint. The
// suites serve that endpoint from an in-process HTTPS stub (e2e/device-alerts.spec.ts) with a
// self-signed certificate, so the API must trust it (NODE_EXTRA_CA_CERTS) and a deterministic
// local-only VAPID pair keeps the signed push round-trip real. The certificate and key are
// generated on demand under e2e/fixtures/push-tls/ and never committed (*.pem is gitignored).
const pushTls = process.argv.includes('--list') ? undefined : ensurePushTls(new URL('.', import.meta.url).pathname);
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
  VITE_SITE_URL: origins.site,
  ALLOWED_ORIGINS: [origins.web, origins.backoffice, origins.site].join(','),
  // XNU-93: an automated suite exceeds the human-scale per-address mail budgets from the
  // single loopback address on the shared database (20 recovery mails / 15 min / address,
  // 002/FR-021). The e2e API raises ONLY the mail budgets (sign_up, confirm, recovery) 50x;
  // the limiter mechanism stays real and the sign-in, follow_request and comment budgets
  // keep production values, so the suite still proves the limiter (007/AC-008.9, AC-008.12).
  ATTEMPT_LIMIT_SCALE: '50',
  // 034/T-009: the real API and exporter test share the isolated database's private root.
  LAKE_CUSTOMER_ROOT: process.env.LAKE_CUSTOMER_ROOT,
  // 002/AC-021.2: the suite plays the proxy that sets this header; without it the socket counts.
  CLIENT_ADDRESS_HEADER: 'x-e2e-client-address',
  // XNU-156: the API signs site refresh calls and the site verifies the signature; CI has no
  // .env, so a deterministic local-only secret keeps the signed round-trip real there too.
  SITE_REFRESH_SECRET: process.env.SITE_REFRESH_SECRET
    ?? 'e2e-local-only-site-refresh-secret-0123456789abcdef',
  // XNU-165: these suites write beside the publish flow (the real seed command, direct SQL
  // fixtures), so the site's tagged data cache stays off here; the dedicated site-cache suite
  // (bun run e2e:site-cache) keeps it on and proves AC-019.1/AC-019.2 against the real cache.
  SITE_PUBLIC_READS_CACHE: 'off',
  // XNU-158: the hourly PTAX job reads this endpoint; the suite serves bulletins from an
  // in-process stub on this port (e2e/exchange-rate.spec.ts), so the job never leaves localhost.
  PTAX_URL: process.env.PTAX_URL ?? `http://127.0.0.1:${ports.ptaxStub}/ptax`,
  NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS ?? pushTls?.cert,
  PUSH_VAPID_PUBLIC_KEY: process.env.PUSH_VAPID_PUBLIC_KEY
    ?? 'BA8HKEBvf_AcK9i_hm3mYc4JJEYinK9aNAfFeDFERd_eZ2LwVkXEMu4xn8XqfFxZ9OveAw3rEX__bD_VMFudgRw',
  PUSH_VAPID_PRIVATE_KEY: process.env.PUSH_VAPID_PRIVATE_KEY
    ?? 'mcbduELAMAH0ksFlfPpqQr8ZBMzNO5byo2DGx0Z3TRc',
  PUSH_VAPID_SUBJECT: process.env.PUSH_VAPID_SUBJECT ?? 'mailto:e2e@x-nurse.test',
  // XNU-198: the label-photo proposal route reads this endpoint; the suite serves a fixed
  // extraction from an in-process stub on this port (e2e/label-photo-proposal.spec.ts), so no
  // suite ever sends label bytes to a real model.
  LABEL_READER_URL: process.env.LABEL_READER_URL ?? `http://127.0.0.1:${ports.labelReaderStub}/label`,
  LABEL_READER_KEY: process.env.LABEL_READER_KEY ?? 'e2e-local-only-label-reader-key',
  // 001/AC-001.2: Google verification and GIS stay inside the test process.
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? 'e2e-google-client',
  VITE_GOOGLE_CLIENT_ID: process.env.VITE_GOOGLE_CLIENT_ID ?? 'e2e-google-client',
  GOOGLE_TOKENINFO_URL: process.env.GOOGLE_TOKENINFO_URL
    ?? `http://127.0.0.1:${ports.googleStub}/tokeninfo`,
  VITE_GOOGLE_GIS_URL: process.env.VITE_GOOGLE_GIS_URL
    ?? `http://127.0.0.1:${ports.googleStub}/gsi/client`,
  GOOGLE_STUB_PORT: String(ports.googleStub),
  // 021/FR-010: the meal photo goes to a stub of its own (e2e/nutrition-meal-photo.spec.ts).
  MEAL_READER_URL: process.env.MEAL_READER_URL ?? `http://127.0.0.1:${ports.mealReaderStub}/meal`,
  MEAL_READER_KEY: process.env.MEAL_READER_KEY ?? 'e2e-local-only-meal-reader-key',
  MEAL_READER_FREE_URL: process.env.MEAL_READER_FREE_URL
    ?? `http://127.0.0.1:${ports.mealReaderStub}/free`,
  MEAL_READER_FREE_KEY: process.env.MEAL_READER_FREE_KEY ?? 'e2e-local-only-free-reader-key',
} as Record<string, string>;

// A cached Turbopack development manifest can return 404 before reaching a published route.
// Webpack keeps development browser proof deterministic; production proof still uses start.
const siteMode = process.env.E2E_SITE_PRODUCTION === '1' ? 'start' : 'dev --webpack';
assertProductionSiteStamp(origins);

// End-to-end proof of AGENTS.md section 9: real screen, real API, real Postgres.
// Locally `bun run dev` (or these web servers) must run against the Docker database, migrated with
// `bun run db:migrate` after each new migration;
// CI starts Postgres as a service, migrates, and lets Playwright start the servers.
// Constitution XII: unit and integration suites (bun:test) run locally on PGlite. This harness
// stays on real Postgres even locally because PGlite is in-process and single-connection: the
// API below starts as its own child process and the specs seed and verify over TCP with
// MIGRATION_DATABASE_URL, so one PGlite instance cannot serve both sides. Local runs isolate
// themselves on the shared container with E2E_PORT_OFFSET (e2e/origins.ts) and with a database
// of their own, xnurse_e2e_<offset> (XNU-135, tools/e2e/local-database.mjs).
const isolatedSuites = [
  'empty-catalog/**', 'guide-seed/**', 'development/**', 'site-cache/**', 'catalog-ac/**',
  '**/clinic-proof-capture.spec.ts',
  // 026/FR-014: `bun run e2e:seed` runs these.
  ...SeedTests.ignored(),
];
export default defineConfig({
  testDir: 'e2e',
  // The empty-catalog suite uses its own database: `bun run e2e:empty-catalog`.
  // Separate configs/databases: bun run e2e:empty-catalog and bun run e2e:guide-seed.
  // The site-cache suite (XNU-165) keeps the site's tagged data cache ON, so this
  // config — which turns it off — must not pick its spec up; only
  // playwright.site-cache.config.ts (bun run e2e:site-cache) may run it.
  // The catalog-ac suite (XNU-72) owns an isolated database with an exact published count;
  // `bun run e2e:catalog-ac` runs it, and this config must not pick its spec up.
  testIgnore: isolatedSuites,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: BrowserReporter.reporters('playwright-report'),
  // Password hashing and a cold Vite make the first answers slow on a busy machine; a
  // 15-second assertion wait keeps the suite stable without hiding a missing element.
  expect: { timeout: 15_000 },
  use: {
    baseURL: origins.web,
    trace: 'retain-on-failure',
    // Webpack compiles a site route on first visit; three workers can keep `load` waiting
    // after the HTML is already on screen.
    navigationTimeout: 90_000,
  },
  // 003/FR-024: publishing a terms version changes what every account must accept, so that spec
  // runs in its own project once the rest of the suite is done.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // A project testIgnore replaces the top-level one, so it repeats those folders.
      testIgnore: [...isolatedSuites, /legal-acceptance\.spec\.ts$/u],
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
      command: 'bun e2e/google-stub.mjs',
      url: `http://127.0.0.1:${ports.googleStub}/gsi/client`,
      reuseExistingServer: false,
      timeout: 15_000,
      env: {
        GOOGLE_STUB_PORT: String(ports.googleStub),
        GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
      },
    },
    {
      // 038/AC-015.1: the suite reads the steps of a request by the code that the screen shows.
      ...tooling.api({ ...env, API_TRACE_FILE: origins.traceFile }),
      url: `${origins.api}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.api({
        ...env,
        API_PORT: String(ports.apiWithoutMealReader),
        API_ORIGIN: origins.apiWithoutMealReader,
        MEAL_READER_URL: '',
        MEAL_READER_KEY: '',
        MEAL_READER_FREE_URL: '',
        MEAL_READER_FREE_KEY: '',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(ports.smtpSink),
        MAIL_FROM: 'no-reply@x-nurse.test',
        SECURITY_MAIL_TO: 'security@x-nurse.test',
      }),
      url: `${origins.apiWithoutMealReader}/v1/health`,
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
      ...tooling.vite('backoffice-web', env, ports.backoffice),
      url: origins.backoffice,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.vite('model', env, ports.model),
      url: origins.model,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      ...tooling.site(process.env.E2E_SITE_PRODUCTION === '1' ? { ...env, NODE_ENV: 'production' } : env, siteMode, ports.site),
      // Next is ready when it serves traffic; /v1/health proxies to the API health route.
      url: `${origins.site}/v1/health`,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 120_000,
    },
  ],
});

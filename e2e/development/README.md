# Bun development smoke

This dedicated suite covers 010/T-011 and 010/AC-002.1, AC-002.2, AC-005.1 and AC-007.1.
Run it only in an isolated checkout with the normal private database/mail configuration:

```sh
E2E_APPLICATION_RUNTIME=bun E2E_SITE_PRODUCTION=0 E2E_SUITE=development \
  rtk proxy bun run e2e --config playwright.development.config.ts
```

The local wrapper creates its own test database; the development suite adds 120 to the
configured port offset. The API and Next development server run under Bun, with the same
runtime assertions as the Node production-host suites. Playwright never reuses a server.

The test renders the public site, creates and confirms an account through the real screen,
saves a profile, reloads it, and verifies the persisted name in Postgres. It also appends a
unique custom CSS property to `apps/web/src/styles.css`, waits for Vite's actual stylesheet
update, and confirms the page and unsaved form state survived without a reload. A `finally`
block restores the exact original bytes and the test waits for the restored style too.
CI checks that the stylesheet has no diff after the suite. Do not run this source-editing
test concurrently with another task using the same checkout.

The native `watch-feedback.test.ts` separately exercises test-file edits, real reruns and
SIGINT shutdown. The complete Node application-host suites remain required; this smoke
does not replace any production acceptance case.

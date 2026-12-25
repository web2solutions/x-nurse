# Traceability 002: Platform backend

- **Spec:** [spec.md](spec.md)
- **Tasks:** [tasks.md](tasks.md)
- **Compiled:** 2026-12-16 (XNU-14), against `origin/main` at 696563ea

Every acceptance criterion of spec 002 mapped to the automated test that proves it.
Levels: **unit** (in-process), **integration** (real Postgres engine, PGlite locally,
PostgreSQL with row-level security in CI), **e2e** (Playwright: real screen, real API,
real Postgres). Integration suites run against PostgreSQL in CI; the e2e column names
the Playwright proof where one exists.

Spot-checked on 2026-12-16 in this worktree: `packages/contracts/src/openapi.test.ts`,
`packages/contracts/src/parse-body.test.ts`, `packages/domain/src/interpreter.test.ts`,
`packages/domain/src/stock-alerts.test.ts`, `packages/domain/src/session-policy.test.ts`,
`packages/adapters/src/audience.test.ts`, `packages/adapters/src/gmail-mailer.test.ts`,
`packages/adapters/src/customer-auth-flow.test.ts` — 34 tests, 0 failures. The remaining
rows name tests that run in the CI `checks` and `e2e` jobs on every pull request.

## Acceptance criteria

| AC | Test | Level | Status |
| --- | --- | --- | --- |
| AC-001.1 | `packages/contracts/src/openapi.test.ts` (a route without a schema fails the suite; the registered routes publish) and `packages/contracts/src/api-client*.test.ts` (responses validated against the schemas, errors included) | unit | Covered |
| AC-002.1 | `packages/adapters/src/schedule-flow.test.ts` › "refuses a weekly protocol without a day, a second open cycle, and a sealed item" (001/AC-013.1; rule error, nothing saved); `e2e/schedule.spec.ts` › "a completed cycle keeps its end day, and a product gets one open cycle" | integration, e2e | Covered |
| AC-003.1 | `packages/adapters/src/unit-of-work.test.ts` (injected failure rolls back the dose confirmation, the reconstitution, the received order, the ad-hoc cycle, and the account deletion) | integration | Covered |
| AC-004.1 | `packages/adapters/src/customer-auth-flow.test.ts` › "renews by replacing the credential…", "ends a session after 7 idle days and on sign-out"; `apps/api/src/container.test.ts` (renewal after sign-out answers 401) | integration | Covered |
| AC-005.1 | `packages/adapters/src/audience.test.ts` › "rejects an app token on admin and an admin token on the app" | integration | Covered |
| AC-005.2 | `packages/adapters/src/operator-auth-flow.test.ts` (003/FR-002, AC-002.1..AC-002.4: a catalog editor signs in with e-mail and password, no second factor) | integration | Covered |
| AC-005.3 | `packages/adapters/src/operator-auth-flow.test.ts` › "enrolls a super admin, then accepts each code once, and audits every outcome"; `e2e/operator-auth.spec.ts` | integration, e2e | Covered |
| AC-005.4 | `packages/adapters/src/operator-auth-flow.test.ts` (each code accepted once); `e2e/operator-auth.spec.ts` (a reused code is refused) | integration, e2e | Covered |
| AC-006.1 | `packages/adapters/src/group-access.test.ts` › "returns not found when another group asks for the item"; `packages/adapters/src/file-grant.test.ts` › "rejects a foreign group reading the signed url" | integration | Covered |
| AC-007.1 | `packages/adapters/src/catalog-flow.test.ts` › "denies a wrong role before reading, and audits every attempt" (the denial lands in `audit_events`); `e2e/catalog-publish.spec.ts` (003/AC-003.1: denied on screen and on the API, audited) | integration, e2e | Covered |
| AC-008.1 | `packages/adapters/src/schedule-flow.test.ts` (repeated `today()` reads for the same period never duplicate a planned dose); `e2e/schedule.spec.ts` (001/AC-011.2: deleting the duplicate time leaves exactly one) | integration, e2e | Covered |
| AC-009.1 | `packages/adapters/src/schedule-flow.test.ts` › "keeps doses pending in manual mode and closes earlier days in assume mode" (automatic origin, stock deducted, the dose never closes again on a re-run, undo restores stock) | integration | Covered |
| AC-010.1 | `packages/domain/src/stock-alerts.test.ts` › "sends one alert per fact and stays quiet on the re-run"; `packages/adapters/src/alerts-flow.test.ts` (feed fact plus device alert, once per fact) | unit, integration | Covered |
| AC-012.1 | `packages/adapters/src/hourly-rate-refresh-flow.test.ts`, `packages/application/src/hourly-rate-refresh.test.ts` › "writes the new hour and keeps the previous rows with their dates"; `e2e/exchange-rate.spec.ts` | unit, integration, e2e | Covered |
| AC-013.1 | `packages/adapters/src/file-grant.test.ts` (foreign group rejected); `packages/adapters/src/progress-flow.test.ts` › "the download grant opens only its own file, for one hour" (decision 0025) | integration | Covered |
| AC-014.1 | `packages/domain/src/interpreter.test.ts` › "does not call an outside model and does not save the proposal" | unit | Covered |
| AC-015.1 | `packages/adapters/src/sharing-flow.test.ts` › "the calendar token shows the next seven days and dies when revoked" (001/AC-041.1); `e2e/modules-sharing.spec.ts` | integration, e2e | Covered |
| AC-015.2 | `packages/adapters/src/catalog-flow.test.ts` › "publishes only with both languages … and shows only published products publicly" (a draft answers as not found to the public role) | integration | Covered |
| AC-016.1 | `packages/adapters/src/health-reveal-flow.test.ts` (the reveal audit keeps operator, account, fields, justification, and time); `e2e/health-reveal.spec.ts` | integration, e2e | Covered |
| AC-017.1 | `packages/adapters/src/deletion-request-flow.test.ts` (support-requested deletion completes; the audit keeps who asked); `e2e/deletion-requests.spec.ts` (003/AC-013.1) | integration, e2e | Covered |
| AC-019.1 | `apps/api/src/group-products-routes.test.ts`, `packages/adapters/src/postgres-group-catalog-store.test.ts` › "joins the household catalog with its composition, hidden from another group"; `e2e/group-products.spec.ts` (XNU-174) | integration, e2e | Covered |
| AC-021.1 | `packages/adapters/src/attempt-limits.test.ts` (002/FR-021, XNU-91); `apps/api/src/container.test.ts` › "answers 429 rate_limited after the failed sign-in limit, before checking the password"; `e2e/sign-in-limits.spec.ts` | integration, e2e | Covered |
| AC-022.1 | `packages/domain/src/stock-alerts.test.ts` (the re-run sends nothing twice); `packages/adapters/src/operations-flow.test.ts` (the re-run is recorded with its result and does not duplicate effects) | unit, integration | Covered |
| AC-023.1 | `packages/contracts/src/parse-body.test.ts` › "rejects a bad body in Portuguese and names the field", "keeps the same code in English and translates only the message" | unit | Covered |
| AC-024.1 | `packages/adapters/src/site-refresh-flow.test.ts` (site stopped: the write stays published, one pending row per scope, the retry sweep confirms); `e2e/site-refresh.spec.ts` (XNU-156) | integration, e2e | Covered |
| AC-025.1 | `packages/adapters/src/postgres-catalog-snapshot-store.test.ts` › "records an import run and keeps a confirmed field on the next import" (audit `catalog:import` holds the counts) | integration | Covered |
| AC-026.1 | `apps/api/src/csrf-guard.test.ts` (a cookie-authenticated request without the anti-forgery token is rejected) | unit | Covered |
| AC-026.2 | `packages/adapters/src/customer-auth-flow.test.ts` › "renews by replacing the credential and ends the sign-in on reuse", "treats a lost renewal race as reuse"; `packages/domain/src/session-policy.test.ts` › "treats a replaced credential as reuse" | unit, integration | Covered |
| AC-027.1 | `apps/api/src/container.test.ts` › "refuses an 11-character and a breached password, accepts 128 characters"; `packages/adapters/src/customer-auth-flow.test.ts` (002/FR-027); `e2e/customer-auth.spec.ts` | integration, e2e | Covered |
| AC-028.1 | `packages/adapters/src/gmail-mailer.test.ts` › "keeps the FR-028 notice free of secrets and sign-in links"; `packages/adapters/src/mailpit-mailer.test.ts` (002/FR-028) | unit | Covered |
| AC-029.1 | `e2e/account-security.spec.ts` › "an e-mail change without the current password is refused on the real screen"; `packages/adapters/src/customer-auth-flow.test.ts` › "refuses an e-mail change without the current password and completes it after confirmation"; `apps/api/src/container.test.ts` (change without password is 400, wrong password is 403); `e2e/account-succession.spec.ts` (close account asks for the current password) | e2e, integration | Covered |
| AC-030.1 | `packages/adapters/src/customer-auth-flow.test.ts` (a password change ends every other session); `apps/api/src/container.test.ts` (AC-030.1); `e2e/password-recovery.spec.ts` (XNU-90) | integration, e2e | Covered |
| AC-030.2 | `packages/domain/src/session-policy.test.ts` › "ends after 7 days without use and 30 days after sign-in" (decision 0006); `packages/adapters/src/customer-auth-flow.test.ts` › "ends a session after 7 idle days and on sign-out" | unit, integration | Covered |
| AC-031.1 | `e2e/account-security.spec.ts` › "the owner exports the group once after the current password" (timeline notes `null`, `123`, and `"texto"` stay strings; populated `routineDays`; structured evaluation stays an object); `apps/api/src/container.test.ts` (single-use download, `group-export` audit, and literal timeline notes `marca livre`, `123`, `null`, and `"texto"`) | e2e, integration | Covered |
| AC-032.1 | `packages/domain/src/audit-log.test.ts` › "keeps a correlation code and drops health, password, and token fields"; `packages/adapters/src/audit-log.test.ts`; `apps/api/src/api-server.test.ts` (correlation id echoed or regenerated, never forged) | unit, integration | Covered |

## Non-functional evidence

| NFR | Evidence |
| --- | --- |
| NFR-001 | `packages/adapters/src/health-field-vault.test.ts` (sealed value unreadable without the key; key ids per value for rotation); `packages/adapters/src/profile-flow.test.ts` (001/AC-002.1, NFR-001: sealed profile on Postgres) |
| NFR-002 | `bun run secrets` in the CI `checks` job (`.circleci/pipeline.yml`); `packages/adapters/src/customer-auth-flow.test.ts` › "keeps the auth tables away from the API login and the customer role" |
| NFR-003 | [configuration-review.md](configuration-review.md) (002/T-029/T-129) |
| NFR-004 | [load-report.md](load-report.md) (002/T-030/T-130) |
| NFR-005 | [restore-drill.md](restore-drill.md) (002/T-031/T-131) |
| NFR-006 | `packages/domain/src/audit-log.test.ts`, `packages/adapters/src/audit-log.test.ts` (no health data, password, or token; correlation code) |
| NFR-007 | `bun run test:coverage` in the CI `checks` job with the 99% gate (`tools/test-coverage`) |
| NFR-008 | `packages/adapters/src/migrate.test.ts` › "applies and rolls back the sample migration"; migrations applied by the pipeline |
| NFR-009 | `packages/domain/src/idempotency.test.ts`; `apps/api/src/schedule-routes.test.ts` (002/T-144: replay answers the stored response, another body is 422); `e2e/idempotency.spec.ts` |

## What blocks `Done`

- AC-025.1, AC-029.1, and AC-031.1 now have passing automated tests. Spec 002 stays
  `Implementing` while ASVS rows and remaining Phase B e2e checkboxes are open.
  Zite work (XNU-47, XNU-73) stays deferred.
- `specs/security/asvs-l2.md` still lists 197 rows as `Planned`; the "Done when" item
  "every row of `asvs-l2.md` is closed or N/A" is not met.
- Most Phase B task checkboxes in [tasks.md](tasks.md) remain open: the tests above
  exist and pass, but the per-task e2e-against-real-Postgres proof of the reopened
  definition of done is recorded for only part of the list.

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
`packages/adapters/src/audience.test.ts`, `packages/adapters/src/smtp-mailer.test.ts`,
`packages/adapters/src/customer-auth-flow.test.ts` — 34 tests, 0 failures. The remaining
rows name tests that run in the CI `checks` and `e2e` jobs on every pull request.

## Authentication evidence (XNU-43, XNU-228, XNU-235)

The [integration run](https://github.com/web2solutions/x-nurse/actions/runs/51782349966)
at `51045508` passed all four browser shards, verification and ZAP. Its recorded browser
results include 23 passing cases across `account-security`, `account-sessions`,
`change-password`, `customer-auth`, `modules-sharing`, `operator-auth`, `operator-boundaries`,
`operator-session`, `password-recovery` and `sign-in-limits` in `e2e/*.spec.ts`.

The 2026-12-25 follow-up ran five cases locally in Chromium, with a separate PostgreSQL
database, real API and Mailpit. They exercise the stored Argon2id prefix, missing CSRF
marker, credential rotation, replay and the owner alert, seven idle days, thirty absolute
days, the operator-to-customer boundary and the tenth failed customer sign-in. These
assertions must pass again in CI on this change. A Mailpit result verifies the application's
mail content and routing. Production mail delivery remains an operational check.

XNU-235 also exercised `e2e/operator-auth.spec.ts` separately on Chromium and PostgreSQL.
A support operator could not remove a required factor. After moving to a role with an
optional factor, the operator had to confirm their exact e-mail address, password and
fresh code. The spent code failed. The successful request retained the current session,
revoked the other one, recorded an audit event and sent a notice without a secret or link.
The following sign-in succeeded without the removed factor. `operator-auth-flow.test.ts`
also checks stale credentials and failure of the notice transport.

### Remaining authentication controls (XNU-43 and XNU-228)

The [ASVS checklist](../../security/asvs-l2.md#16-verification-runs) records the verified source controls. The following decisions and evidence remain separate from a passing browser suite.

**Product scope and decisions**

- **2.3.1 and 2.5.4.** [006](../006-seed-and-catalog-import/spec.md) FR-012–015 and AC-013.1 specify environment-provided or generated test passwords, one-time printing of generated passwords and no production test accounts. FR-023 and AC-023.2–3 explicitly define a fixed non-production demo and a production exclusion. `UsageDemo` implements the demo. Its production guard does not prove generation, single printing or expiry. Reconcile the two seed populations with the owner before accepting 2.3.1. No production operator receives a generated initial password through `OperatorAdmin.acceptInvite`. The recipient chooses one.
- **2.5.7 and 2.8.6.** [003](../003-backoffice/spec.md) FR-002 requires a factor for support and super admins. FR-004 and T-105 cover invitations, roles and account activation. They give no operator a lost-factor reset power. XNU-235 requires possession of a working factor. [021](../021-nutrition-access-barcode-photo/spec.md) FR-020 and §10 cover a separate professional account. `ProfessionalAccounts.resetSecondFactor` requires a reason and the professional must enroll again. Keep required operator factors intact. Before introducing recovery, approve identity proof, who may reset, audit, session revocation and required re-enrollment.
- **2.7.2.** 002/FR-004 and AC-004.1 do not set a ten-minute limit for e-mail links. `CustomerRecovery` uses one hour, `CustomerSignUp` uses 24 hours and `OperatorSignIn` limits a pending enrollment ticket to ten minutes. The 30-second TOTP step is separate. Record whether the checklist's out-of-band code requirement applies to the links. If it does, obtain an approved change or explicit deviation and test expiration at the boundary.
- **2.8.5.** 002/FR-005, AC-005.4, 003/AC-002.4 and G-10 require single use, rejection and audit. `OperatorSignIn` and `SecurityEvents` record a rejected factor without disclosing the code. 002/FR-032 alerts the owner for sign-in failure bursts and renewal credential reuse. A single rejected TOTP is neither proof of a burst nor a replay of a renewal credential. No dedicated notification is specified for it. Define the recipient, trigger and duplicate handling before claiming notification coverage.

**Deployment and measurement evidence**

- **2.4.4.** `ArgonHasher` calls `hashPassword` with the reviewed parameters. 002/NFR-004 and T-130 cover read and dose-confirmation latency. The [local cost sample](load-report.md#password-cost) covers one and four concurrent requests. Repeat at deployed limits and expected concurrency before signing off.
- **2.5.4.** Record a redacted production account inventory confirming no demo identities. On 2026-12-26 both production builds with `VITE_PREVIEW_LOGIN=1` showed blank email and password fields on `/entrar` in fresh Chromium contexts. Neither emitted demo addresses in JavaScript. See 006/T-035. The hosted inventory remains a separate check.
- **2.10.1–3.** 002/NFR-002 keeps secrets out of source. The API holds no mail password: the relay key stays in the queue of the server (decision 0057). The API checks a dedicated jobs credential and compares it in `OperationsController`. 026/NFR-004 and decision 0042 govern protected CI credentials. [Configuration review](configuration-review.md) records hosting metadata and the remaining operational checks. Obtain redacted owner evidence of distinct production roles, secret storage and rotation, permissions on production configuration, and branch restrictions on provider environments. Record setting names, scope and review date only.

## Acceptance criteria

| AC | Test | Level | Status |
| --- | --- | --- | --- |
| AC-001.1 | `packages/contracts/src/openapi.test.ts` (a route without a schema fails the suite; the registered routes publish) and `packages/contracts/src/api-client*.test.ts` (responses validated against the schemas, errors included) | unit | Covered |
| AC-002.1 | `packages/adapters/src/schedule-flow.test.ts` › "refuses a weekly protocol without a day, a second open cycle, and a sealed item" (001/AC-013.1; rule error, nothing saved); `e2e/schedule.spec.ts` › "a completed cycle keeps its end day, and a product gets one open cycle" | integration, e2e | Covered |
| AC-003.1 | `packages/adapters/src/unit-of-work.test.ts` (injected failure rolls back the dose confirmation, the reconstitution, the received order, the ad-hoc cycle, and the account deletion) | integration | Covered |
| AC-004.1 | `packages/adapters/src/customer-auth-flow.test.ts` › "renews by replacing the credential…", "ends a session after 7 idle days and on sign-out"; `apps/api/src/api-routes.test.ts` (renewal after sign-out answers 401); `e2e/customer-auth.spec.ts` (reload and sign-out) | integration, e2e | Covered |
| AC-005.1 | `packages/adapters/src/audience.test.ts` › "rejects an app token on admin and an admin token on the app"; `e2e/operator-boundaries.spec.ts` and `e2e/operator-session.spec.ts` (both directions) | integration, e2e | Covered |
| AC-005.2 | `packages/adapters/src/operator-auth-flow.test.ts`, `e2e/operator-session.spec.ts` and `e2e/operator-auth.spec.ts` (XNU-235): an editor signs in with a password, opts in, removes the factor and can enroll again. An enrolled operator must still verify the active code. | integration, e2e | Covered |
| AC-005.3 | `packages/adapters/src/operator-auth-flow.test.ts` and `e2e/operator-auth.spec.ts`: enrollment before first privileged action and termination of a session without a factor on promotion to support or super admin. | integration, e2e | Covered |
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
| AC-021.1 | `packages/adapters/src/attempt-limits.test.ts` (002/FR-021, XNU-91); `apps/api/src/api-routes.test.ts` › "answers 429 rate_limited after the failed sign-in limit, before checking the password"; `e2e/sign-in-limits.spec.ts` | integration, e2e | Covered |
| AC-022.1 | `packages/domain/src/stock-alerts.test.ts` (the re-run sends nothing twice); `packages/adapters/src/operations-flow.test.ts` (the re-run is recorded with its result and does not duplicate effects) | unit, integration | Covered |
| AC-023.1 | `packages/contracts/src/parse-body.test.ts` › "rejects a bad body in Portuguese and names the field", "keeps the same code in English and translates only the message" | unit | Covered |
| AC-024.1 | `packages/adapters/src/site-refresh-flow.test.ts` (site stopped: the write stays published, one pending row per scope, the retry sweep confirms); `e2e/site-refresh.spec.ts` (XNU-156) | integration, e2e | Covered |
| AC-025.1 | `packages/adapters/src/postgres-catalog-snapshot-store.test.ts` › "records an import run and keeps a confirmed field on the next import" (audit `catalog:import` holds the counts) | integration | Covered |
| AC-026.1 | `apps/api/src/csrf-guard.test.ts` (a cookie-authenticated request without the anti-forgery token is rejected); `e2e/account-sessions.spec.ts` (missing marker with a live cookie) | unit, e2e | Covered |
| AC-026.2 | `packages/adapters/src/customer-auth-flow.test.ts` › "renews by replacing the credential and ends the sign-in on reuse", "treats a lost renewal race as reuse"; `packages/domain/src/session-policy.test.ts` › "treats a replaced credential as reuse"; `e2e/account-sessions.spec.ts` (replay from a separate request context ends the browser sign-in) | unit, integration, e2e | Covered |
| AC-027.1 | `apps/api/src/api-routes.test.ts` › "refuses an 11-character and a breached password, accepts 128 characters"; `packages/adapters/src/customer-auth-flow.test.ts` (002/FR-027); `e2e/customer-auth.spec.ts` | integration, e2e | Covered |
| AC-028.1 | `packages/adapters/src/smtp-mailer.test.ts` › "keeps the FR-028 notice free of secrets and sign-in links"; `packages/adapters/src/mailpit-mailer.test.ts` (002/FR-028); `e2e/change-password.spec.ts` and `e2e/operator-auth.spec.ts` (Mailpit) | unit, e2e | Covered |
| AC-029.1 | `e2e/customer-auth.spec.ts` (stale Google confirmation leaves sessions intact, fresh proof succeeds), `e2e/operator-auth.spec.ts` (factor removal), `e2e/account-security.spec.ts` › "an e-mail change without the current password is refused on the real screen"; `packages/adapters/src/customer-auth-flow.test.ts` › "refuses an e-mail change without the current password and completes it after confirmation"; `apps/api/src/api-routes.test.ts` (change without password is 400, wrong password is 403); `e2e/account-succession.spec.ts` (close account asks for the current password) | e2e, integration | Covered |
| AC-030.1 | `packages/adapters/src/customer-auth-flow.test.ts` (a password change ends every other session); `apps/api/src/api-routes.test.ts` (AC-030.1); `e2e/password-recovery.spec.ts` (XNU-90); `e2e/change-password.spec.ts` (two browsers) | integration, e2e | Covered |
| AC-030.2 | `packages/domain/src/session-policy.test.ts` › "ends after 7 days without use and 30 days after sign-in" (decision 0006); `packages/adapters/src/customer-auth-flow.test.ts` › "ends a session after 7 idle days and on sign-out"; `e2e/account-sessions.spec.ts` (independent idle and absolute clock changes) | unit, integration, e2e | Covered |
| AC-031.1 | `e2e/account-security.spec.ts` › "the owner exports the group once after the current password" (timeline notes `null`, `123`, and `"texto"` stay strings; populated `routineDays`; structured evaluation stays an object); `apps/api/src/api-routes.test.ts` (single-use download, `group-export` audit, and literal timeline notes `marca livre`, `123`, `null`, and `"texto"`) | e2e, integration | Covered |
| AC-032.1 | `packages/domain/src/audit-log.test.ts` › "keeps a correlation code and drops health, password, and token fields"; `packages/adapters/src/audit-log.test.ts`; `apps/api/src/request-pipeline.test.ts` (correlation id echoed or regenerated, never forged); `apps/api/src/security-events.test.ts` (correlation, address and account pseudonym), `e2e/sign-in-limits.spec.ts` and `e2e/account-sessions.spec.ts` (owner alerts) | unit, integration, e2e | Covered |
| AC-032.2 | `apps/api/src/request-pipeline.test.ts` and `apps/api/src/api-routes.test.ts` (stderr, missing route, credential redaction) | integration | Covered |

## Non-functional evidence

| NFR | Evidence |
| --- | --- |
| NFR-001 | `packages/adapters/src/health-field-vault.test.ts` (sealed value unreadable without the key; key ids per value for rotation); `packages/adapters/src/profile-flow.test.ts` (001/AC-002.1, NFR-001: sealed profile on Postgres) |
| NFR-002 | `e2e/account-sessions.spec.ts` (Argon2id prefix, salt size and separation in PostgreSQL); `bun run secrets` in the CI `checks` job (`.circleci/pipeline.yml`); `packages/adapters/src/customer-auth-flow.test.ts` › "keeps the auth tables away from the API login and the customer role" |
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
- `specs/security/asvs-l2.md` still has `Planned` controls; the "Done when" item
  "every row of `asvs-l2.md` is closed or N/A" is not met.
- Most Phase B task checkboxes in [tasks.md](tasks.md) remain open: the tests above
  exist and pass, but the per-task e2e-against-real-Postgres proof of the reopened
  definition of done is recorded for only part of the list.

## Integrated browser evidence • XNU-228 • 2026-12-26

The matching phase A and B entries share a single proof. Browser files below
are under `e2e/` with suffix `.spec.ts`. The lower-level tests in the acceptance
table remain necessary for invariants such as transaction isolation. The
[verified dev suite](https://github.com/web2solutions/x-nurse/actions/runs/51896139316)
and this PR's own CI gate exercise these flows with PostgreSQL.

| Tasks | Browser proof | Observable result |
| --- | --- | --- |
| T-009, T-109, T-144 | idempotency | Confirm on screen with a client key. Replay the same payload, reject a changed body, then check 9.5 mg remaining and exactly one 0.5 mg deduction in PostgreSQL. |
| T-016, T-116 | schedule, group-settings | The day contains a single matching dose after consecutive reads for the same period. |
| T-017, T-117 | routine-windows, group-settings | A second read preserves one assumed dose and the once-reduced balance. Undo restores stock. |
| T-023, T-123 | deletion-requests, account-succession | Read a PDF before support deletion. The same grant returns 404 after deletion, storage and exam links disappear and the audit identifies the requesting operator. Also exercise member deletion and succession. |
| T-024, T-124 | operators, operator-areas, operator-boundaries, audit | Operator actions and their visibility follow the active role. |
| T-025, T-125 | group-products, catalog-publish | A private formula stays in its group and a published product reaches another group. |
| T-026, T-126 | affiliate-side, affiliates | A referral earns a commission and finance processes the payout. |
| T-028, T-128 | operations | Fail the second site refresh completion. Recovery leaves the first row version intact. Another authorized run leaves both rows unchanged. Support and finance cannot trigger it. |

XNU-43 repeated customer-auth, operator-auth and operator-session in Chromium
against isolated PostgreSQL. All nine cases passed without retries. Operational
ASVS controls remain tracked separately in the configuration review.

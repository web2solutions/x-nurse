# Tasks 002: Platform backend

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Traceability:** [traceability.md](traceability.md) (AC → test mapping, XNU-14)
- **Last updated:** 2026-12-25
- **Approved:** by the owner on 2026-12-06 (XNU-34)

Linear (team XNU) tracks the work; this file traces requirements to tests (constitution X).

## Phase A: domain rules (reopened)

The tasks below were checked before 2026-12-06. A check means the domain rule and its unit test exist. It does not mean the feature works end to end: there was no persistence, real API, or screen behind it (XNU-28). They stay as the record of the domain rules. On 2026-12-06 the owner reopened them: each one is done only when a Playwright test drives the real screen, through the real API, against real Postgres, and covers the task's acceptance criterion.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Monorepo TypeScript, ESLint Airbnb, Husky, Angular commits, Vitest | NFR-007 | — | `lint` and an empty suite run |
| T-002 | Zod error shape: stable code, translated message, field list | FR-023 | T-001 | Contract test rejects a bad body and names the field |
| T-003 | OpenAPI generated from the Zod schemas | FR-001 | T-002 | Contract suite fails if a route has no schema |
| T-004 | Sequelize migrations pipeline, reversible where possible, not applied by hand | NFR-008 | T-001 | Pipeline dry-run applies and rolls back a sample migration |
| T-005 | Group-owned tables with row-level security; transaction sets the group | FR-006 | T-004 | Cross-group read returns not found |
| T-006 | Argon2id passwords; secrets stay out of the repo | NFR-002 | T-001 | Secret scan is clean; password row is not the plaintext |
| T-007 | Customer sign-in, refresh, sign-out, e-mail confirmation gate, Gmail recovery, Google | FR-004 | T-005, T-006 | Unconfirmed e-mail only gets the confirmation screen; sign-out kills refresh |
| T-008 | Operator audience, mandatory TOTP for super admin and support, app token rejected on admin and the reverse | FR-005 | T-007 | Audience mismatch test |
| T-009 | Idempotency-Key store | NFR-009 | T-004 | Resending one confirmation does not deduct stock twice |
| T-010 | Unit of work for confirm, reconstitute, receive order, ad-hoc cycle, delete account | FR-003 | T-009 | Injected failure rolls every write back |
| T-011 | Use cases for spec 001 rules, one rejection per broken rule | FR-002 | T-010 | Direct call that skips the client is rejected and saves nothing |
| T-012 | Role gate for spec 003 §6.1, denial audited | FR-007, FR-016 | T-008 | Each denied role is rejected and the audit row exists |
| T-013 | Append-only audit without health content | FR-016, NFR-006 | T-012 | Update of an audit row fails; logs have no health field, password, or token |
| T-014 | Envelope encryption for spec 001 health fields; master key outside the database | NFR-001 | T-005 | Stored value is not plaintext without the key |
| T-015 | Signed upload and download, private per group | FR-013 | T-014 | Foreign group cannot read the file URL |
| T-016 | Schedule generator, group time zone, idempotent | FR-008 | T-011 | Second generation does not duplicate a dose |
| T-017 | Assume-mode job closes the window and can still be undone | FR-009 | T-016 | Job marks taken; undo restores stock |
| T-018 | Expiry and low-stock job, one alert per fact | FR-010 | T-016 | Re-run does not send a second alert |
| T-019 | Device registration for Web Push, FCM, and APNs; drop invalid tokens | FR-011 | T-018 | Invalid token is removed; the other devices still receive |
| T-020 | Hourly PTAX job and dated rate rows; last rate kept when the source fails | FR-012 | T-004 | Stubbed source writes one row per hour |
| T-021 | In-process interpreter; proposal is not stored; no outbound model | FR-014 | T-011 | Test fails if an outbound model client is invoked |
| T-022 | Public protocol link, iCalendar, news, affiliate click; revoked token is silent | FR-015 | T-011 | Unauthenticated tests for each public route |
| T-023 | Delete account or member, files included; succession to the oldest member account | FR-017 | T-015 | Two-member group keeps the older account as owner |
| T-024 | Admin use cases for spec 003 | FR-018 | T-012 | Contract tests for `/v1/admin` |
| T-025 | Published catalog; compounded product stays in its group | FR-019 | T-011 | Group B does not see group A's compounded product |
| T-026 | Commission on sign-up through the link; payout states | FR-020 | T-007 | State machine rejects an illegal transition |
| T-027 | Rate limits on sign-in, public routes, and interpretation | FR-021 | T-007 | Over-limit returns the dedicated error and saves nothing |
| T-028 | Job run row and safe re-run | FR-022 | T-017 | Re-run does not duplicate effects |
| T-029 | US East database and file bucket | NFR-003 | T-004 | Configuration review recorded |
| T-030 | Load fixture: reads 300 ms p95, confirm dose 500 ms | NFR-004 | T-016 | Load test report |
| T-031 | Daily backup retained 30 days and a restore drill | NFR-005 | T-004 | Restore drill note in the repo |
| T-032 | Coverage gate at 99% including contract and isolation tests | NFR-007 | T-003 | Suite report fails under 99% |

### Phase A progress

- [ ] T-001 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-002 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-003 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-004 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-005 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [x] T-006 (NFR-002, Argon2id at rest in `e2e/account-sessions.spec.ts`, verification in CI)
- [x] T-007 (XNU-43, `e2e/customer-auth.spec.ts` and `e2e/password-recovery.spec.ts`)
- [x] T-008 (AC-005.1 through AC-005.4, `e2e/operator-boundaries.spec.ts`, `e2e/operator-session.spec.ts` and `e2e/operator-auth.spec.ts`)
- [x] T-009 (paired with T-109)
- [ ] T-010 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-011 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-012 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-013 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-014 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres; the e2e half lands as XNU-95)
- [ ] T-114 (dose note sealed at rest by the application envelope since XNU-95: `HealthFieldVault`, key ids per stored value for rotation; e2e proof in `e2e/schedule.spec.ts`; profile free text lands with the profile feature, photo and lab values with their own features)
- [ ] T-015 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [x] T-016 (paired with T-116)
- [x] T-017 (paired with T-117)
- [ ] T-018 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [x] T-019 (Web Push device registration with invalid-address retirement and 30-day sweep; e2e against real Postgres in XNU-62, `e2e/device-alerts.spec.ts`; FCM and APNs remain for the mobile app)
- [x] T-020 (hourly PTAX job with stubbed source over the real /v1/jobs/exchange-rate route, one automatic row per hour, last rate kept on source failure: unit, Postgres flow, and e2e AC-012.1 in XNU-158)
- [ ] T-021 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-022 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [x] T-023 (paired with T-123)
- [x] T-024 (paired with T-124)
- [x] T-025 (paired with T-125)
- [x] T-026 (paired with T-126)
- [ ] T-027 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [x] T-028 (paired with T-128)
- [ ] T-029 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-030 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [x] T-031 (drill 2026-12-16 on real Postgres; see restore-drill.md)
- [ ] T-032 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)

## Phase B: end to end

Each task delivers persistence, the `/v1` API, and the tests named in Verification, written first. A task is checked only when its acceptance tests pass end to end against PostgreSQL with row-level security, not against stubs. Runs in M1 (foundation) except where a task names a later milestone.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-101 | Monorepo TypeScript, ESLint Airbnb, Husky, Angular commits, Vitest | NFR-007 | T-001 | `lint` and an empty suite run |
| T-102 | Zod error shape: stable code, translated message, field list | FR-023, AC-023.1 | T-002, T-101 | API and integration tests of AC-023.1 |
| T-103 | OpenAPI generated from the Zod schemas | FR-001, AC-001.1 | T-003, T-102 | API and integration tests of AC-001.1 |
| T-104 | Sequelize migrations pipeline, reversible where possible, not applied by hand | NFR-008 | T-004, T-101 | Pipeline dry-run applies and rolls back a sample migration |
| T-105 | Group-owned tables with row-level security; transaction sets the group | FR-006, AC-006.1 | T-005, T-104 | API and integration tests of AC-006.1 |
| T-106 | Argon2id passwords; secrets stay out of the repo | NFR-002 | T-006, T-101 | Secret scan is clean; password row is not the plaintext |
| T-107 | Customer sign-in, refresh, sign-out, e-mail confirmation gate, Gmail recovery, Google | FR-004, AC-004.1 | T-007, T-105, T-106 | API and integration tests of AC-004.1 |
| T-108 | Operator audience; second factor mandatory for super admin and support, optional for the others; app token rejected on admin and the reverse | FR-005, AC-005.1, AC-005.2, AC-005.3, AC-005.4 | T-008, T-107 | API and integration tests of AC-005.1, AC-005.2, AC-005.3, AC-005.4; the last accepted time step is stored per operator |
| T-109 | Idempotency-Key store | NFR-009 | T-009, T-104 | Resending one confirmation does not deduct stock twice |
| T-110 | Unit of work for confirm, reconstitute, receive order, ad-hoc cycle, delete account | FR-003, AC-003.1 | T-010, T-109 | API and integration tests of AC-003.1 |
| T-111 | Use cases for spec 001 rules, one rejection per broken rule | FR-002, AC-002.1 | T-011, T-110 | API and integration tests of AC-002.1 |
| T-112 | Role gate for spec 003 §6.1, denial audited | FR-007, FR-016, AC-007.1, AC-016.1 | T-012, T-108 | API and integration tests of AC-007.1, AC-016.1 |
| T-113 | Append-only audit without health content | FR-016, NFR-006, AC-016.1 | T-013, T-112 | API and integration tests of AC-016.1 |
| T-114 | Envelope encryption for spec 001 health fields; master key outside the database | NFR-001 | T-014, T-105 | Stored value is not plaintext without the key |
| T-115 | Signed upload and download, private per group | FR-013, AC-013.1 | T-015, T-114 | API and integration tests of AC-013.1 |
| T-116 | Schedule generator, group time zone, idempotent | FR-008, AC-008.1 | T-016, T-111 | API and integration tests of AC-008.1 |
| T-117 | Assume-mode job closes the window and can still be undone | FR-009, AC-009.1 | T-017, T-116 | API and integration tests of AC-009.1 |
| T-118 | Expiry and low-stock job, one alert per fact | FR-010, AC-010.1 | T-018, T-116 | API and integration tests of AC-010.1 |
| T-119 | Device registration for Web Push now; FCM and APNs when the mobile app ships; drop invalid tokens | FR-011 | T-019, T-118 | Invalid token is removed; the other devices still receive |
| T-120 | Hourly PTAX job and dated rate rows; last rate kept when the source fails | FR-012, AC-012.1 | T-020, T-104 | API and integration tests of AC-012.1 |
| T-121 | In-process interpreter; proposal is not stored; no outbound model | FR-014, AC-014.1 | T-021, T-111 | API and integration tests of AC-014.1 |
| T-122 | Public protocol link, iCalendar, news, affiliate click, and the spec 005 content endpoints (005/T-001, 005/T-003); revoked token is silent; drafts are not found | FR-015, AC-015.1, AC-015.2 | T-022, T-111 | API and integration tests of AC-015.1, AC-015.2; access logs hold no path token; protocol link pages send `Referrer-Policy: no-referrer` |
| T-123 | Delete account or member, files included; succession to the oldest member account | FR-017, AC-017.1 | T-023, T-115 | API and integration tests of AC-017.1 |
| T-124 | Admin use cases for spec 003 | FR-018 | T-024, T-112 | Contract tests for `/v1/admin` |
| T-125 | Published catalog; compounded product stays in its group | FR-019, AC-019.1 | T-025, T-111 | API and integration tests of AC-019.1 |
| T-126 | Commission on sign-up through the link; payout states | FR-020 | T-026, T-107 | State machine rejects an illegal transition |
| T-127 | Rate limits on sign-in, public routes, and interpretation | FR-021, AC-021.1 | T-027, T-107 | API and integration tests of AC-021.1 |
| T-128 | Job run row and safe re-run | FR-022, AC-022.1 | T-028, T-117 | API and integration tests of AC-022.1 |
| T-129 | US East database and file bucket | NFR-003 | T-029, T-104 | Configuration review recorded |
| T-130 | Load fixture: reads 300 ms p95, confirm dose 500 ms | NFR-004 | T-030, T-116 | Load test report |
| T-131 | Daily backup retained 30 days and a restore drill | NFR-005 | T-031, T-104 | Restore drill note in the repo |
| T-132 | Coverage gate at 99% including contract and isolation tests | NFR-007 | T-032, T-103 | Suite report fails under 99% |
| T-133 | Signed site refresh before publish confirmation; retry queue and pending state (005/T-025, 005/T-026) | FR-024, AC-024.1 | T-124 | Integration test of AC-024.1 against PostgreSQL and a stopped site |
| T-134 | Catalog import through the scheduled-work role, read-only x-synth, one audit run (006/T-026, 006/T-008) | FR-025, AC-025.1 | T-104, T-113 | Integration test of AC-025.1 |
| T-135 | Web sessions: access credential in memory, renewal credential in an `HttpOnly`, `Secure`, `SameSite=None` API host cookie (decision 0030), anti-forgery token on cookie requests, rotation with reuse detection | FR-026, AC-026.1, AC-026.2 | T-107 | API and browser tests of AC-026.1 and AC-026.2 in `e2e/account-sessions.spec.ts`; ZAP baseline has no high alert |
| T-136 | Password policy (12 to 128, Unicode, no truncation) and offline breached-password list | FR-027, AC-027.1 | T-106 | API tests of AC-027.1 |
| T-137 | Security notices by e-mail after credential and factor changes | FR-028, AC-028.1 | T-107, T-108 | API test of AC-028.1 with a fake mailer |
| T-138 | Re-authentication gate for password, e-mail, factor removal, export, and deletion | FR-029, AC-029.1 | T-107 | API tests of AC-029.1 for each action |
| T-139 | Session lifetime of decision 0006, session list, end one or all, end others after a credential change | FR-030, AC-030.1, AC-030.2 | T-135 | API tests and Playwright tests of AC-030.1 and AC-030.2 |
| T-140 | Group data export: JSON and files, short-lived single-use link, audited | FR-031, AC-031.1 | T-113, T-115, T-138 | API test of AC-031.1 |
| T-141 | Security event log entries and owner alerts on failure bursts and renewal reuse | FR-032, AC-032.1 | T-127, T-135 | AC-032.1 log and sender tests in `security-events.test.ts`; Mailpit checks in `e2e/account-sessions.spec.ts` and `e2e/sign-in-limits.spec.ts` |
| T-142 | Sign-in part of T-127 on Postgres: per-address limits on customer sign-in (100), operator sign-in (50), sign-up (20), and confirmation (100), and failed sign-in limits per account (customer 10, operator 5), all within 15 minutes; 429 `rate_limited` before any password check; keys stored as hashes | FR-021, AC-021.1 | T-127 | `packages/adapters/src/attempt-limits.test.ts`, the 429 test in `apps/api/src/api-routes.test.ts`, and `e2e/sign-in-limits.spec.ts` |
| T-143 | Production mail through Gmail SMTP: app-password auth, `mail` union in ApiConfig, shared message bodies, Mailpit kept for local and CI (decision 0009) | FR-028, AC-028.1 | T-137 | `apps/api/src/api-config.test.ts`, `packages/adapters/src/smtp-mailer.test.ts` (the Gmail transport was replaced by 035/T-007); production start no longer refused once Gmail env is valid |
| T-144 | Idempotency request hash and 422: the same key with a different request refused, expiry anchored to the first request, dose confirmation wired | NFR-009, decision 0019 item 8 | T-109 | `apps/api/src/schedule-routes.test.ts` and `e2e/idempotency.spec.ts`: replay answers the stored response, another body is 422 |
| T-145 | Client address from the header the host declares, for every per-address limit | FR-021, AC-021.2 | T-142 | API tests of AC-021.2; `e2e/sign-in-limits.spec.ts` |
| T-146 | Log an unexpected error to standard error by default without its message, and redact tokens even when the route is absent | NFR-006, AC-032.2 | — | API server and container tests |

### Phase B progress

- [ ] T-101
- [ ] T-102
- [ ] T-103
- [ ] T-104
- [ ] T-105
- [x] T-106 (NFR-002, Argon2id at rest and independent salt length and uniqueness checks in `e2e/account-sessions.spec.ts`, verification in CI)
- [x] T-107 (XNU-43: Google ID token sign-in, `POST /v1/app/auth/google`, `accounts.google_subject`; `e2e/customer-auth.spec.ts` AC-001.2; decision 0038)
- [x] T-108 (AC-005.1 through AC-005.4, `e2e/operator-boundaries.spec.ts`, `e2e/operator-session.spec.ts` and `e2e/operator-auth.spec.ts`)
- [x] T-109 (`e2e/idempotency.spec.ts`)
- [ ] T-110
- [ ] T-111
- [ ] T-112
- [ ] T-113
- [ ] T-114
- [ ] T-115
- [x] T-116 (`e2e/schedule.spec.ts`, `e2e/group-settings.spec.ts`)
- [x] T-117 (`e2e/routine-windows.spec.ts`, `e2e/group-settings.spec.ts`)
- [ ] T-118
- [x] T-119 (XNU-62: Web Push device registration with refresh of a known endpoint; the refused address is marked invalid and the 30-day sweep deletes it, while the other devices still receive — e2e proof in `e2e/device-alerts.spec.ts` AC-047.1/FR-011 with the HTTPS push stub; FCM and APNs remain for the mobile app)
- [x] T-120 (AC-012.1 route, flow, and e2e proof in XNU-158)
- [ ] T-121
- [ ] T-122
- [x] T-123 (`e2e/deletion-requests.spec.ts`, `e2e/account-succession.spec.ts`)
- [x] T-124 (`e2e/operators.spec.ts`, `e2e/operator-areas.spec.ts`, `e2e/operator-boundaries.spec.ts`, `e2e/audit.spec.ts`)
- [x] T-125 (`e2e/group-products.spec.ts`, `e2e/catalog-publish.spec.ts`)
- [x] T-126 (`e2e/affiliate-side.spec.ts`, `e2e/affiliates.spec.ts`)
- [ ] T-127
- [x] T-128 (`e2e/operations.spec.ts`)
- [ ] T-129
- [ ] T-130
- [x] T-131 (drill 2026-12-16 on real Postgres; see restore-drill.md)
- [ ] T-132
- [x] T-133 (XNU-156: signed site refresh queue with one pending row per scope, `HttpSiteCaller` HMAC-SHA256 with 10s timeout, retry through `POST /v1/jobs/site-refresh` with the job secret, `site-refresh-flow.test.ts` of AC-024.1 against Postgres and `e2e/site-refresh.spec.ts` with the site stopped; pending state on the backoffice screens)
- [x] T-134 (XNU-228: snapshot import writes `catalog:import` audit with counts; `postgres-catalog-snapshot-store.test.ts` AC-025.1)
- [x] T-135 (AC-026.1 and AC-026.2, live cookie and replay in `e2e/account-sessions.spec.ts`, ZAP run linked in traceability)
- [x] T-136 (PR #34, XNU-89: offline breached list refused at sign-up, recovery reset, and operator provisioning, live strength indicator on the forms, container API test of AC-027.1 and Playwright e2e; CI checks and e2e green)
- [x] T-137 (XNU-235: notices after password, recovery, e-mail change, and second-factor enrollment or removal; mailer tests keep the notice free of secrets)
- [x] T-138 (XNU-235: e-mail change, export, close account, and factor removal require the current password or a fresh Google token; `e2e/account-security.spec.ts` AC-029.1)
- [x] T-139 (XNU-225: session lifetime of decision 0006 was already enforced; the account session list, end one, and end all after the current password are proven by `apps/api/src/account-sessions.test.ts` and `e2e/account-sessions.spec.ts`. Ending the current password change's other sessions remains `e2e/change-password.spec.ts`, AC-030.1)
- [x] T-140 (XNU-236: group JSON export with stored files, short-lived single-use link, audited; `e2e/account-security.spec.ts` AC-031.1. XNU-296: a timeline note stays the stored string, including JSON-shaped text)
- [x] T-141 (AC-032.1, `e2e/sign-in-limits.spec.ts` and `e2e/account-sessions.spec.ts` with Mailpit)
- [x] T-142
- [x] T-143 (FR-028, `e2e/change-password.spec.ts` plus SMTP transport and production configuration tests)
- [x] T-144 (`e2e/idempotency.spec.ts`)
- [x] T-145
- [x] T-146

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test — see [traceability.md](traceability.md): AC-025.1, AC-029.1, and AC-031.1 are covered; remaining Done-when items stay open
- [ ] Every row of `specs/security/asvs-l2.md` is closed or N/A
- [ ] Spec status set to `Done` and `specs/README.md` index updated

### XNU-235 operator completion

- [x] XNU-43 / XNU-235 · T-108, AC-005.2 and AC-005.3. Test voluntary enrollment,
  removal and reactivation through the backoffice, API and PostgreSQL. Prove a
  promoted editor cannot keep a session without a required factor and verify the
  removal label in both audit languages.

- [x] T-137, T-138, T-139. Test refusal for mandatory roles and reused codes, the exact-email confirmation, the password and fresh code gate, revocation of another live session, the surviving actor, the audit record and the secret-free notice in `e2e/operator-auth.spec.ts`. Exercise the database preconditions in `operator-auth-flow.test.ts`.

- [x] XNU-43 / XNU-235 · T-108, T-139, T-141 · FR-005, FR-030, FR-032. Race two real enrollments and verify exactly one session. Reject stale credential snapshots and test security event identity for federated login and enrollment.

- [x] XNU-235 · T-138, FR-029 (`e2e/customer-auth.spec.ts`, `google-id-token.test.ts`, `customer-auth-flow.test.ts`). Check the verifier's issue time with the application clock, cover both tokeninfo encodings and invalid ages, and verify that both browser sessions survive a stale confirmation before fresh proof ends them.

### Authentication evidence follow-up • XNU-43 and XNU-228

- Recheck the 006/T-035 production build boundary and 002/FR-004 sign-in flows.
- Record the deployment and account inventory evidence separately from build tests.

- T-109, T-116, T-117, T-144. Verify the quantity after replay and repeated reads.
- T-123. Verify loss of attachment access and the requesting operator in the audit.
- T-128. Verify persisted effects across a partial failure and rerun.

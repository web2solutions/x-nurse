# Tasks 002: Platform backend

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-11-29

Write the test named in Verification before the implementation that makes it pass. Check a box only when that verification passes.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Monorepo TypeScript, ESLint Airbnb, Husky, Angular commits, Vitest | NFR-007 | — | `lint` and an empty suite run |
| T-002 | Zod error shape: stable code, translated message, field list | FR-023 | T-001 | Contract test rejects a bad body and names the field |
| T-003 | OpenAPI generated from the Zod schemas | FR-001 | T-002 | Contract suite fails if a route has no schema |
| T-004 | Sequelize migrations pipeline, reversible where possible, not applied by hand | NFR-008 | T-001 | Pipeline dry-run applies and rolls back a sample migration |
| T-005 | Group-owned tables with row-level security; transaction sets the group | FR-006 | T-004 | Cross-group read returns not found |
| T-006 | Argon2id passwords; secrets stay out of the repo | NFR-002 | T-001 | Secret scan is clean; password row is not the plaintext |
| T-007 | Customer sign-in, refresh, sign-out, e-mail confirmation gate, Gmail recovery, Google | FR-004 | T-005, T-006 | Unconfirmed e-mail only gets the confirmation screen; sign-out kills refresh |
| T-008 | Operator audience, optional TOTP, app token rejected on admin and the reverse | FR-005 | T-007 | Audience mismatch test |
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

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [ ] T-015
- [ ] T-016
- [ ] T-017
- [ ] T-018
- [ ] T-019
- [ ] T-020
- [ ] T-021
- [ ] T-022
- [ ] T-023
- [ ] T-024
- [ ] T-025
- [ ] T-026
- [ ] T-027
- [ ] T-028
- [ ] T-029
- [ ] T-030
- [ ] T-031
- [ ] T-032

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

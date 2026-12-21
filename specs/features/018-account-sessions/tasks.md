# Tasks 018: Account active sessions

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-21

> Ordered, small, independently verifiable steps. Write tests for an acceptance criterion
> before the code that satisfies it. Check a box only when its verification passes.
> Implementing this slice checks off 002/T-139 (session list, end one or all) and the
> active-sessions half of 001/T-129; the password-form half of T-129 and T-130 (export)
> are separate slices.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | API tests: list own active sessions; end one after correct password; wrong password ends nothing (AC-002.2); foreign session answers 404 (NFR-001); ended session cannot renew (FR-004) | 018/FR-001, FR-003, FR-004, AC-002.1, AC-002.2, NFR-001 | — | New API tests fail against the current routes |
| T-002 | Store methods `listActiveSessions`, `revokeSession`, `revokeAccountSessions`; `CustomerSessions` list/end/end-all; `GET /v1/app/auth/sessions`, `POST /v1/app/auth/sessions/:id/end`, `POST /v1/app/auth/sessions/end-all` with password re-auth | 018/FR-001, FR-003, FR-004 | T-001 | T-001 passes |
| T-003 | API test: end-all ends every session including the presented one (AC-003.1) and clears the renewal cookie | 018/AC-003.1 | T-002 | New test passes |
| T-004 | `deviceLabel(userAgent)` with fallback (NFR-002) and unit tests | 018/NFR-002 | — | Unit test passes, including unrecognized agent |
| T-005 | e2e: sign in on two browser contexts, list on one shows both with device and last use and marks current (AC-001.1); end the other; the ended context is signed out and must sign in again (AC-002.1 = 001/AC-048.1); end all signs the actor out (AC-003.1) | 018/AC-001.1, AC-002.1, AC-003.1 | T-002, T-004 | `e2e/account-sessions.spec.ts` green against the real local Postgres (constitution XII: the same e2e runs on the shared Postgres in CI as the merge gate) |
| T-006 | Settings Security section: list, end-one, end-all with the shared password-confirm dialog; refresh after end one; local sign-out after end current/all | 018/FR-001, FR-002, FR-003, D1, D2 | T-005 | T-005 green with the real screen |
| T-007 | Serialize renewal with end-one and end-all in both lock orders, and overlap renewal with end-all on two active devices | 018/FR-004 | T-002, T-005 | `customer-auth-flow.test.ts` and `e2e/account-sessions.spec.ts` |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated
- [x] 002/tasks.md T-139 and 001/tasks.md T-129 (active-sessions half) checked off with the landed PR referenced

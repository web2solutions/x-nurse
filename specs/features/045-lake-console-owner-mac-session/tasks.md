# Tasks 045: Owner-Mac lake console session

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-28

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Failing Go tests: session cookie without a posted secret; missing env secret refuses start; HTML has no secret | FR-002, FR-004 / AC-002.1, AC-004.1–2 | — | tests fail on current console |
| T-002 | Issue owner-Mac cookie on GET/POST `/api/session` and on HTML `/`; keep CSRF | FR-004 | T-001 | Go tests pass |
| T-003 | Failing Playwright: panel without Entrar, e-mail, or password; reload without the form | FR-001, FR-005, FR-007 / AC-001.1–2, AC-005.1, AC-007.1 | — | tests fail on current UI |
| T-004 | Remove SessionView; restore then snapshot; Portuguese copy without the secret lead | FR-001, FR-005, FR-007 | T-002, T-003 | Playwright AC-001, AC-005, AC-007 pass |
| T-005 | Confirm writes still ask and record owner | FR-003 / AC-003.1 | T-004 | Existing approve test |
| T-006 | Menu still opens the loopback URL; no typed secret | FR-006 / AC-006.1 | T-004 | 043 menu open + Playwright panel |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

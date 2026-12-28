# Tasks 043: Lake console menu on the owner Mac

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write failing Mac tests for menu copy, start, open, stop, restart, quit, foreign root, and occupied port | FR-001–FR-010 / AC-001.1–AC-010.1 | — | Named tests fail without the implementation |
| T-002 | Console writes `console.pid`; menu app reads env, starts, stops, restarts, opens, quits | FR-001–FR-010 | T-001 | Mac tests pass |
| T-003 | Build the `.app`, write local env, prove the clock icon and browser open on the owner Mac | FR-001, FR-002, FR-003 | T-002 | Live menu and browser |
| T-004 | Playwright lake-console suite still passes | NFR-004 | T-002 | `e2e/lake-console.spec.ts` |
| T-005 | Spec 043 Done and README index, only after T-003 and T-004 | all | T-003, T-004 | Spec status and index |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

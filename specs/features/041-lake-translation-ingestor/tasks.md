# Tasks 041: Lake translation ingestor

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write failing Go tests for exercise step, equal category, both-empty pair, finding fields, existing English, customer zone, decided skip, no-proposal, fixture translator, judge flag | FR-001–006, 009–012 / AC-001.1, 002.1–3, 003.1, 004.1, 005.1, 006.1, 009.1, 010.1, 011.1, 012.1 | — | tests fail without translator |
| T-002 | Implement `lake translate` and the fixture translator | FR-001–005, 009–012 | T-001 | T-001 tests pass |
| T-003 | Judge translation findings without deciding | FR-006 | T-002 | judge test passes |
| T-004 | Console starts, stops, and shows the translation service | FR-007, 008, 013 / AC-007.1–3, 008.1, 013.1–7 | T-003 | Playwright |
| T-005 | Refuse live start when trained Qwen is missing; holdout check stays off CI | FR-014 / AC-014.1–2 | T-002 | Go refuse test |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [ ] T-005

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

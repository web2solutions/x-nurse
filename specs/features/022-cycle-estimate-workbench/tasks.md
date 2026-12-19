# Tasks 022: Cycle estimate workbench

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-19

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Normalizer tests for catalog dose, frequency, and duration phrases | FR-002 | — | Unit tests fail before the normalizer exists |
| T-002 | Price columns, board read, preview, and saved list | FR-001, FR-007, FR-009, FR-010 | T-001 | Store and API tests |
| T-003 | Estimate screen with suggestions, preview, save, and list | FR-003 to FR-008 | T-002 | Screen uses the new routes |
| T-004 | Playwright proof on real Postgres | AC-002.1 to AC-010.1 | T-003 | `e2e/cycle-estimate-board.spec.ts` |
| T-005 | Read the seed phrase families, kebab frequencies, sold vials, and a unique stack join | FR-001, FR-002, FR-004 | T-001 | Unit tests of the phrases the seed stores |
| T-006 | Decision board: cards, vial chips, comparison, stock read, both stack bands, named history | FR-003, FR-006, FR-007, FR-009, FR-011, FR-012 | T-005 | Screen uses the board fields |
| T-007 | Proof of the new phrases, the 0007 fixture, isolation, and the seeded BPC-157 row | AC-001.1, AC-002.4 to AC-002.6, AC-004.1, AC-004.3, AC-009.1 | T-006 | Unit tests, seed read, Playwright on real Postgres |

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

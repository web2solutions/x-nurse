# Tasks 042: Glycemic-index source quality, row binding, and finished workers

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write failing crawl tests for encyclopedia refusal, row binding, reused span, bread scale, low carbohydrate, longest key, PDF row, and 8-finding cap | FR-001, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-012, FR-013, FR-014 | — | Named Go tests fail without the implementation |
| T-002 | Load source class; refuse encyclopedia writes; purge seeds and `sources.jsonl`; refuse data search on a dirty list | FR-001, FR-002, FR-003 | T-001 | AC-001.1, AC-002.1, AC-002.2, AC-003.1, AC-003.2 |
| T-003 | Parse HTML and PDF rows; bind source food; refuse generic keys, bread scale, low carbohydrate, reused span; cap 8 findings | FR-004, FR-005, FR-006, FR-007, FR-008, FR-013, FR-014 | T-002 | AC-004.1, AC-005.1, AC-006.1, AC-007.1, AC-008.1, AC-013.1, AC-013.2, AC-014.1 |
| T-004 | Judge new flags; refuse encyclopedia approval; console reject and purge actions | FR-009, FR-010, FR-017 | T-003 | AC-009.1, AC-009.2, AC-010.1, AC-017.1 |
| T-005 | Worker deadline; console reap; Playwright process-group kill; unique gap keys | FR-018, FR-019 | T-002 | AC-018.1, AC-018.2, AC-019.1 |
| T-006 | Paged snapshot and list APIs; finding groups; food-page paging; filters | FR-015, FR-016 | T-004 | AC-015.1, AC-015.2, AC-016.1 |
| T-007 | Playwright lake-console for the new actions, fixture table finding, and volume lists | FR-009, FR-012, FR-015, FR-016, FR-017 | T-006 | `e2e/lake-console.spec.ts` |
| T-008 | Live proof: encyclopedia gone, cake/potato/meat no longer share one number, no orphan worker | FR-001, FR-004, FR-007, FR-011, FR-018 | T-007 | Live console after recrawl |
| T-009 | Spec 042 Done and README index, only after T-008 | all | T-008 | Spec status and index |
| T-010 | Summary-table row whose name is followed by the mean writes a finding; catalog English name matches; compiled-table name of the same food matches; clone row still refused | FR-004, FR-013 / AC-004.2–6 | T-009 | Named Go tests |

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
- [ ] T-010

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

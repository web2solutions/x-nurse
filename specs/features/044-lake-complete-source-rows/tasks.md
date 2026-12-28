# Tasks 044: Complete source rows, product-export confrontation, and later fill

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write failing tests for complete rows, empty `*`, counting-table zero, educational page, Portuguese match, cultivar, band, load mismatch, confrontation, and product unchanged | FR-001–FR-014 | — | Named Go tests fail without the implementation |
| T-002 | Parse compiled-table and counting-table rows; store every published cell | FR-001, FR-002, FR-003, FR-004 | T-001 | AC-001.1, AC-002.1, AC-003.1, AC-004.1 |
| T-003 | Match Portuguese names; store unmatched rows; flag cultivar | FR-005, FR-014 | T-002 | AC-005.1–3, AC-014.1 |
| T-004 | Confront stored fields with the export; derived per-100 g only in confrontation | FR-008, FR-011 | T-002 | AC-008.1–4, AC-011.1 |
| T-005 | Write sibling pending findings; judge analysis flags | FR-006, FR-007, FR-009, FR-013, FR-014 | T-003 | AC-006.1–2, AC-007.1, AC-009.1–2, AC-013.1 |
| T-006 | Console lists rows and confrontations; finding page shows analysis | FR-010, FR-012 | T-005 | AC-010.1–2, AC-012.1; Playwright |
| T-007 | Private seeds and live console proof; product catalog unchanged | FR-010, FR-011 | T-006 | Live console after recrawl |
| T-008 | Spec 044 Done and README index, only after T-007 | all | T-007 | Spec status and index |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

# Tasks 046: Lake console findings and rows by tab, source, and named actions

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-28

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Go tests for findings kind/source/locator filters, tabs payload, bulk rules, scoped previous/next | FR-001–FR-006, FR-012 / AC-002.1, AC-006.3 | — | tests fail on current API |
| T-002 | Implement findings filters, `/api/findings/tabs`, `/api/findings/bulk`, previous/next on GET | FR-001–FR-006, FR-012 | T-001 | Go tests pass |
| T-003 | Go tests for rows kind/source, locator identity, rows tabs, confront food name | FR-007–FR-010 / AC-007.1, AC-008.1 | — | tests fail on current API |
| T-004 | Implement rows/confront filters, enrichment, `/api/rows/tabs` | FR-007–FR-010 | T-003 | Go tests pass |
| T-005 | FindingsView tabs, origin lists, field labels, row actions, bulk bar; food page actions; FindingView scoped previous/next | FR-001–FR-006, FR-012 | T-002 | Playwright AC-001–AC-006, AC-012 |
| T-006 | RowsView tabs, typed columns, locator, sibling actions, bulk; panel named buttons | FR-007–FR-011 | T-004 | Playwright AC-007–AC-011 |
| T-007 | Playwright 046 ACs; keep 039 paging and 044 row paging; no Entrar; export unchanged | FR-013, NFR-001–NFR-005 / AC-013.1–2 | T-005, T-006 | Playwright 046 plus existing 039/044/045 |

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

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
| T-008 | Server requires origin (or food/locator) on food lists, catalog family on translation lists, source on rows/confront; tabs union crawl hosts at 0 | FR-002, FR-008 / AC-002.4 AC-002.5 AC-008.3 | T-002, T-004 | Go tests fail on unscoped GET; empty crawl host is a tab |
| T-009 | Playwright two public hosts; first Achados grid is one origin; Portuguese table names | FR-002, FR-007, FR-008 / AC-002.1 AC-002.3 AC-007.1 AC-008.1 | T-005, T-006, T-008 | Playwright fails if Cenoura appears on Banana’s origin or tabs say Tabela GI |
| T-010 | Rebuild live lake binary and UI; origin tabs and full names on the owner console | FR-002, FR-007, FR-013 | T-008, T-009 | Live grid is one host; `/api/findings/tabs` is 200 |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005 (reopened: origin fetch gate, encyclopedia below origins)
- [x] T-006 (reopened: origin fetch gate, Portuguese tab names)
- [x] T-007 (reopened: two-host fixture, Portuguese locators)
- [x] T-008
- [x] T-009
- [x] T-010

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated after two-host Playwright and the live check pass

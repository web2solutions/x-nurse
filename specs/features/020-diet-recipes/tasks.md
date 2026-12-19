# Tasks 020: Diet recipes and menus

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-19

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Migration for diet pages, recipes, menus, choice, and tags | FR-013, NFR-001 | — | Migration applies and rolls back |
| T-002 | Seed files and importer for ten diets, 300 recipes, and menus | FR-003, FR-004, FR-005, FR-006, FR-014, FR-015 | T-001 | Seed test counts and second run |
| T-003 | Member API for diets, recipes, copy, choice, suggestion, and tags | FR-001, FR-007, FR-008, FR-010, FR-011 | T-001 | Route tests |
| T-004 | Dietas, Receitas catalog, and Hoje shortcut | FR-001, FR-002, FR-009, FR-012 | T-003 | Playwright |
| T-005 | Isolation, copy-and-log, and production seed rules | AC-010.1, AC-013.1, AC-014.1 | T-002, T-004 | `e2e/nutrition-diets.spec.ts` |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

# Tasks 015: Food catalog corrections

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Correction file from USDA SR Legacy, with the hand-chosen rows | FR-001–FR-005, NFR-001 | — | `food-catalog-corrections.test.ts` |
| T-002 | Migration: published values, measures, working values, undo | FR-001–FR-006, NFR-002 | T-001 | `food-catalog-corrections.test.ts` |
| T-003 | Fiber as a catalog nutrient; importer applies published values | FR-004, FR-007 | T-002 | `food-importer.test.ts` |
| T-004 | Provenance shows the published source | FR-006 | T-002 | `backoffice-food-editor.test.ts`, `e2e/nutrition-catalog-corrections.spec.ts` |
| T-005 | Member sees corrected values, fiber, and the new measures | AC-001.1–AC-005.1 | T-003 | `e2e/nutrition-catalog-corrections.spec.ts` |
| T-006 | Re-import keeps corrections and a value an operator confirmed from the food's own row. The 2026-12-17 proof. The 2026-12-25 AC-007.1 rules that a confirmed closest-row copy is cleared and an emptied field stays empty after re-import are T-007 | AC-007.1 | T-003 | `food-importer.test.ts`, `e2e/nutrition-catalog-corrections.spec.ts` |
| T-007 | Closest-row values leave the working catalog. Look up the food's own row in another published table. With no own row, the field stays empty. Chicken is not copied onto alligator. Empty fiber stays empty on the diet-quality screen. A later migration clears already-stored closest-row copies. A later import does not restore the snapshot into an emptied field | FR-003, FR-004, FR-006, FR-007, AC-003.1, AC-003.2, AC-004.2, AC-006.1, AC-007.1 | — | correction-file test and Playwright on the real screen, API, and Postgres in CI |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007 — Real catalog editor, diary and report in `e2e/nutrition-catalog-corrections.spec.ts`. The report no longer presents an inferred value for alligator. The source table checks are in `food-catalog-corrections.test.ts`.

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
- [x] Owner approved the 2026-12-25 amendment. Track implementation and acceptance under XNU-358. Local Playwright used the real API and PostgreSQL. Keep the amendment open until integrated CI passes.

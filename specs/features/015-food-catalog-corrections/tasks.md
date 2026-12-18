# Tasks 015: Food catalog corrections

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-17

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Correction file from USDA SR Legacy, with the hand-chosen rows | FR-001–FR-005, NFR-001 | — | `food-catalog-corrections.test.ts` |
| T-002 | Migration: published values, measures, working values, undo | FR-001–FR-006, NFR-002 | T-001 | `food-catalog-corrections.test.ts` |
| T-003 | Fiber as a catalog nutrient; importer applies published values | FR-004, FR-007 | T-002 | `food-importer.test.ts` |
| T-004 | Provenance shows the published source | FR-006 | T-002 | `backoffice-food-editor.test.ts`, `e2e/nutrition-catalog-corrections.spec.ts` |
| T-005 | Member sees corrected values, fiber, and the new measures | AC-001.1–AC-005.1 | T-003 | `e2e/nutrition-catalog-corrections.spec.ts` |
| T-006 | Re-import keeps corrections and confirmed values | AC-007.1 | T-003 | `food-importer.test.ts`, `e2e/nutrition-catalog-corrections.spec.ts` |

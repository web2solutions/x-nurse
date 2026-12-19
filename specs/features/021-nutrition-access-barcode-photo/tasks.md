# Tasks 021: Professional access, barcode, and meal photo

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-19

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | `Barcode` and the label moment on `OwnFood` | FR-001, FR-002 | — | `barcode.test.ts`, `nutrition-day.test.ts` |
| T-002 | Migration with the unique code by account | FR-003, NFR-001 | — | `own-food-barcode-migration.test.ts` |
| T-003 | Store, use case, contract, routes, and export | FR-001–FR-003 | T-001, T-002 | `postgres-nutrition-stores.test.ts`, `nutrition-routes.test.ts` |
| T-004 | Form with the code, and the question before moving it | FR-001, FR-003 | T-003 | `e2e/nutrition-barcode.spec.ts` |
| T-005 | Reader dialog with camera and typing, in Alimentos and the logger | FR-001, FR-002, FR-004, NFR-003 | T-004 | `e2e/nutrition-barcode.spec.ts`, `e2e/nutrition-barcode-camera.spec.ts` |
| T-006 | `MealProposal`, `BareJpeg`, and `HttpMealReader` | FR-010–FR-012, FR-014 | — | `meal-proposal.test.ts`, `bare-jpeg.test.ts`, `http-meal-reader.test.ts` |
| T-007 | Migration, store, contract, and routes of the meal photo | FR-013, FR-015 | T-006 | `postgres-meal-photo-store.test.ts`, `nutrition-routes.test.ts` |
| T-008 | Notice, photo, and review in the logger | FR-010–FR-016, NFR-003 | T-007 | `e2e/nutrition-meal-photo.spec.ts` |
| T-009 | Delivery 3, professional account; split into tasks with its design | FR-020–FR-028, NFR-001, NFR-004 | T-008 | `e2e/nutrition-professional.spec.ts` |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [ ] T-009

## Done when

- [ ] Every acceptance criterion has a passing automated test (NFR-002)
- [ ] Spec status set to `Done` and `specs/README.md` index updated

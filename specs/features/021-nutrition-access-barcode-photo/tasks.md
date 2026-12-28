# Tasks 021: Professional access, barcode, and meal photo

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-21

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | `Barcode` and the label moment on `OwnFood` | FR-001, FR-002 | — | `barcode.test.ts`, `nutrition-day.test.ts` |
| T-002 | Migration with the unique code by account | FR-003, NFR-001 | — | `own-food-barcode-migration.test.ts` |
| T-003 | Store, use case, contract, routes, and export | FR-001–FR-003 | T-001, T-002 | `postgres-nutrition-stores.test.ts`, `nutrition-routes.test.ts` |
| T-004 | Form with the code, and the question before moving it | FR-001, FR-003 | T-003 | `e2e/nutrition-barcode.spec.ts` |
| T-005 | Reader dialog with camera and typing, in Alimentos and the logger | FR-001, FR-002, FR-004, NFR-003 | T-004 | `e2e/nutrition-barcode.spec.ts`, `e2e/nutrition-barcode-camera.spec.ts` |
| T-006 | `MealProposal`, `BareJpeg`, and the reader | FR-010–FR-012, FR-014 | — | `meal-proposal.test.ts`, `bare-jpeg.test.ts`, `meal-readers.test.ts` |
| T-007 | Migration, store, contract, and routes of the meal photo | FR-013, FR-015 | T-006 | `postgres-meal-photo-store.test.ts`, `nutrition-routes.test.ts` |
| T-008 | Notice, photo, and review in the logger | FR-010–FR-016, NFR-003 | T-007 | `e2e/nutrition-meal-photo.spec.ts` |
| T-009 | Migration with the role, the grants, and the history | FR-022–FR-026, NFR-001 | T-008 | `postgres-granted-reading-store.test.ts` |
| T-010 | Customer session, registration, and check by the operator | FR-020, FR-021 | T-009 | `professional-routes.test.ts` |
| T-011 | Grants of the member and reads of the professional, with export and deletion | FR-022–FR-027, NFR-004 | T-009 | `postgres-granted-reading-store.test.ts`, `professional-routes.test.ts` |
| T-012 | Page Acesso profissional of the member | FR-022, FR-023, FR-025, FR-026 | T-011 | `e2e/nutrition-professional.spec.ts` |
| T-013 | Professional area | FR-020, FR-023, FR-024, FR-028, NFR-003 | T-010, T-011 | `e2e/nutrition-professional.spec.ts` |
| T-014 | Page Profissionais of the backoffice | FR-021 | T-010 | `e2e/nutrition-professional.spec.ts` |
| T-015 | Claude reader, free reader, and the order between them (XNU-254) | FR-010, FR-012, FR-014, FR-017 | T-008 | `meal-readers.test.ts`, `api-config.test.ts`, `e2e/nutrition-meal-photo.spec.ts` |
| T-016 | English copy for the added screens and the professional mails (XNU-245) | NFR-005 | T-014 | `e2e/nutrition-professional.spec.ts`, `e2e/nutrition-barcode.spec.ts`, `e2e/nutrition-meal-photo.spec.ts`, `format.test.ts` |
| T-017 | Existing attendance refuses the next professional read after suspension, ended access, or expiry (XNU-281) | FR-021, AC-021.2, FR-025, AC-025.1, AC-025.2 | T-013 | `postgres-attendance-store.test.ts`, `e2e/session-021.spec.ts` |
| T-018 | Remove the obsolete professional `OperatorStore` implementation, check deletion against customer credentials only, and refuse legacy factor/password writes even on old rows (XNU-522, PR #355) | FR-020, AC-020.1 | T-010 | `postgres-professional-store.test.ts`, `professional-routes.test.ts`, `e2e/professional-clinic.spec.ts` |

## Progress

- [x] T-018 (XNU-522: directory/API regressions pass on PGlite; `e2e/professional-clinic.spec.ts`, `021/AC-020.1 registration deletion uses the customer password despite legacy credentials`, passes through the real screen, API and isolated Postgres. Same-commit CI remains the integration gate.)
- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015
- [x] T-016
- [x] T-017

## Done when

- [x] Every acceptance criterion has a passing automated test (NFR-002)
- [x] Spec status set to `Done` and `specs/README.md` index updated

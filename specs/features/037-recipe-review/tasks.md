# Tasks 037: Recipe review in the backoffice

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write the approved changes in specs 003, 020, and 029 | Spec section 10 | — | The specs agree |
| T-002 | Domain: `RecipeReviewPolicy`, `RecipeCheck`, and the check of one dish | FR-005, FR-007, FR-008, FR-017, FR-018, FR-019 | T-001 | Unit with one example for each row of plan section 4 |
| T-003 | Migration: review tables, grants, and fill | FR-002, FR-014, FR-022 | T-002 | Up and down, and no grant for members |
| T-004 | Import into the review, notes in the file, and menu replacements | FR-002, FR-006, FR-017, FR-018, FR-019 / AC-002.2, AC-017.1, AC-017.2, AC-018.1, AC-019.1 | T-003 | Store tests and e2e |
| T-005 | Use case, store, routes, and audit | FR-001, FR-007 to FR-016, NFR-005 / AC-001.1, AC-007.1 to AC-016.1 | T-004 | Unit, route test, and e2e |
| T-006 | A menu day is offered only when complete, and member reads follow a decision without a trace of it | FR-011, FR-020, FR-021, FR-022 / AC-011.1, AC-020.1, AC-021.1, AC-022.1 | T-005 | e2e as a member |
| T-007 | The plate moves to `@x-nurse/ui` | FR-004 | — | The nutrition suites pass unchanged |
| T-008 | Area Receitas: list, filters, recipe, checks, decisions, impact, and history | FR-003 to FR-012, FR-014, FR-023, FR-024 | T-005, T-007 | e2e |
| T-009 | Sign-in returns to the address, and the note survives | FR-003 / AC-003.1 | T-008 | e2e |
| T-011 | Preparation editor | FR-025 to FR-028 / AC-025.1 to AC-028.1 | T-008 | Unit, route test, and e2e |
| T-010 | 500 recipes, two widths, accessibility, and every acceptance criterion on the real product | NFR-001, NFR-002, NFR-003, NFR-004 | T-008 | e2e: `037/NFR-001 037/NFR-002 037/NFR-003`, and one test title for each AC |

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
- [x] T-010
- [x] T-011
- [x] FR-012 concurrency regression (XNU-429): `e2e/recipe-review.spec.ts` opens the last two published recipes of one diet in two isolated browser contexts, signs in two unique catalog editors through the real UI, reads each revision with that operator's own bearer token, and concurrently confirms both visible refusal flows. It verifies the real API responses and Postgres publication, state, revision, decision authorship, note, and reviewed version: one `200`, one `422 recipe_last_of_diet`, exactly one persisted refusal, and one published survivor. Removing `PostgresRecipeReviewStore.change()`'s existing whole-review lock as a temporary control produced two `200` responses; the restored product retained the lock. The existing sequential AC-012.1 browser test remains unchanged.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

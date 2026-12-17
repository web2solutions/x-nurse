# Tasks 014: Nutrition follow-up

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-17

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Migration, with names for the older entries | FR-001, FR-004, FR-015, NFR-001 | — | `nutrition-day-migration.test.ts` |
| T-002 | Units, own foods, balance, and calendar days in the domain | FR-003, FR-005, FR-008, FR-012 | — | `nutrition-day.test.ts` |
| T-003 | Log a meal, read a day, copy, and the shelf | FR-001–FR-006, FR-009–FR-013 | T-001, T-002 | `log-meal.test.ts`, `nutrition-routes.test.ts` |
| T-004 | Stores, with the weight of training and progress | FR-006, FR-007, FR-010–FR-013 | T-001 | `postgres-nutrition-stores.test.ts` |
| T-005 | Contracts, client, routes, export, and deletion | FR-001–FR-015 | T-003, T-004 | `api-client-nutrition.test.ts`, `nutrition-routes.test.ts` |
| T-006 | Seed with ninety days of meals, targets, and water | NFR-003 | T-003 | `usage-demo.test.ts` |
| T-007 | Day screen: plate, balance, meals, week, water, detail | FR-001, FR-003, FR-005–FR-008, FR-013, FR-014 | T-005 | `e2e/nutrition-day.spec.ts` |
| T-008 | Logger: shelf, search, several foods, preview, own foods | FR-002, FR-009–FR-012 | T-005 | `e2e/nutrition-logger.spec.ts` |
| T-009 | Earlier nutrition tests on the new screens, keyboard, and accessibility | NFR-002, NFR-005 | T-007, T-008 | `e2e/nutrition-*.spec.ts` |
| T-010 | Evolution: range, timeline, marks, target weight, and body | FR-020–FR-022, FR-026, FR-028 | T-007 | `e2e/nutrition-evolution.spec.ts` |
| T-011 | Evolution: target, quality, lab results, and observed expenditure | FR-023–FR-025, FR-027, FR-028 | T-010 | `e2e/nutrition-evolution.spec.ts` |
| T-012 | Printed report and CSV, links from Hoje, Progresso, and Exames | FR-029 | T-011 | `e2e/nutrition-evolution.spec.ts` |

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
- [ ] T-011
- [ ] T-012

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

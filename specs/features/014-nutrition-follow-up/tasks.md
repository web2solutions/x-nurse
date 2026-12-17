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
| T-013 | Migration, stores, routes, export, and deletion of measures, foods to avoid, and recipes | FR-045–FR-048, NFR-001 | T-005 | `nutrition-foods-migration.test.ts`, `nutrition-routes.test.ts` |
| T-014 | Published measures with their page, loaded with the food catalog | FR-047 | T-013 | `nutrition-foods-migration.test.ts` |
| T-015 | Alimentos: list, sheet, comparison, foods to avoid, own measures | FR-046, FR-047 | T-013 | `e2e/nutrition-foods.spec.ts` |
| T-016 | Recipes, and measures and portions in the logger | FR-045, FR-047 | T-015 | `e2e/nutrition-foods.spec.ts` |
| T-017 | Sealed assessment and the target preview | FR-040, FR-048 | T-005 | `nutrition-assessment.test.ts`, `nutrition-routes.test.ts` |
| T-018 | Avaliação: record, target, guided measurements; the old screens redirect | FR-040 | T-017 | `e2e/nutrition-assessment.spec.ts` |
| T-019 | Plan store and rules, portion adjustment, outcomes, and shopping | FR-041–FR-044, FR-048 | T-013 | `nutrition-plan.test.ts`, `portion-adjustment.test.ts` |
| T-020 | Plano, the planned meals on Hoje, and adherence in Evolução | FR-041–FR-044 | T-019 | `e2e/nutrition-plan.spec.ts` |
| T-021 | Seed of recipes, measures, assessment, and plan | NFR-003 | T-016, T-018, T-020 | `usage-demo.test.ts` |
| T-022 | Migration, stores, routes, export, and deletion of the day record and reminders | FR-060–FR-062, NFR-001 | T-005 | `nutrition-routine.test.ts`, `nutrition-routes.test.ts` |
| T-023 | Which reminders are due, and the shared job | FR-061 | T-022 | `nutrition-reminders.test.ts`, `nutrition-routine.test.ts` |
| T-024 | How the day went, on Hoje, Evolução, and the report | FR-060 | T-022 | `e2e/nutrition-routine.spec.ts` |
| T-025 | Reminders on Alertas and the real push | FR-061 | T-023 | `e2e/nutrition-routine.spec.ts`, `e2e/device-alerts.spec.ts` |
| T-026 | Seed of the day records; reminders stay off, as in a new account | NFR-003 | T-022 | `usage-demo.test.ts` |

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
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015
- [x] T-016
- [x] T-017
- [x] T-018
- [x] T-019
- [x] T-020
- [x] T-021
- [x] T-022
- [x] T-023
- [x] T-024
- [x] T-025
- [x] T-026

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

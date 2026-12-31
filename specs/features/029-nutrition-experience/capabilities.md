# Capabilities kept 029: Nutrition experience

- **Spec:** [spec.md](spec.md), FR-002 and section 8
- **Task:** T-002
- **Last updated:** 2026-12-30

Each row is something the member can do today. A delivery that moves a screen moves the test
in the same pull request. A test is deleted only when another one proves the same capability.
Files are in `e2e/`, and the numbers are the ones each test uses in its title. A number
without a spec in front belongs to the spec that wrote the test, not to 029.

## Capabilities

| Capability | Address today | Test that proves it | New place |
| --- | --- | --- | --- |
| Log several foods into a meal, with a time | `/nutricao` | `nutrition-logger.spec.ts` AC-001.1, AC-002.1 | Agora |
| Move an entry to another meal | `/nutricao` | `nutrition-day.spec.ts` AC-001.2 | Agora |
| Undo a deletion | `/nutricao` | `nutrition-day.spec.ts` AC-014.1 | Agora |
| Undo a write or a deletion after the page was held past the notice time | `/nutricao` | `nutrition-undo-held-page.spec.ts` 029/AC-005.1 | Agora |
| Open and fill another day | `/nutricao?dia=` | `nutrition-logger.spec.ts` AC-003.1 | Agora |
| Balance against the target, and the other nutrients | `/nutricao` | `nutrition-day.spec.ts` AC-005.1, AC-005.2, AC-008.1 | Agora |
| Favorites | `/nutricao` | `nutrition-logger.spec.ts` AC-011.2 | Agora |
| Recent foods | `/nutricao` | `nutrition-now-week.spec.ts` 029/AC-013.1 | Agora |
| Saved meals | `/nutricao` | `nutrition-logger.spec.ts` AC-010.1 | Agora |
| Copy of a logged meal | `/nutricao` | `nutrition-day.spec.ts` AC-009.1, AC-009.2 | Agora |
| Barcode, typed or by camera | `/nutricao` | `nutrition-barcode.spec.ts`, `nutrition-barcode-camera.spec.ts` | Agora |
| Meal photo | `/nutricao` | `nutrition-meal-photo.spec.ts` | Agora |
| Water and its goal | `/nutricao` | `nutrition-day.spec.ts` AC-013.1, AC-013.2 | Agora |
| Day record | `/nutricao` | `nutrition-routine.spec.ts` AC-060.1, AC-060.2 | Agora |
| Planned meal eaten, undone, or replaced | `/nutricao` | `nutrition-plan.spec.ts` AC-043.1, AC-043.2 | Agora |
| Training-day recipes of the active diet | `/nutricao` | `nutrition-diets.spec.ts` AC-012.2 | Agora |
| Plan a meal | `/nutricao/plano` | `nutrition-plan.spec.ts` AC-041.1 | Semana |
| Copy of a planned day or week | `/nutricao/plano` | `nutrition-plan.spec.ts` AC-041.2 | Semana |
| Fit the chosen foods to the target | `/nutricao/plano` | `nutrition-plan.spec.ts` AC-042.1 | Semana |
| Plan adherence | `/nutricao/plano` | `nutrition-plan.spec.ts` AC-043.3 | Semana |
| Shopping list | `/nutricao/plano` | `nutrition-plan.spec.ts` AC-044.1 | Semana |
| Own foods from a label | `/nutricao/alimentos` | `nutrition-logger.spec.ts` AC-012.1 | Cozinha |
| Own recipes by portion | `/nutricao/alimentos` | `nutrition-foods.spec.ts` AC-045.1, AC-045.2 | Cozinha |
| Food comparison | `/nutricao/alimentos` | `nutrition-foods.spec.ts` AC-046.1, AC-046.3 | Cozinha |
| Foods to avoid | `/nutricao/alimentos` | `nutrition-foods.spec.ts` AC-046.2 | Cozinha |
| Household measures, published and own | `/nutricao/alimentos` | `nutrition-foods.spec.ts` AC-047.1, AC-047.2 | Cozinha |
| Catalog recipe: filter by diet and occasion, copy, and log | `/nutricao/receitas/:id` | `nutrition-diets.spec.ts` AC-009.1, AC-010.1 | Cozinha |
| Eat or plan a catalog recipe from its page, with the portions | `/nutricao/receitas/:id` | `nutrition-diets.spec.ts` 029/FR-005, 029/FR-032 | Cozinha |
| Diet tags on own recipes | `/nutricao/alimentos` | `nutrition-diets.spec.ts` AC-011.1 | Cozinha |
| Ten diet pages with their text | `/nutricao/dietas/:slug` | `nutrition-diets.spec.ts` AC-001.1, AC-002.1 | Dietas |
| Active diet, fasting window, and low-energy days | `/nutricao/dietas/:slug` | `nutrition-diets.spec.ts` AC-007.1, AC-006.2, AC-006.3 | Dietas |
| Diet suggestion | `/nutricao/dietas` | `nutrition-diets.spec.ts` AC-008.1, AC-008.3 | Dietas |
| Weight timeline and one day across every part | `/nutricao/evolucao` | `nutrition-evolution.spec.ts` AC-021.1, AC-022.1, AC-025.1 | Resultado |
| Progress photos and exams | `/nutricao/evolucao` | `nutrition-evolution.spec.ts` AC-022.1, AC-025.1 | Resultado |
| Marks and target weight | `/nutricao/evolucao` | `nutrition-evolution.spec.ts` AC-026.1 | Resultado |
| Printed report and CSV | `/nutricao/evolucao` | `nutrition-evolution.spec.ts` AC-029.1 | Resultado |
| Circumferences and skinfolds | `/nutricao/avaliacao?parte=medidas` | `nutrition-measurements.spec.ts` AC-009.1, AC-009.2 | Resultado |
| Every body-fat formula, and the history | `/nutricao/avaliacao?parte=medidas` | `nutrition-measurements.spec.ts` AC-008.1 to AC-008.4, `nutrition-assessment.spec.ts` AC-040.4 | Resultado |
| Assessment record | `/nutricao/avaliacao?parte=ficha` | `nutrition-assessment.spec.ts` AC-040.1 | Minha meta |
| Goal, factor, protein, and fat share | `/nutricao/avaliacao` | `nutrition-targets.spec.ts` AC-006.2, AC-007.1 to AC-007.3 | Minha meta |
| Reminders | `/alertas#refeicoes-e-agua`, linked from `/nutricao` | `nutrition-routine.spec.ts` AC-061.1 | The same address, linked from Agora |
| Professional access, and its end | `/nutricao/acessos` | `nutrition-professional.spec.ts` | Quem vê |
| Export and deletion of every record | API | `nutrition-day.spec.ts` AC-015.1, `nutrition-plan.spec.ts` AC-048.1, `nutrition-foods.spec.ts` AC-048.1 | Unchanged |

## Addresses

The older addresses `/nutricao/meta`, `/nutricao/ajustes`, and `/nutricao/medidas` already
redirect, and `nutrition-assessment.spec.ts` AC-040.5 proves them. Section 8 of the spec
names the tab each address opens.

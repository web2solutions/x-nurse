# Plan 014: Nutrition follow-up

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-17

This plan covers delivery 1 in two pull requests, the day (FR-001 to FR-015) and the evolution
(FR-020 to FR-029), and delivery 2 in three: foods (FR-045 to FR-047), assessment (FR-040), and
plan (FR-041 to FR-044). FR-048 applies to each of the three. Delivery 3 is one
pull request, the routine (FR-060 to FR-062).

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 014 and the amendments of 008 were approved with the owner's plan of 2026-12-17 |
| II. Spec is source of truth | Pass | Nothing here goes beyond spec 014 |
| III. Testable requirements | Pass | One Playwright test per acceptance criterion |
| IV. Traceability | Pass | Tests and commits name `014/FR-xxx` and `014/AC-xxx.x` |
| V. Explicit uncertainty | Pass | Collagen has no proven unit and is not shown |
| VI. Health data is sensitive | Pass | Section 6 |
| VII. Simplicity | Pass | No new dependency; charts are SVG with a table |
| VIII. Decisions are recorded | Pass | Decision 0028 |
| IX. Public artifacts stay neutral | Pass | The name guard runs on every push |

## 2. Approach

The diary stays the one record of what was eaten. An entry gains the meal, the time, the name
the food had, and the member's own food. `LogMeal` writes one or many entries in one
transaction and replaces the single-food use case of 008.

`NutritionDay` answers everything the day screen shows in one request: entries, consumed,
target, balance, weight, other nutrients with coverage, water, and the week. It reads in
sequence, so a screen holds one connection of the pool at a time. `FoodShelf` answers what the
member can pick from. Both find foods through `LoggableFoods`, which reads the shared catalog
as the member and the own foods of the account.

`NutritionServices` builds the stores and the use cases once. The existing controller keeps the
routes of 008, and `NutritionDayController` holds the routes of this spec.

The web screens live in `apps/web/src/pages/nutrition/`. The Portuguese copy of these screens
is in one file. Until delivery 2 the target, measurement, and settings screens of 008 stay
available in the new navigation.

Delivery 2 adds three screens and no second record of what was eaten. A household measure only
converts to grams: the client reads every measure the member can use in one request, and the
diary keeps grams. A recipe is a saved meal with a yield, and logging it sends the grams of the
portions. Avaliação asks the server for the target of unsaved settings, so the formula stays in
one place. A planned meal is closed as eaten or replaced in the same transaction that writes its
diary entries, so it is never logged twice. `PortionAdjustment` finds the grams that bring the
day closest to energy and the three macronutrients, each measured against its own target, with
every chosen food between half and twice its grams.

Delivery 3 adds one sealed record for each day, read with the day and with the range. Reminders
use the devices, the push sender, and the job that dose alerts already have: `DeviceAlertTick`
runs both, so there is no new schedule to configure. `NutritionReminders` says which reminders
opened in the last 30 minutes, counted on the instant, so midnight and a clock change are safe.

## 3. Requirement coverage

| Requirement | Design element | Test strategy |
| --- | --- | --- |
| FR-001, FR-002, FR-003 | `DiaryEntry`, `LogMeal`, `NutritionDay`, day screen | unit, route, e2e |
| FR-004 | `diary_entries.food_name` with backfill | migration test, e2e |
| FR-005 | `DayBalance`, plate | unit, e2e |
| FR-006 | `recorded_targets`, `NutritionDay.recordTarget` | route, e2e |
| FR-007 | `PostgresWeightStore.latestReading` | store, e2e |
| FR-008 | `NutrientUnit` | unit, e2e |
| FR-009 | `NutritionDay.copy` | route, e2e |
| FR-010, FR-011, FR-012 | `FoodShelf`, `OwnFood`, logger | unit, store, route, e2e |
| FR-013 | `water_entries`, `nutrition_goals` | store, e2e |
| FR-014 | Delayed deletion in the web client | e2e |
| FR-015 | Forced policies, export, deletion | migration, route, e2e |
| FR-020 to FR-029 | Evolution route and screen, second pull request | unit, route, e2e |
| FR-040 | `NutritionAssessment`, `NutritionMember.preview`, Avaliação | unit, route, e2e |
| FR-041, FR-043, FR-044 | `NutritionPlan`, plan store, Plano, Hoje, Evolução | unit, store, route, e2e |
| FR-042 | `PortionAdjustment` | unit, e2e |
| FR-045 | `saved_meals.yield_portions`, recipe form | store, route, e2e |
| FR-046 | `avoided_foods`, food sheet, comparison | store, e2e |
| FR-047 | `published_measures`, `member_measures`, logger | seed test, route, e2e |
| FR-048 | Forced policies, sealed texts, export, deletion | migration, route, e2e |
| FR-060 | `day_check_ins`, day screen, Evolução, report | store, route, e2e |
| FR-061 | `NutritionReminders`, `NutritionReminderRun`, Alertas | unit, store, e2e with a real push |
| FR-062 | Forced policies, column grant of the job, export, deletion | migration, route, e2e |

## 4. Data model

`20261217100000-nutrition-day.cjs`:

- `diary_entries`: `meal_slot`, `eaten_at`, `food_name`, `own_food_id`; `food_id` becomes
  optional. An entry never has both foods. The names of older entries come from the catalog.
- New, all scoped by account: `own_foods`, `recorded_targets`, `favorite_foods`, `saved_meals`,
  `saved_meal_items`, `water_entries`, `nutrition_goals`.

`20261217110000-nutrition-evolution.cjs`:

- New `timeline_marks`, scoped by account, with the text sealed by `HealthFieldVault`.
- `nutrition_goals`: `weight_kg` and `weight_set_on`.

`20261218100000-nutrition-foods.cjs`:

- `saved_meals.yield_portions`: present only on a recipe.
- New, scoped by account: `avoided_foods` and `member_measures`.
- New, shared and read-only for the member: `published_measures`, with the source and the page.

`20261218110000-nutrition-assessment.cjs`:

- New `nutrition_assessments`, one sealed row per account.

`20261218120000-nutrition-plan.cjs`:

- New, scoped by account: `plan_items`, `plan_outcomes` (eaten or replaced, with the diary
  entries it wrote), and `shopping_ticks`.

`20261219100000-nutrition-routine.cjs`:

- New, scoped by account: `day_check_ins` (sealed answers) and `nutrition_reminders`.
- New, only for the job: `nutrition_reminder_sends`, kept for seven days.
- The job role reads `account_id`, `local_day`, and `meal_slot` of `diary_entries`, by column, and
  only of accounts with meal reminders on.

Deleting an own food empties the reference in the diary, which keeps the name and the nutrients,
and removes the food from favorites and saved meals.

## 5. Interfaces and contracts

All under `/v1/app/nutrition`, defined in `packages/contracts/src/nutrition.ts`.

| Method and path | Purpose |
| --- | --- |
| `GET /day?day=` | Everything of one day; without `day`, today |
| `POST /diary/meals` | One to thirty foods into a meal |
| `POST /diary/copies` | Copies a meal or a day; answers what was skipped |
| `PATCH /diary/:id` | Portion, meal, or time |
| `GET /shelf` | Recent, favorites, saved meals, own foods |
| `POST /own-foods`, `PUT` and `DELETE /own-foods/:id` | Own foods |
| `PUT /favorites` | Marks or unmarks a favorite |
| `POST /saved-meals`, `DELETE /saved-meals/:id` | Saved meals |
| `POST /water`, `DELETE /water/:id` | Water |
| `PUT /goals` | Daily water goal and target weight; only the given one changes |
| `GET /evolution?days=` or `?from=&to=`, with `&compare=1` | Sums, means, weights, nutrients, and marks of up to 365 days |
| `POST /marks`, `DELETE /marks/:id` | The member's own marks |
| `GET /foods?q=&category=` | Search without accents, within a category |
| `POST /measures`, `DELETE /measures/:id` | Own household measures; `GET /shelf` also answers the published ones and the foods to avoid |
| `PUT /avoided` | Marks or unmarks a food to avoid |
| `PUT /saved-meals/:id` | Edits a saved meal or a recipe |
| `GET` and `PUT /assessment` | The assessment |
| `POST /target/preview` | The target of unsaved settings; stores nothing |
| `GET /plan?day=` | The week of that day: meals, sums, targets, adherence, shopping |
| `PUT /plan/meals` | Replaces one planned meal; no foods removes it |
| `POST /plan/copies` | Copies up to seven days |
| `POST /plan/adjustments`, `PUT /plan/portions` | Computes the portions; saves the accepted ones |
| `POST /plan/outcomes`, `DELETE /plan/outcomes/:day/:slot` | Closes a planned meal; undoes it |
| `PUT /plan/shopping` | Ticks a food of the week |
| `PUT /check-ins` | How a day went; empty answers remove it. `GET /day` and `GET /evolution` answer it |
| `GET` and `PUT /reminders` | Meal and water reminders |

Photos and lab results keep their routes of 012. The screen reads them there and builds their
marks, so no health record is copied. The report is the printed page and the CSV is built in the
browser from the same answer; neither is stored.

A refused meal answers with the reason and `items.N`, the food that stopped it.

## 6. Security and privacy

Every table has a forced row-level policy on the account, and the operator role has no grant.
The controllers take the account from the access token only. The log lines hold the action and
the record id. The export and the deletion of 008/FR-015 cover every new table, and deleting the
account removes the rows by cascade.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A new goal rewrites the history | The target is recorded by day and never recomputed (decision 0028) |
| A total hides missing data | Each nutrient says how many foods had the value |
| The catalog has implausible values for liver and minerals at zero | The four minerals at zero count as no data (FR-024); the correction of the source is a Linear task |
| Vitamin A mixes two units in the catalog | Evolução leaves it out of sums and of the reference (FR-024); XNU-187 corrects the source |
| A reference is read as a prescription | The values are the Dietary Reference Intakes [published by Health Canada](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables.html), named on the screen as a comparison |
| An unfinished day counts against the member | Today is open and is not compared (FR-023) |
| The deletion is lost when the page closes | The client sends the pending deletion when the page is hidden |
| A household measure is guessed | The published ones come from the [Tabela de Medidas Referidas para os Alimentos Consumidos no Brasil](https://biblioteca.ibge.gov.br/visualizacao/livros/liv50000.pdf) of IBGE, with the page of each, only where the food and its state match; the rest are the member's own |
| Adjusted portions are read as a prescription | Only foods the member chose change, within half and twice, shown before saving and labeled as a calculation |
| A member trusts the avoid mark as an allergen check | The screen says the catalog has no allergen data wherever foods are marked |
| Planning the past raises the adherence | A past day cannot be planned (AC-041.3) |
| A reminder shows health data on a locked screen | The message is fixed and generic; e2e decrypts it |
| A reminder arrives hours late | It is dropped 30 minutes after its time |
| A reminder nags about a meal already logged | The job skips it and reads only the meal, by column grant |
| The old tests lose coverage with the new form | Each criterion of 008 keeps its test, with new steps |

## 8. Decisions

[0028](../../decisions/0028-nutrition-history-is-recorded.md), and 0005, 0012, 0015, 0019, 0023.

## 9. Rollout

The migration is additive except for the optional `food_id`. Undoing it removes the entries of
own foods, which the earlier shape cannot hold. No feature flag.

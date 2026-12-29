# Plan 029: Nutrition experience

- **Spec:** [spec.md](spec.md) (`Approved` on 2026-12-24)
- **Status:** Draft
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Approved by the owner on 2026-12-24 |
| II. Spec is source of truth | Pass | 014, 020, and decision 0027 carry the amendment |
| III. Testable requirements | Pass | Each AC has a task in `tasks.md` |
| IV. Traceability | Pass | IDs in tests, commits, and pull requests |
| V. Explicit uncertainty | Pass | Section 11 of the spec holds approved defaults |
| VI. Health data is sensitive | Pass | Section 6 |
| VII. Simplicity | Pass | No new service, no new dependency, no feature-flag system |
| VIII. Decisions are recorded | Pass | Decision 0043 |
| IX. Public artifacts stay neutral | Pass | The name guard runs on each commit. XNU-341 is Done. The hook is not skipped |
| X. Linear | Pass | XNU-332 and its children |
| XI. Code standard and security | Pass | Rules in `packages/domain`, use cases in `packages/application`, stores in `packages/adapters` |
| XII. Local tests on PGlite | Pass | Real Postgres runs in CI |
| XIII. One coach, four roles | Pass | The professional gains no right |

## 2. Approach

**Six deliveries, each useful alone.** Each is one or more pull requests to `dev`, with its
end-to-end tests. An unfinished tab is never merged: the old screen stays until the new one
covers it.

| Delivery | Content | Issues |
| --- | --- | --- |
| D1 | Hide the menus that fail the floor. Measure the hosted catalog | XNU-333 |
| D2 | Eat and plan from a recipe, paged recipes, tag failure, navigation, language, notices | XNU-335, XNU-336, XNU-337, XNU-338 |
| D3 | Reviewed recipes, new menus, and the retirement of the old ones | XNU-334, XNU-342 |
| D4 | Agora and Semana | XNU-343 |
| D5 | Cozinha and Dietas | XNU-344 |
| D6 | Resultado, Minha meta, and Quem vê | XNU-339 |

**The server decides, the screen shows.** Which dish fits, how a week is filled, and how a
day is scaled are rules of the domain, computed by the API. The browser only multiplies
the grams and nutrients it already has while a slider moves, so a drag never waits for
the network. When the member confirms, the API computes the result again from the catalog.

**The plate is one component.** It receives foods, grams, and a scale, and draws SVG. A
food has its own drawing or the drawing of its category. The categories are the ones
`photoOf` already knows, so every food has a picture from the first delivery that uses it.

**Two gaps found in the code while planning.**

1. `DietCatalogImport` inserts and updates recipes and never removes one that left the
   file. Replacing the catalog file would leave the 300 old recipes on the hosted database.
   The importer will retire each recipe that is not in the file (XNU-342).
2. A planned meal stores foods and grams, without the dish they came from. Semana and
   Agora need the name. The plan will store the dish name and its origin (XNU-343).

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001, FR-002 | `NutritionNav` with seven tabs and prefix matching; routes in `app.tsx`; redirects keep the query | e2e at 375 px and for each address |
| FR-003 | `copy.ts` and the texts of `access*.tsx`, `code-reader.tsx`, `meal-photo.tsx` | e2e with a list of forbidden English interface words |
| FR-004 | `dish-plate.tsx`, `food-art.tsx` | Unit for the size rule and the fallback; e2e for name and grams |
| FR-005 | `useUndo` around the existing toast; each write returns what is needed to undo it | e2e, with a refused write |
| FR-006 | One `Notice` for each tab, from `copy.ts` | e2e counts one per tab |
| FR-007 | Native range inputs controlled by React; touch-then-place for the week | e2e drag from end to end, and keyboard |
| FR-010, FR-011, FR-013 | `NextMeal` rule, `GET /nutrition/day/next` | Unit for the order; e2e on the screen |
| FR-012 | Existing `diary/meals`, with grams of the chosen size | e2e reads the diary |
| FR-014 | Existing day view, check-in, and water | Existing `nutrition-day`, `nutrition-diary`, and `nutrition-routine` suites, moved to the new screen |
| FR-020, FR-021, FR-022 | `plan-week.tsx` over `PlanView`, with logged meals in the week | e2e |
| FR-023 | `WeekFill` rule, `POST /nutrition/plan/fill` and its undo | Unit for the choice; e2e for fill and undo |
| FR-024 | `NutritionPlan` shopping without closed meals or past days | Unit and e2e |
| FR-030 | `HomeKitchen` rule, `HomeFoods` use case, `GET` and `PUT /nutrition/home-foods`, `GET /nutrition/kitchen` | Unit for the order, isolation test, export and deletion test, e2e |
| FR-031 | Page and cursor on `GET /nutrition/diet-recipes` | Contract test and e2e |
| FR-032 | `recipe-dialog.tsx`, used by every tab; `/nutricao/receitas/:id` opens it | e2e |
| FR-033, FR-034, FR-042 | `DietCatalogRules` in the domain, run by the importer and by a test on the files. Since 037 a person reviews each recipe in the backoffice, in the area Receitas (FR-033) | Unit, seed test, e2e of 037 |
| FR-035 | Tag mutation with rollback and message | e2e with a refused write |
| FR-040 | Stored `foods.diets` reviewed membership (null without review), and `limits` of each diet; `GET /nutrition/diets/:slug/day`; diet shell strip | e2e, with an empty diary too |
| FR-041, FR-043 | `DietDay` in `packages/domain/src/diet-day.ts`: one factor, macronutrients, shortage, limit | Unit for the ten diets at four targets; e2e |
| FR-046 | Entenda a dieta: illustrated plate, foods in and out, catalog charts, paragraph cards, quiz | Unit for the chart means; e2e AC-046.1, AC-046.3, AC-046.4 |
| FR-047 | Plate and twelve foods in one view; eat, plan with a name, save | Unit for the goals; e2e AC-047.1 to AC-047.8 |
| FR-071 | Shells of Agora, Semana, diet, recipe, Cozinha recipes, Resultado rail, Quem vê | e2e AC-071.1 and AC-071.2 |
| FR-044 | Existing choice, then the fill of FR-023; the screen names planned meals that stay | e2e for AC-044.1 and AC-044.2 |
| FR-045 | Start hour of the window in the diet choice | e2e; the 5:2 tests of 020 stay |
| FR-050 to FR-052 | `ResultSentence` in `evolution-data.ts` over the existing evolution endpoint | Unit with zero, one, and two weights; e2e |
| FR-053 | `body-figure.tsx` with an equivalent list | e2e by keyboard |
| FR-054 | Existing parts of Evolução and Avaliação as links | Existing suites, moved |
| FR-060 to FR-063 | `goal-slider.tsx` over `target/preview` and `settings` | e2e |
| FR-070 | `access.tsx` with a preview from the existing granted sections | e2e with the professional's next read |
| NFR-001 | Text equivalents, focus order, reduced motion | `nutrition-a11y.spec.ts` on the seven tabs at 375 px and 200% |
| NFR-002 | Local scaling | e2e with the network delayed by 2 seconds |
| NFR-003 | One e2e for each AC | Coverage script of T-003 |
| NFR-004, NFR-005 | No fixture import, no color literal outside `food-art.tsx` | Lint rule limited to the area |

## 4. Data model

| Change | Detail | Delivery |
| --- | --- | --- |
| `catalog_recipes.retired` | `boolean NOT NULL DEFAULT false`. A retired recipe is not listed, planned, or suggested. Opened by id, it stays readable, so an old link works | D3 |
| `catalog_recipes.reviewed_by`, `reviewed_on` | Written from the file. Both or neither. Null keeps the recipe out of the catalog. The file also says in `review` whether the person read the recipe alone or approved it with the others | D3 |
| `catalog_recipes.steps` | Each step becomes `{ text, minutes }`, with `minutes` null when the step has no wait. The reader accepts the old text form | D3 |
| `limits` in `diets.json` | Categories and foods the diet leaves out, its exceptions, and the most carbohydrate and sodium of one portion. Read by the importer | D3 |
| `diet_pages.limits` | Already stored. Categories and foods the diet leaves out, portion carbohydrate, sodium. Used instead of a second `excludes` column | D5 |
| `planned_dishes` | Account, day, meal, dish name, recipe or saved meal, scale, and `fill_id`. One row for each planned meal that came from a dish. Forced row-level security | D4 |
| `home_foods` | Account and food or own food. One row for each food. Forced row-level security | D5 |
| `member_diet_choices.window_start` | Whole hour from 0 to 16, 12 by default, which keeps the current 12:00 to 20:00 | D5 |

Each migration only adds. Existing plans have no dish row and show their food names, as today.

## 5. Interfaces and contracts

All under `/v1/app`, with the member's session. Schemas go to `packages/contracts/src/nutrition.ts`.

| Endpoint | Request | Response | Errors |
| --- | --- | --- | --- |
| `GET /nutrition/day/next` | `day` | Next meal without a record or none, if it is planned, energy left, and up to five dishes with foods, grams of one portion, and size. A planned meal gets up to four others. An empty list says that no dish serves the meal | 422 future day |
| `GET /nutrition/diet-recipes` | Existing filters, `after`, `limit` up to 24 | Page and next cursor | 422 limit |
| `GET /nutrition/diet-recipes`, `GET /nutrition/diets/:slug` | Existing | Each recipe summary adds `plate`: the name, category, and grams of the foods in one portion | Existing |
| `GET /nutrition/diets` | Existing | Each diet adds `dishes`: one summary for breakfast, one meal, and one snack | Existing |
| `POST /nutrition/plan/meals` | Existing, plus an optional dish | Existing | 409 meal already logged |
| `POST /nutrition/plan/fill` | Week, today | `fillId`, meals filled, meals left free with the reason | 409 nothing free |
| `DELETE /nutrition/plan/fill/:id` | None | Meals cleared. A meal changed or logged after the fill stays | 404 |
| `GET`, `PUT /nutrition/home-foods` | `PUT` sends the whole set | `GET`: the foods at home, and the foods of the dishes that can be cooked with how many dishes use each. `PUT`: 204 | 422 unknown food |
| `GET /nutrition/kitchen` | `diet`, `after`, `limit` up to 24 | Dishes by missing foods, then by time, with each food marked as at home or not, the total, and how many lack nothing | 422 diet, limit, or cursor |
| `GET /nutrition/diets/:slug/day` | `day`, `kind=training\|rest` | Factor, scaled dishes, totals, target or null, protein shortage, state of the limit, foods of today that leave, and whether today is a lower-energy day | 404 diet, 422 invalid day. No target is 200 with `target: null` |
| `PUT` of the diet choice | Existing, plus `windowStart` | Existing, plus the start hour | 422 hour outside 0 to 16 |

The undo of a logged dish deletes the entries whose ids the log returned, through the
existing `diary/:id`. `PUT` for the foods at home sends the whole set, so a repeated
request changes nothing.

## 6. Security and privacy

- The account comes from the session only. `planned_dishes` and `home_foods` have forced row-level security, and a test reads them from a second account.
- Both tables enter the export and the deletion of 008/FR-015 in the pull request that creates them.
- The foods at home are not read by the granted sections of 021, and a test proves it.
- The comparison with today's diary is computed in the request and is not stored or logged. The suggestion of 020/FR-008 keeps its own query, which does not read the diary.
- Dish names are text from the catalog or the member and are rendered as text.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| 30 reviewed recipes for each diet take longer than the code, and the count invites repetition again | A recipe may serve several diets, so the catalog needs fewer than 300. The importer rejects a repeated combination. Drafts go to review in batches, one diet at a time. D3 is independent. Until a diet has a menu that passes, its text and its reviewed recipes are shown, and the member can still fill the day with other dishes |
| An agent approves its own recipes | An agent may draft. `reviewed_by` names a person, and the pull request of the recipes needs the owner's written approval |
| The old recipes are retired before the new ones exist | The importer refuses a file that would leave a diet with no recipe, and writes in one transaction |
| Conflict with XNU-330 (chart, shell, tokens) and XNU-327 (`access.tsx`) | D4 starts after XNU-330 lands and D6 starts its access part after XNU-327 lands. D1 to D3 do not touch those files, except the two words of navigation in D2, which are rebased |
| A capability is lost in the move | T-002 writes the table of capability, old test, and new place. The old tests move with the screen and none is deleted without its replacement |
| Two sessions edit the same week | The fill and its undo act only on meals that are still free or still from that fill |
| Local `origin/dev` is out of date (XNU-340) | Fetch and rebase before D1. No product code is written on the old base |
| The name-guard list was missing (XNU-341) | XNU-341 is Done. The hook is not skipped |
| The import is slow, or a parallel read fails on PGlite | Rows are written in batches, as today. The reads of one request run one after another, because PGlite has one connection |
| The hosted database is changed without the owner asking | T-026 runs only on the owner's explicit request. Everything before it runs on the local database |
| Migration order collides with another branch | The timestamp is chosen after the rebase, later than the newest one on `dev` |

## 8. Decisions

- [0043](../../decisions/0043-nutrition-in-portuguese.md), created by this work.
- [0027](../../decisions/0027-product-english-only.md), with the exception above.
- [0050](../../decisions/0050-nutrition-dishes-in-3d.md), the dish in 3D, created by this work.
- 0005 for the interface base and the code standard.

## 9. Rollout

1. The hosted database gets each migration before the code that reads it.
2. D1 is a filter in the API: a menu below 1,200 kcal is not returned. It needs no migration and is reverted by reverting its commit.
3. D3 runs the importer, on the hosted database only when the owner asks for it. To go back, the earlier file is imported again: its recipes return, because retirement is a mark and not a deletion.
4. From D4 on, each tab replaces its old screen in the pull request that covers it, and the old address redirects in the same pull request.

### XNU-365 • T-010 browser synchronization

Today and Nutrition share a cached day. Start with an empty day visible on Today.
Create the lunch plan from the other session before navigating to Nutrition. Only
a fresh day read can now render that lunch. Remove it remotely after the browser
can act on it. Check the refused write and the resulting diary without changing
timeouts or bypassing actionability. In the undo case, start the persisted diary
check alongside the receipt check to avoid spending the undo window on serial reads.

## Choices of D4

- **Energy of a suggestion.** The energy left, without what later planned meals hold, is shared
  among the meals still free by their usual part of the day (20, 10, 30, 10, 25, and 5%). The
  aim is never below half of a usual meal, so a day past its target does not suggest skipping one.
- **Size.** A dish is offered between half and twice its portion, by tenths. The size on the
  screen goes in the write: `POST /nutrition/plan/outcomes` takes `scale` for a planned meal
  that was eaten, and the plan keeps its own grams.
- **Own dishes.** A saved meal has no occasion, so it serves every meal. A dish with an avoided
  food, with one that left the catalog, or with an unknown energy is never offered.
- **Next meal.** It is the one after the last logged. A meal that was skipped before it is not
  offered again, and it is still open on the day strip.
- **Low days of 5:2.** Filling the week leaves their meals free and says so. The catalog has no
  menu for a day of that energy, and the product does not invent one.
- **Today in Semana.** The energy of today is what the diary has, equal to Agora. What is still
  planned is written apart.
- **Phone.** The days of the current week that are over stay behind one button, so today comes first.
- **Undo of a copied plan.** Each space goes back with a check of what the copy left there, so a
  later change is not replaced (AC-005.4).

## Choices of D5, Cozinha

- **Place.** The foods at home are the first tab of Alimentos, "Em casa". The page takes the name
  Cozinha and opens on it since T-060. A line on Catálogo says how many dishes can be cooked now.
- **What is a dish.** The same as in Agora: the catalog recipes and the saved meals of the member,
  without a dish that has an avoided food, a food that left the catalog, or an unknown energy.
- **Diet.** The dishes follow the active diet, and the screen says so. One button shows every diet.
- **Order.** Missing foods, then time, then name. A dish whose steps say no time comes after the
  ones that do. A food that comes twice in a dish is missing once.
- **Same food.** A food at home is that food of the catalog. The product does not guess that two
  foods replace each other.
- **What to mark.** The foods of the dishes come first, the most used before. Any other food of
  the catalog, or an own food, is found by the search.
- **Undo.** Each mark can be undone for six seconds. The undo takes back that food alone, so it
  does not replace what was marked after it.
- **Undo of an own food.** A new food is deleted, and a changed one gets its earlier label back,
  with its day. A code that moved returns to the food that had it. A deleted food leaves every
  screen at once and the server after six seconds, because its measures, its marks, and its place
  in the recipes go with it. Leaving the page deletes it at once.
- **Phone.** The foods slide in two rows, so the dishes come right after them.

## Choices of D5, Dietas

- **Answers out of order.** The scaled day carries its kind, and the screen shows it only for the
  chosen kind.
- **Hours of the meals.** The server answers for the stored window. The screen moves them with the
  dial, from the breakfast, so the hours follow before the window is saved.
- **Limit.** The limit carries its nutrient, and the unit comes from it.
- **Dishes placed in a row.** A dish that lands while the last one is still being written waits for
  its turn, so none is lost and each undo gives back the right meal. The tray keeps one height, so
  the spaces do not move when a dish is picked up (AC-021.1).
- **Migration.** The start of the window is in `20270107150000`, after the last one of `dev`.

## Choices of D6

**Resultado**

- **Today in the means.** The server leaves the open day out of every mean: the period, the weeks,
  the weekdays, the meals, the nutrients, the variety, and the observed expenditure (FR-052). The
  screen counts the finished days of the period. The CSV and the day itself still show today.
- **First sentence.** It uses the first and the last weight of the period, as recorded. It says the
  change and the distance to the target weight, and it never says if that is good or bad. With no
  weight, or with one, it asks for the next one in place. A second weight on the same day would
  replace the first, so then it sends the member to Progresso, where the day is chosen.
- **One day.** The weight line is above the tabs, so the chosen day is in every part.
- **State of a day.** Each state has its own shape beside its color.
- **Measurements.** The body figure and a list choose one measurement. The change is since the
  record before it, and the chart shows that measurement alone.
- **Nothing recorded.** A number that has no record has no card, and an empty Corpo is one card.
- **Undo.** Writing a mark and removing one can both be undone.

**Minha meta**

- **The control.** It moves in steps of 25 kcal, from the basal rate, rounded up to a step, to
  500 kcal above the expenditure, or to the stored goal when that is higher. Below zero the goal is
  Perder gordura, at zero Manter, above zero Ganhar músculo, each with its own protein and fat of
  008/FR-007. The three names on the control go to the usual step of each goal, and never below the
  basal rate.
- **Ajuste fino.** The exact fields accept an energy below the basal rate, because a professional may
  ask for it. The screen says so.
- **The plate.** It draws the three macronutrients of a lunch of the tried goal, 30% of the day, as
  one food each: tofu for protein, rice for carbohydrate, and avocado for fat, so it suits every
  diet. The screen says that it is a drawing of proportions and not a dish to eat. It needs no
  catalog, so it is there also when Agora has nothing to suggest.
- **Pace.** The step of energy in seven days divided by 7,700 kcal per kilogram, the number of
  014/FR-027. The screen says it is an estimate.
- **What is missing.** Only the missing fields are shown, each with its reason. The others stay
  closed, one step away.
- **Undo of the goal.** The earlier goal returns whole. A factor that followed the level follows it
  again: the settings accept `factor: null` for that. The weight of the day is not undone here, it is
  corrected in Progresso.
- **Ficha.** One question open at a time, with its answer in sight when it is closed.

## Choices of the close (T-060 to T-062)

- **Tabs on a phone.** Seven links in one row, each with its icon over its name. A name of two words
  takes two lines, so nothing slides and nothing is cut at 375 px.
- **Medidas.** The page keeps its address and is a page of Resultado, with a way back to it. Minha
  meta has two parts, Meta and Ficha.
- **Cozinha.** It opens on Em casa. Each part has its own `parte`, so the catalog is one address.
- **Addresses that moved.** `/nutricao/meta`, `/nutricao/ajustes`, and `/nutricao/medidas` open the
  new page and keep their query.
- **Test ids.** `nutrition-nav-*` keep the old words, so the branches of other agents still pass.
- **Lint.** The rule reads the screens of the area. The food drawings, which have their own colors,
  live in `packages/ui`.

## T-066 — keep the published evidence limit in Detox's first block (XNU-522)

FR-040/FR-046 and AC-046.4 require the weak-evidence sentence in the initial
explanation, including after catalog updates. Keep the approved descriptive
food-pattern summary and restore the previously published weak-evidence
sentence before it, within the existing one-or-two-sentence strip. Preserve
the complete body, quiz, classification and stored limits. Extend the existing
real acceptance with a deliberately older stored summary, run the actual catalog
reseed, verify PostgreSQL and the typed member API, and assert the sentence in
the first browser block. Keep every original plate/chart/ceiling/mobile assertion,
title and timeout. No database or publication-policy migration is required.

# Plan 020: Diet recipes and menus

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-19

> The owner ordered implementation of the diet recipe plan on 2026-12-19 and later said the work stays local. This plan covers spec 020. It does not write the hosted database.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 020 is the source. The owner ordered implementation of that plan. |
| II. Spec is source of truth | Pass | Screens and seed follow FR-001 to FR-015. |
| III. Testable requirements | Pass | Each acceptance criterion has a Playwright or store proof. |
| IV. Traceability | Pass | Tasks name the requirement IDs. |
| V. Explicit uncertainty | Pass | Section 11 of the spec has no open question. |
| VI. Health data is sensitive | Pass | Active diet, window, tags, and copies stay on the account. Catalog text is not a health record. |
| VII. Simplicity | Pass | One catalog, one choice row, recipes computed from food nutrients. |
| VIII. Decisions are recorded | Pass | Local-only work is the owner's later instruction. |
| IX. Public artifacts stay neutral | Pass | Diet pages cite published patterns without naming a competing product. |

## 2. Approach

The catalog lives in four tables written by the seed: diet pages, recipes, recipe items, and menus. A recipe item points at a catalog food and stores grams. Portion macros are summed from the food's working nutrients when the recipe is read, so a later nutrient correction shows on the next open.

The member's active diet, fasting window, and dismissed suggestion live in one row per account. Copying a catalog recipe writes a normal saved meal of 014. Diet tags on an own recipe are a join table.

The customer screens add Dietas to the nutrition nav, show the catalog on Receitas, and offer pre-training and post-training recipes on Hoje when the day is a training day.

The seed reads `tools/seed/data/diets.json`, `diet-recipes.json`, and `diet-menus.json` after the food import. A recipe whose food name is missing is skipped and counted. Production still skips demo accounts.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001, FR-002 | Dietas list and diet page | e2e opens the ten diets and the keto and detox notices |
| FR-003 to FR-006 | Recipe catalog, occasions, menus | Seed test counts 30 recipes and six occasions; e2e opens menus |
| FR-007, FR-009 | Active diet and Receitas filters | e2e sets Vegana and filters dessert |
| FR-008 | Suggestion from goal and training plan | Unit test of the suggestion rule; e2e never shows Detox |
| FR-010, FR-011 | Copy and tags | e2e copies a four-portion recipe and logs one portion |
| FR-012 | Hoje shortcut | e2e on a training day |
| FR-013, NFR-001 | RLS and export/deletion | Store isolation test and export fields |
| FR-014, FR-015 | Seed importer | Seed twice; missing food skips the recipe |
| NFR-002 to NFR-004 | Computed macros, Portuguese screens, file seed | Recipe open after seed; no network in the importer |

## 4. Data model

- `diet_pages`: slug, name, summary, body, sort.
- `catalog_recipes`: id, slug, name, occasion, yield, steps.
- `catalog_recipe_diets`: recipe and diet.
- `catalog_recipe_items`: recipe, food, grams, position.
- `diet_menus`: diet, day kind, occasion, recipe, position.
- `member_diet_choices`: account, active diet, fasting window, suggestion dismissal.
- `saved_meal_diets`: saved meal and diet tag.

Catalog tables are readable by `app_customer`. Member tables use the account policy.

## 5. Interfaces and contracts

Member routes under `/v1/app/nutrition/diets`:

- `GET /diets` list, choice, and suggestion
- `GET /diets/:slug` page, recipes, menus
- `GET /diet-recipes` catalog with diet, occasion, and name filters
- `GET /diet-recipes/:id` one recipe with portion macros
- `POST /diet-recipes/:id/copy` copy into saved meals
- `PUT /diets/choice` active diet and window
- `PUT /diets/suggestion` dismiss
- `PUT /saved-meals/:id/diets` tags

## 6. Risks

- A generated recipe can miss a catalog food. The seed refuses to publish that recipe.
- 300 recipes make the seed file large. The importer writes by slug and is idempotent.
- Hosted seed is out of this delivery. The owner required local work only.

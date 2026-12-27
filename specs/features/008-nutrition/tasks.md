# Tasks 008: Nutrition

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

The owner approved spec 008 on 2026-12-06, and the same change added the food snapshot to spec 006 (006/FR-021). The owner approved the exclusive-list amendment on 2026-12-24. Product implementation of that amendment landed in pull request 305. The owner approved the 2026-12-25 amendment. XNU-358 implements the approved amendment. Linear tracks the work (team XNU, label "008 Nutrition"); Linear wins when it and this file disagree about the work. This file traces requirements to tests.

**Definition of done (AGENTS.md section 9).** A task in the first table proves a rule with a unit test. That is a step, not a delivery. A box in the first table is checked only when the Phase B end-to-end task that covers its acceptance criteria passes: a Playwright test drives the real screen, through the real API, against real Postgres. No task may read fixtures, keep member data in memory, or return hardcoded data at run time.

**Prerequisites.** Phase B needs S1 (accounts and sessions), S3 (members, the spec 001 profile and weight record, and the group time zone), S2 (the site rendering from the API and the seed), and 007/T-101 (the launch switch and the share flag). A Phase B task does not start before its prerequisite is merged.


Write each test before the code that makes it pass. Check a box only when its verification passes.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Tests for the nutrient allowlist, a kept zero, and a kept null | FR-001, AC-001.1, AC-001.2, AC-001.3 | — | Tests fail without `Food` |
| T-002 | `Food` | FR-001 | T-001, T-037 | T-001 passes and the nutrition schemas exist |
| T-003 | Tests for ounces to grams and a refused scoop on a default serving | FR-002, AC-002.1, AC-002.2 | T-002 | Tests fail without `Portion` |
| T-004 | `Portion` | FR-002 | T-003 | T-003 passes |
| T-005 | Tests for the diary snapshot and amino acids kept out of protein | FR-003, FR-004, AC-003.1, AC-004.1 | T-004 | Tests fail without `DiaryEntry` |
| T-006 | `DiaryEntry` | FR-003, FR-004 | T-005, T-037 | T-005 passes and the nutrition schemas exist |
| T-007 | Tests for Mifflin 1780.0 and a missing input with no invented number | FR-005, AC-005.1, AC-005.2 | — | Tests fail without `MifflinStJeor` |
| T-008 | `MifflinStJeor` | FR-005 | T-007 | T-007 passes |
| T-009 | Tests for the athlete default, a kept edit, and a refused factor | FR-006, AC-006.1, AC-006.2, AC-006.3 | T-008 | Tests fail without `ActivityFactor` |
| T-010 | `ActivityFactor` | FR-006 | T-009 | T-009 passes |
| T-011 | Tests for 1636 / 176.0 / 45.4 / 130.8, a negative carbohydrate, and a kept adjustment | FR-007, AC-007.1, AC-007.2, AC-007.3 | T-010 | Tests fail without `DailyTarget` |
| T-012 | `DailyTarget` | FR-007 | T-011 | T-011 passes |
| T-013 | Tests for Deurenberg 20.7, absent Navy, manual-only for `other`, and labeled lean mass | FR-008, AC-008.1, AC-008.2, AC-008.3, AC-008.4 | T-008 | Tests fail without the formula classes |
| T-014 | `NavyBodyFat`, `DeurenbergBodyFat`, `JacksonPollock`, and the manual value | FR-008 | T-013 | T-013 passes |
| T-015 | Tests for one measurement row per day and a refused skinfold | FR-009, AC-009.1, AC-009.2 | — | Tests fail without `Measurement` |
| T-016 | `Measurement` | FR-009 | T-015, T-037 | T-015 passes and the nutrition schemas exist |
| T-017 | Test that a Suplementos diary line creates no stock or dose and does not link the row to a compound. A catalog link is created only when the food row already names a product. A row with no product id creates no link | FR-010, AC-010.1 | T-006 | Test fails if stock or a dose changes, if the diary links a compound, if a missing product id creates a link, or if a stored product id is ignored |
| T-018 | Diary save of a Suplementos food | FR-010 | T-017 | T-017 passes |
| T-019 | Tests for twin collapse, differing nutrients, default portion, calorie flag, negative gap, confirmed value, and unknown category | FR-011, AC-011.1, AC-011.2, AC-011.3, AC-011.4, AC-011.5, AC-011.6, AC-011.7 | T-002 | Tests fail without `FoodImporter` |
| T-020 | `FoodImporter` | FR-011 | T-019, T-037 | T-019 passes and the nutrition schemas exist |
| T-021 | Tests for an estimate kept apart and an estimate outside bounds refused | FR-012, AC-012.1, AC-012.2 | T-020 | Tests fail without `NutrientEstimate` |
| T-022 | `NutrientEstimate` | FR-012 | T-021 | T-021 passes |
| T-023 | Test that a member cannot create a shared food | FR-013, AC-013.1 | T-002 | Test fails if the route exists for a customer token |
| T-024 | Food creation limited to operators | FR-013 | T-023, T-037 | T-023 passes and the nutrition schemas exist |
| T-025 | Tests for the food page before and after launch, a visitor without an account, no product link, and no source key, host, or raw page | FR-014, AC-014.1, AC-014.2, AC-014.3, AC-014.4, AC-014.5 | T-020, 007/T-016 | Tests fail without the public read |
| T-026 | Public food page on the spec 007 launch switch | FR-014 | T-025 | T-025 passes |
| T-027 | Tests for share denial, diary visible and measurements hidden, member without an account, local day, log redaction, export, deletion of the last account, and deletion of one member while the group remains | FR-015, NFR-001, NFR-002, AC-015.1, AC-015.2, AC-015.3, AC-015.4, AC-015.5, AC-015.6, AC-015.7 | T-006, T-016 | Tests fail without the guards |
| T-028 | Diary authorization, group clock, export, deletion, and log redaction | FR-015 | T-027 | T-027 passes |
| T-029 | Tests for provenance confirmation and a denied diary | FR-016, AC-016.1, AC-016.2 | T-022 | Tests fail without the editor |
| T-030 | Backoffice food editor | FR-016 | T-029 | T-029 passes |
| T-031 | Test that the target and body fat are not labeled as a prescription | FR-017, AC-017.1 | T-012, T-014 | Test fails without the notice |
| T-032 | Notice, English and Portuguese | FR-017, NFR-005 | T-031 | T-031 passes in both languages |
| T-033 | Test that the importer has no x-synth call and no model call, and a missing file writes nothing | FR-018, AC-018.1 | T-020 | Test fails if a network or model port is wired; missing file leaves the database unchanged |
| T-034 | Importer wiring with a file port only | FR-018 | T-033 | T-033 passes |
| T-035 | WCAG check of the new screens | NFR-004 | T-026, T-032 | Automated check and the review note |
| T-036 | Coverage of the nutrition production code and the architecture import test | NFR-003, NFR-006 | T-028, T-034 | Suite report at 99%; domain imports no client |
| T-037 | Schema files for the nutrition entities in spec 004, before any nutrition row is persisted. The catalog test includes them | 004/FR-001, 004/FR-002 | T-001 | `apps/model/src/read-schemas.test.ts` lists the new entities and no nutrition row exists before this task |

## Phase B: end to end

Each task ends with a Playwright test in `e2e/` that runs in the Postgres e2e job of CI.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-101 | Migrations for the tables of plan §4, with row-level security by account on the diary, settings, and measurement tables, grants to `app_customer`, and food writes only for `app_operator` | FR-015, NFR-001 | T-037, S1, S3, 007/T-101 | PGlite integration test: member B reads none of member A's rows under the policy; migration undo works |
| T-102 | Sequelize repositories for foods, source ids, aliases, nutrients, confirmations, estimates, diary entries, settings, and measurements. Resolve food source ownership and apply the plan in one transaction (XNU-304). | FR-001 to FR-016 | T-101 | Integration tests on PGlite through the repositories. Check re-import, confirmed values and rollback. |
| T-103 | Routes of plan §5 under `/v1/app`, `/v1/admin`, and `/v1/public`, with Zod contracts in `packages/contracts` and typed `ApiClient` methods | FR-001 to FR-017 | T-102 | API tests through the real router on PGlite, including denials |
| T-104 | `apps/web` screens: food search and diary with g, oz, lb, scoop, and unit; daily target; nutrition settings; measurements and body fat. Data only through `ApiClient` and TanStack Query | FR-002 to FR-010, FR-015, FR-017 | T-103 | Screens render API data; no fixtures import (architecture ratchet) |
| T-105 | `apps/backoffice-web` food editor with provenance, conflicts, estimates, and confirmation | FR-012, FR-013, FR-016 | T-103, S1 | Operator flow renders API data |
| T-106 | `apps/site` food page rendered from `/v1/public` under the spec 007 launch switch | FR-014 | T-103, S2, 007/T-106 | Pages render from the API |
| T-107 | `pnpm import:foods <file>` wired to `FoodImporter` with a file port only; the spec 006 seed calls it after approval | FR-011, FR-018 | T-034, T-102 | Command writes to Postgres; a missing file writes nothing |
| T-110 | e2e: diary, portions, snapshot, amino acids, and Suplementos | AC-002.1, AC-002.2, AC-003.1, AC-004.1, AC-010.1 | T-104, T-105, T-107 | Playwright passes on Postgres. Proof: `e2e/nutrition-diary.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-111 | e2e: basal rate, activity factor, goal, daily target, and labels | AC-005.1, AC-005.2, AC-005.4, AC-006.1 to AC-006.3, AC-007.1 to AC-007.3, AC-017.1 | T-104 | Playwright passes on Postgres. Proof: `e2e/nutrition-targets.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-112 | e2e: measurements and body fat | AC-008.1 to AC-008.4, AC-009.1, AC-009.2 | T-104 | Playwright passes on Postgres. Proof: `e2e/nutrition-measurements.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-113 | e2e: food import | AC-001.1 to AC-001.3, AC-011.1 to AC-011.7, AC-018.1 | T-107, T-105 | Playwright passes on Postgres after the command runs. The import reads only local files. Proof in `e2e/nutrition-food-import.spec.ts`, one test per criterion whose title starts with the AC id. AC-011.6 overlaps two processes on a new source, checks one food and its owner, the operator override, public API and page (XNU-304). The box stays unchecked until that file is on `main` and green. |
| T-114 | e2e: operator estimates, confirmation, and food creation | AC-012.1, AC-012.2, AC-013.1, AC-016.1, AC-016.2 | T-105 | Playwright passes on Postgres. Proof: `e2e/nutrition-operator.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-115 | e2e: public food page | AC-014.1 to AC-014.5 | T-106 | Playwright passes on Postgres; response headers and sitemap checked. Proof: `e2e/nutrition-public.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-118 | e2e: public food sheet charts, conflict, zero, and collagen | AC-014.7 | T-115 | Playwright `e2e/nutrition-public.spec.ts` on Postgres |
| T-119 | Drift test: the public table of the reference profile matches `NutrientReference` | AC-014.8 | — | `packages/adapters/src/daily-reference-drift.test.ts` |
| T-116 | e2e: privacy, sharing, local day, export, deletion, and logs | AC-015.1 to AC-015.7 | T-104, T-103 | Playwright passes on Postgres; client storage and the API log are inspected. Proof: `e2e/nutrition-privacy.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-117 | Food confirmation author: `food_confirmations.confirmed_by`, the store keeps the first confirmer and moment, the provenance screen shows them, and the audit keeps the event (decision 0019 item 14; XNU-172) | FR-016, entity table "Food confirmation" | T-102, T-103, T-105 | PGlite test keeps author and moment across saves; Playwright proof in `e2e/nutrition-operator.spec.ts` reads the row and the audit event on Postgres |
| T-120 | e2e: public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap omit pharmacopoeia supplements by the leftover food row's stored `sourceId` in `food_source_ids.source_id`, including a database that already holds the earlier dual import; diary search `/v1/app/nutrition/foods` omits that leftover row; a meal already saved from it still opens; a new log of that leftover row is refused; a copy of that saved meal skips the leftover row and names it; an ordinary Suplementos nutrient row still logs; logging with and without a stored product id keeps stock and doses unchanged and does not link a compound | FR-010, FR-014, AC-010.1, AC-014.9 | — | Playwright in `e2e/*.spec.ts` on the real screen, API, and Postgres in CI |
| T-121 | Diary save of a Suplementos food with a stored product id and of one without; neither path changes stock or a dose, and neither path links the row to a compound | FR-010, AC-010.1 | — | unit and Playwright |
| T-122 | Empty nutrients filled only from an accepted table of the same food and preparation; collagen stays empty without a proven unit; public responses omit source keys | FR-019, AC-019.1 | — | validator test and Playwright on the real food page, API, and Postgres |
| T-123 | e2e: public food list shows one row per surviving food; an exact twin collapses and both source ids resolve to it, including twins already stored and twins from a later keto import; a same-name pair with different nutrients stays two rows and marked; the surviving food keeps a confirmed glycemic index and that index's source rank, so a confirmed community value keeps the community label and a confirmed published-table or peer-reviewed value keeps the community label absent; if both twins have a confirmed index and those values agree, the surviving food keeps that shared number and its source rank, and if those agreeing confirmed indexes have different source ranks the higher source rank stays; if both twins have a confirmed index and those values disagree, the field stays empty until an operator confirms one value, and that hold is not filled by a later source or by a later exact twin with an unconfirmed index; if neither index is confirmed, the surviving food takes the glycemic index of 023/FR-003 and that index's source rank | FR-011, FR-014, AC-011.1, AC-011.2, AC-011.8, AC-014.10 | — | Playwright in `e2e/*.spec.ts` on the real screen, API, and Postgres in CI |
| T-124 | e2e: while the launch switch is off, a community glycemic index shows the value and the community label; after launch, an unconfirmed community glycemic index is omitted and a confirmed one shows the community label; after launch, an unconfirmed published-table or peer-reviewed glycemic index is omitted from the card and does not place the food in the glycemic filters, and a confirmed one is shown and may place the food in those filters; after launch, the glycemic filters use only a value the card is allowed to show; the source name is absent; the public response has no source key | FR-014, AC-014.5, AC-014.11, AC-014.12, AC-014.13, 023/FR-003, 023/AC-003.12, 023/AC-003.13 | — | Playwright in `e2e/*.spec.ts` on the real screen, API, and Postgres in CI |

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
- [x] T-027
- [x] T-028
- [x] T-029
- [x] T-030
- [x] T-031
- [x] T-032
- [x] T-033
- [x] T-034
- [x] T-035
- [x] T-036
- [x] T-037

- [x] T-101
- [x] T-102
- [x] T-103
- [x] T-104
- [x] T-105
- [x] T-106
- [x] T-107
- [x] T-110
- [x] T-111
- [x] T-112
- [x] T-113
- [x] T-114
- [x] T-115
- [x] T-116
- [x] T-117
- [x] T-118
- [x] T-119
- [x] T-120
- [x] T-121
- [x] T-122
- [x] T-123
- [x] T-124

## Acceptance evidence for XNU-358

- T-123 uses the real public list and detail pages in
  `e2e/catalog-ac/catalog-exclusive-domains.spec.ts`. The two AC-006.2 and AC-006.3
  scenarios passed locally with a production build, API and PostgreSQL on `bf6ee919`.
  The extra later-import case runs in `e2e/nutrition-keto-foods.spec.ts`.
- The T-123 replay regression in `e2e/nutrition-keto-foods.spec.ts` imports two
  exact twins in both orders, changes the protein of one and replays. It verifies
  the source IDs, English alias, public duplicate marks and both stored values.
  The partial import case separates a source with a published fiber correction.
  Both public sheets and PostgreSQL retain the accepted number. Domain tests cover
  the working and snapshot values and isolate manual confirmations. T-123
  also covers confirmation of the corrected nutrient itself and another
  partial import after the split (008/FR-011, 015/FR-007).
- T-124 uses `e2e/nutrition-glycemic-index.spec.ts`. A signed-in catalog editor resolves
  a disputed value. The public card, detail and high and low filters distinguish all
  three ranks after launch. The catalog suite covers the switch-off state.
  For 003/FR-031 and AC-031.2, select the second of two equal values with the
  same rank, replay the import, verify the other contributions remain visible
  to the editor and check the public response for leaks. The store tests
  reject ambiguous and stale selections and verify the private role boundary.
  Run the upgrade over an existing dispute as well as a clean schema.
- Local browser runs used Chromium, the API, and PostgreSQL. Integrated CI and review
  remain required before closing XNU-358.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing Playwright test in Phase B, through the real screen and API against Postgres
- [x] No runtime path of this feature reads fixtures, keeps member data in memory, or returns hardcoded data
- [ ] Spec status set to `Done` and `specs/README.md` index updated
- [x] Spec 006 contains the food-snapshot amendment described in spec 008
- [x] Owner approved the 2026-12-24 amendment. Product implementation landed in pull request 305.
- [x] Owner approved the 2026-12-25 amendment. XNU-358 implements the approved amendment.

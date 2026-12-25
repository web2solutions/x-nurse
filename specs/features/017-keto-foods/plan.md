# Plan 017: Ketogenic foods in the catalog

- **Spec:** [spec.md](spec.md) (Approved; the owner approved the amendment of 2026-12-25)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-25

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the amendment of 2026-12-25. Product implementation has not started. |
| II. Spec is source of truth | Pass | The gate and the source come from the spec. A nearest-row value is no longer the working value. |
| III. Testable requirements | Pass | AC-001.1 through AC-009.1 of the 2026-12-18 delivery have automated checks. The 2026-12-25 criteria, including AC-005.2, wait for T-006. |
| IV. Traceability | Pass | Tasks name FR and AC ids. |
| V. Explicit uncertainty | Pass | No open question remains. Coconut meat stays out, as section 8 says. |
| VI. Health data is sensitive | Pass | Reference composition only. No member record is added. |
| VII. Simplicity | Pass | Same import and the same published-nutrient table as 015. No new screen. |
| VIII. Decisions are recorded | Pass | Uses decision 0007 and 015. No new decision. |
| IX. Public artifacts stay neutral | Pass | No diet label in the product. Interface stays English. |
| XI. Object-oriented standard | Pass | No new domain type. The batch is data plus the existing importer. |
| XII. Real data store | Pass | The import test runs against the migrated database. |

## 2. Approach

The 233 foods stay in `tools/seed/data/foods.json`. The new foods are a sibling file, `tools/seed/data/keto-foods.json`, with the same row shape the importer already accepts. Provenance is `packages/adapters/data/keto-food-sources.json`, in the same shape as `food-corrections.json`, plus `kitchen` (`br` or `us`) so the batch can be counted. `kitchen` is not a column and not a label.

The 015 migration already ran on any database that has the catalog. Editing `food-corrections.json` would not run again there, and it would make the 015 test expect the new ids inside the original snapshot. A new migration inserts `published_nutrients` and `published_measures` for this batch only, with `ON CONFLICT DO NOTHING`, so a fresh database and an already-migrated one both end with the rows. The keto migration already ran on any database that has the batch. Editing `keto-food-sources.json` does not rerun that migration, and `ON CONFLICT DO NOTHING` leaves an already-stored nearest-row value in place. After owner approval, a later migration rewrites only already-stored nearest-row working values, including on the hosted catalog. A field that already holds the food's own-row value stays, including a value an operator confirmed from that own row. When another accepted published table has that food's own row, only the cleared field takes that own-row value. With no own row, that later migration leaves the field empty, and a stored batch food whose carbohydrate or fiber is empty leaves the batch. A stored batch food whose rewritten carbohydrate and fiber fail FR-003 also leaves the batch. If that stored food survived an exact-twin collapse of 008/FR-011, the batch source id leaves the batch. The surviving food stays only when it still holds another source id that itself remains. A source id that is itself leaving does not keep the surviving food. If every remaining source id is leaving, the surviving food leaves. A meal already saved from a removed food still opens. The seed reads the sibling file after `foods.json` only when it is seeding the committed catalog. A test that passes its own food file does not pick up the batch.

Numbers are copied from USDA FoodData Central, SR Legacy, April 2018, and only from the food's own row. When SR Legacy has no own row, or that own row does not publish carbohydrate or fiber, the catalog looks up that food's own row in another published table whose reuse the catalog may store. With no own row, the field stays empty. A nearest-row value is not written as the working value. A nutrient the row does not publish is JSON `null`. Collagen and citrulline are `null`. Zero is written only when the row publishes zero. The calorie figure is the published kilocalorie value. The importer's existing mismatch flag is left to do its job. The owner approved the 2026-12-25 amendment. Product implementation has not started.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `kitchen` on each provenance row | Count `br` and `us`, and reject a shared source id |
| FR-002 | Build compares names and USDA descriptions with the 233 | Test repeats that comparison |
| FR-003 | Build looks up the food's own row in another accepted published table when the first row does not publish carbohydrate or fiber, then drops a row over the gate and drops a candidate whose carbohydrate or fiber is still empty | Test recomputes net carbohydrate and the fat rule, uses an alternate own-row fiber when the first row omits it, and rejects an empty gate field |
| FR-004 | Candidate list excludes the banned classes | Test rejects sugar, grain, legume, starch, fruit, dish, garlic, onion, and tomato |
| FR-005 | Nutrient map from the row; null when absent | Test checks the allowlist, carbohydrate and fiber present on a batch food, null collagen, and that a null is not stored as zero in provenance |
| FR-006 | Own-row lookup in another published table when the first table has no row, or when the listed row does not publish carbohydrate or fiber; empty field when no own row exists | Test rejects a nearest-row working value and requires an empty field when no own row exists |
| FR-007 | Measures copied only for an own row, in grams | Test rejects nearest-row measures and ounce, pound, package, yield |
| FR-008 | `usda-sr-legacy-<fdc id>` and existing categories | Test checks the prefix, collisions, and that import flags a mismatch without changing the calorie |
| FR-009 | New migration plus the existing importer; a later migration rewrites only already-stored nearest-row values, keeps an own-row value, re-applies FR-003, then a stored batch food that is empty or fails the gate leaves the batch. After 008/FR-011, the surviving food stays only when another source id itself remains | Import, re-import, a confirmed own-row field, a cleared confirmed nearest-row copy, AC-005.2 on an upgraded database, and the member Playwright proof |

## 4. Data model

No new table. `published_nutrients` and `published_measures` gain rows keyed by `usda-sr-legacy-<fdc id>`.

`keto-foods.json` row: `sourceId`, `namePt`, `nameEn`, `category`, `servingUnit`, `servingSizeGrams`, `nutrients`.

`keto-food-sources.json` row: `sourceId`, `namePt`, `nameEn`, `kitchen`, `category`, `fdcId`, `description`, `closest`, `values`, `measures`. After the 2026-12-25 amendment, `closest` is not a working-value source. The values come from the food's own row. With no own row, the field stays empty.

## 5. Interfaces and contracts

The seed command, when given the committed food file, imports `keto-foods.json` next. The summary adds that file's upserts to the food counts. A missing sibling file fails the committed seed before it reports success.

The product still has no network call on import.

## 6. Security and privacy

Reference rows are readable by the same roles that already read `published_nutrients`. The migration grants nothing new.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A shipped 015 migration will not pick up a JSON edit | New migration inserts this batch into the same tables |
| A shipped keto migration will not pick up a JSON edit, and `ON CONFLICT DO NOTHING` keeps a stored nearest-row value | After owner approval, a later migration rewrites only already-stored nearest-row working values on an existing database, including the hosted catalog. An own-row value stays. A stored batch food whose carbohydrate or fiber is then empty, or whose rewritten values fail FR-003, leaves the batch. After 008/FR-011, the surviving food stays only when another source id itself remains |
| The historical 233-count test fails if the original file grows | The batch is a sibling file; that count stays 233 |
| Two foods share one USDA row | The build and the test reject a repeated fdc id |
| A nearest row's household measure is copied | Measures are empty when the food has no own row |
| A nearest-row nutrient stays as the working value | FR-006 looks up the food's own row in another published table, including when a listed row does not publish carbohydrate or fiber. With no own row, the field stays empty. A confirmed nearest-row copy is cleared. An own-row value stays. A stored batch food whose carbohydrate or fiber is then empty, or whose rewritten values fail FR-003, leaves the batch. After 008/FR-011, the surviving food stays only when another source id itself remains |
| An unpublished nutrient is stored as zero | Provenance omits nulls; the snapshot stores null; the test rejects a zero that the row did not publish |

## 8. Decisions

None new. Source rule of 015 and decision 0007.

## 9. Rollout

Migration `20261221120000-keto-foods.cjs` inserts the batch. Down deletes published nutrients and measures for those source ids only.

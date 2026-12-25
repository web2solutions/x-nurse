# Spec 017: Ketogenic foods in the catalog

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-18
- **Last updated:** 2026-12-25
- **Related:** 008 (nutrition catalog), 015 (published USDA values), 020 (diet recipes), XNU-207, XNU-219, XNU-348

> The catalog grows by foods that can sit in a ketogenic meal, taken from the same published table as 015. Accepting the plan on 2026-12-18 approved the gate in section 6. This file does not add a diet label on a food, a ketone tracker, or medical advice. Spec 020 may name a ketogenic pattern on a diet page and on a catalog recipe.
>
> Amendment 2026-12-25 (XNU-348). A nearest-row value is no longer the working value. The catalog looks up the food's own row in another published table. With no own row, the field stays empty. A value is not copied from another food. The owner approved this amendment on 2026-12-25. Implementation and acceptance are tracked under XNU-358.

## 1. Problem

A member building a low-carbohydrate day finds many everyday foods missing from the catalog of 233. The foods that are present already follow the published-nutrient rules of 008 and 015. New foods have to follow those same rules. A number that was never published must not appear as zero, and a food the table does not list must not be given a made-up row.

## 2. Goals

- Add at least 100 foods of Brazilian cuisine and 100 foods of American cuisine that are not already in the catalog.
- Every new food carries the same nutrient profile the catalog already stores, filled only from that food's own published row. When the first published table has no own row, or that own row does not publish carbohydrate or fiber, the catalog looks up that food's own row in another published table. With no own row that publishes the missing field, the field stays empty.
- A later import keeps a published value, including on these new foods (015/FR-007).

## 3. Non-goals

- A "ketogenic" label on a food. Spec 020 may label a catalog recipe and a diet page.
- Ketone measurement. Spec 025 may suggest a diet. The suggestion is not accepted until the member accepts, and the diary still accepts a food outside that diet.
- Ready-made dishes as food rows. Spec 020 adds catalog recipes built from foods.
- Replacing or re-checking the 233 foods already corrected under 015.
- TACO, whose reuse license is not stated. A later composition table may fill an empty nutrient only when the validator accepts that table and the record is the same food and the same preparation.
- Copying a nutrient from a different food, including a nearest published row.
- A published table whose reuse the catalog may not store.
- Translating the product interface. Food rows keep a Portuguese name and an English name because the catalog already has both. The interface stays English (decision 0027).

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | Records meals | Foods from both cuisines, with the nutrients the diary already reads |
| Operator | Confirms or corrects a food | A cited published value from the food's own row |

## 5. User scenarios

### Scenario 1: A food from the batch is recorded

1. The member searches for a food this batch added.
2. The diary shows the published nutrients for the stated state (raw or cooked), per the edible portion the catalog uses.
3. Carbohydrate and fiber come from the food's own row. When the first published table has no own row, or that row does not publish carbohydrate or fiber, the catalog looks up that food's own row in another published table. A food whose own row does not publish carbohydrate or fiber in any accepted published table is absent from the batch.

### Scenario 2: The table has no row for that food

1. The operator opens a food that the first published table does not name (for example a Brazilian cut).
2. The catalog looks up that food's own row in another published table.
3. If that own row exists, its published values are stored. If no published table has that food's own row, the fields stay empty. A nearest-row value is not copied. The household measure of another food is not copied.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The catalog gains at least 100 Brazilian-cuisine foods and 100 American-cuisine foods. The two lists do not share a food. A food that could sit in both cuisines is counted once, on the side whose name is the more specific one. | Must |
| FR-002 | A new food is not already in the catalog of 233. Sameness is the Portuguese name, the English name, or the published description. | Must |
| FR-003 | A new food enters only when, per 100 g of the edible portion in the state being stored, net carbohydrate is at most 10 g. Net carbohydrate is total carbohydrate minus fiber. A cooking oil or cooking fat enters when carbohydrate is at most 1 g per 100 g. Carbohydrate and fiber for that gate come from the food's own row. When the first published table has no own row, or that own row does not publish carbohydrate or fiber, the catalog looks up that food's own row in another accepted published table, matching 015/FR-004 for fiber. A food whose own row does not publish carbohydrate, or whose own row does not publish fiber, in any accepted published table does not enter the batch, because net carbohydrate cannot be computed. An empty field is not treated as zero for that gate. | Must |
| FR-004 | This batch does not include sugar, grains, legumes, starchy roots, sweetened products, or fruit, except avocado, olive, lemon, and lime. Garlic, onion, and tomato are out of this batch even as a condiment, because the catalog stores values per 100 g and those foods are above the gate at that amount. | Must |
| FR-005 | Each new food points at that food's own row of a published table named in section 8. Nutrients, including fiber and amino acids, are that row's published numbers. A value the row does not publish is empty, not zero. An empty nutrient may later take a value that an accepted composition table declares for the same food and the same preparation. Collagen is empty unless a source declares a proven unit. | Must |
| FR-006 | A food the first published table does not list is looked up in another published table for that food's own row. A listed food whose own row does not publish carbohydrate or fiber is looked up the same way for that missing field. With no own row, the field stays empty. A nearest-row value is not the working value. The household measure of another food is not copied. | Must |
| FR-007 | A household measure in grams is stored only when the row is the same food and the measure is not an ounce, a pound, a package, or a yield. | Must |
| FR-008 | The stable source id of a new food is new, prefixed with the published-table origin, and does not collide with the ids of the 233. The category is one of the categories the catalog already has. Calories that disagree with 4 kcal/g of protein, 4 kcal/g of carbohydrate, and 9 kcal/g of fat are flagged with the existing calorie mismatch. The number is not edited by hand. | Must |
| FR-009 | Import stays a file the product already reads. The running product does not fetch the table and does not call a model. Provenance is stored so the published-value rule of 015/FR-007 applies to these foods: a later import does not erase a published value, and a value an operator confirmed from the food's own row still wins. A nearest-row copy is cleared even when an operator confirmed it. A later migration rewrites only that copied field. After that rewrite, FR-003 is applied again. | Must |

### Acceptance criteria

- **AC-001.1** — Given the committed batch, when it is counted by cuisine, then each cuisine has at least 100 foods and no food is in both.
- **AC-002.1** — Given the catalog of 233 and the batch, when names and published descriptions are compared, then no batch food matches an existing food.
- **AC-003.1** — Given a batch food, when net carbohydrate is computed per 100 g, then it is at most 10 g, and a cooking fat has carbohydrate of at most 1 g. Given a candidate whose first published row does not publish carbohydrate or fiber, when another accepted published table has that food's own row with the missing field, then the gate uses that own-row value. Given a candidate whose own row does not publish carbohydrate or fiber in any accepted published table, when the batch is built, then that food is absent, and the empty field is not treated as zero.
- **AC-004.1** — Given the batch, when each food is classified, then none is sugar, a grain, a legume, a starchy root, a sweetened product, garlic, onion, tomato, or a fruit other than avocado, olive, lemon, or lime, and none is a ready-made dish.
- **AC-005.1** — Given a batch food, when its nutrients are read, then every key is one the catalog already allows, carbohydrate and fiber are present, collagen is empty, and a missing published value other than carbohydrate and fiber is empty rather than zero.
- **AC-005.2** — Given an upgraded database whose stored batch food has carbohydrate or fiber copied from a nearest row, when the later migration runs, then only that copied field is cleared. A field that already holds the food's own-row value stays, including a value an operator confirmed from that own row. Given another accepted published table with that food's own row, then only the cleared field takes that own-row value. Given no own row that publishes the cleared field, then that field stays empty and that food is absent from the batch. Given rewritten carbohydrate and fiber that are present but fail FR-003, then that food is absent from the batch. A remaining batch food still has carbohydrate and fiber present and still passes FR-003. Given that the stored food survived an exact-twin collapse of 008/FR-011, when the batch source id leaves, then that source id leaves the batch. The surviving food stays only when it still holds another source id that itself remains. A source id that is itself leaving does not keep the surviving food. Given two collapsed batch foods whose batch source ids are both leaving, then the surviving food leaves. A meal already saved from a removed food still opens.
- **AC-006.1** — Given a food with no own row in the first published table, when another published table has that food's own row, then the stored values are that own row. Given a listed food whose own row does not publish fiber, when another published table has that food's own fiber, then the stored fiber is that own row. Given no own row in any accepted published table, when the food is read, then the field stays empty and no nearest-row value is stored.
- **AC-007.1** — Given a food with no own row, when measures are read, then the list is empty. Given a measure on a food's own row, when it is stored, then it is in grams and is not an ounce, a pound, a package, or a yield.
- **AC-008.1** — Given the batch, when source ids are read, then each is prefixed with the published-table origin and none equals an id of the 233. A calorie mismatch is flagged and the calorie number is the published one.
- **AC-009.1** — Given a batch food whose published fiber (or other published value) was applied, when the snapshot is imported again, then that published value remains. A value an operator confirmed from the food's own row remains the confirmed value. A nearest-row copy that an operator confirmed is cleared.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The batch is reference data, reviewed as data, with no unpublished number filled in. | AC-005.1, AC-005.2, and AC-006.1 |
| NFR-002 | Adding the batch does not weaken the corrections of 015. | The 015 import proof still passes |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Net carbohydrate | Total carbohydrate minus fiber, per 100 g edible portion, in the state stored (raw or cooked). |
| Published table | USDA FoodData Central, SR Legacy, April 2018, public domain. The same table as 015. When that table has no own row, or that own row does not publish carbohydrate or fiber, another published composition table that declares the same food and the same preparation, and whose reuse the catalog may store. |
| Own row | The published row is the same food in the same state. |
| Nearest row | A row of a different food. It is no longer a working value. The catalog looks up the food's own row in another published table. With no own row, the field stays empty. |
| Cuisine | Brazilian or American, for this batch only. It is not a label in the product. |
| Cooking fat | An oil or solid fat used as fat. It uses the 1 g carbohydrate gate instead of the 10 g net gate. |

Coconut meat, coconut milk, and other sweet-fruit flesh stay out. The fruit exception is only avocado, olive, lemon, and lime. Oilseeds and nuts are not that exception; they enter only when they pass the net-carbohydrate gate and are not already in the catalog.

## 9. Health data and privacy

- **Data involved:** Reference food composition. No member measurement and no health record is added.
- **Who can see it:** The same roles that already read the food catalog.
- **Retention and deletion:** Same as the catalog. Removing a food from the batch file removes it on the next import that applies this file.

## 10. Edge cases and errors

- A published zero stays zero and keeps its source. An unpublished nutrient stays empty.
- A food whose own row does not publish carbohydrate or fiber does not enter the batch. When the first published table has no own row, or that row does not publish carbohydrate or fiber, the catalog looks up that food's own row in another published table before that gate.
- A nearest-row copy is cleared even when an operator confirmed it. A later migration rewrites only the already-stored nearest-row working values on an existing database. A field that already holds the food's own-row value stays, including a value an operator confirmed from that own row. After that rewrite, a stored batch food whose carbohydrate or fiber is empty leaves the batch. A stored batch food whose rewritten carbohydrate and fiber fail FR-003 also leaves the batch. If that stored food survived an exact-twin collapse of 008/FR-011, the batch source id leaves the batch. The surviving food stays only when it still holds another source id that itself remains. A source id that is itself leaving does not keep the surviving food. If every remaining source id is leaving, the surviving food leaves. A meal already saved from a removed food still opens.
- Two batch rows that share a published row are not both imported. One food, one row.
- A food that fails the gate is left out, not rounded into the gate.
- A category outside the existing list is not given a new category; the food is not imported under a new name for a category.
- Garlic, onion, and tomato are not reclassified as condiments to slip past the per-100 g gate.

## 11. Open questions

None. The gate and the source were approved when the plan was accepted on 2026-12-18. The 2026-12-25 amendment reverses the nearest-row rule: a nearest-row value is no longer the working value. With no own row, the field stays empty. The owner approved this amendment on 2026-12-25.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-18 | Created as Approved. The owner accepted the plan, which approves the gate, the USDA SR Legacy source, and the nearest-row rule. | Eduardo Almeida |
| 2026-12-18 | Implemented. The batch is 105 Brazilian foods and 113 American foods, each cited to SR Legacy. | Eduardo Almeida |
| 2026-12-18 | Renumbered from 016 to 017. Spec 016 is the personal trainer feature on pull request 234. | Eduardo Almeida |
| 2026-12-18 | Status returned to Implementing while the pull request is open. The member Playwright proof of scenario 1 is in `e2e/nutrition-keto-foods.spec.ts`. | Eduardo Almeida |
| 2026-12-18 | Done. Pull request 235 merged to `dev` after the Playwright proof, green CI, and a re-review with no open must-fix finding. | Eduardo Almeida |
| 2026-12-19 | Amendment In Review with spec 020: a diet page and catalog recipes may name a ketogenic pattern. Food rows still carry no diet label. | Grok Build for Eduardo Almeida |
| 2026-12-22 | Spec 025: a diet suggestion is not accepted until the member accepts, and the diary still accepts any food. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Spec 020 is Done. The ketogenic diet-page amendment stays in force. | Grok Build for Eduardo Almeida |
| 2026-12-24 | The owner required empty nutrients to be filled when an accepted table declares the same food and the same preparation. FR-005. Collagen stays empty without a proven unit. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Owner answer in the 2026-12-24 session: spec 020 is Done. The ketogenic diet-page amendment stays in force. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-348): a nearest-row value is no longer the working value. Look up the food's own row in another published table. With no own row, the field stays empty. Status In Review until the owner approves. Product implementation has not started. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Review of pull request 315: fiber is present only when the food's own row publishes it. A food whose carbohydrate or fiber is empty does not enter the batch. A confirmed nearest-row copy is cleared. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Re-review of pull request 315: scenario 1 and AC-005.1 no longer describe a batch food with empty fiber. A food whose carbohydrate or fiber is empty stays out of the batch. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | The owner approved the 2026-12-25 amendment. Status stays Done. Amendment Approved. Product implementation has not started. | Cursor for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: the keto gate looks up the food's own row in another accepted published table when the first row does not publish carbohydrate or fiber. After the later migration clears a nearest-row copy, a stored batch food whose carbohydrate or fiber is empty leaves the batch. AC-005.1 still requires carbohydrate and fiber present. Status stays Done. Amendment stays Approved. | Cursor for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: the later migration rewrites only a nearest-row copy, keeps an own-row value including an operator-confirmed own-row value, re-applies FR-003 after the rewrite, and keeps a surviving food that still holds another source id after 008/FR-011. Status stays Done. Amendment stays Approved. | Cursor for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: a leaving batch source id leaves the batch. The surviving food stays only when another source id itself remains. A source id that is itself leaving does not keep the food. Status stays Done. Amendment stays Approved. | Cursor for Eduardo Almeida |
| 2026-12-25 | Independent review of pull request 315: the landed Done delivery stays. The 2026-12-25 amendment stays Approved. | Cursor for Eduardo Almeida |
| 2026-12-25 | XNU-358 implements the approved amendment. Preserve earlier deliveries and require new acceptance evidence before closure. | Codex |

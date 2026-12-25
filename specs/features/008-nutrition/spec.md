# Spec 008: Nutrition

- **Status:** In Review
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-06
- **Last updated:** 2026-12-25
- **Related:** decision 0007, 001-mvp-domain, 002-platform-backend, 003-backoffice, 006-seed-and-catalog-import, 007-weight-training, 015-food-catalog-corrections, 017-keto-foods, 019-hosted-catalog-seed, 023-controle-de-danos, Linear XNU-312, Linear XNU-348

Nutrition for x-coach: a shared food catalog, a computed daily target, a diary, and body measurements. Decision 0007 is accepted. The owner approved this spec on 2026-12-06. Linear tracks the work (label "008 Nutrition"). Implementation follows the prerequisites in plan §10.

Approving this spec adds the food-snapshot import to spec 006. Until that approval, spec 006 does not read the food table and the running product does not connect to x-synth.

Amendment 2026-12-08, decision 0014. Logging a Suplementos food creates a catalog link only when that food row already carries a product id. A row that does not name a product still creates no link. The import still does not invent a calorie correction; the operator records the number they accept, and the snapshot stays.

Amendment 2026-12-24, spec 023 exclusive lists (XNU-312). The public food list shows shared foods. A pharmacopoeia item published as a supplement is not a food of this catalog and is absent from that list, from rankings, from search, from the title count, from the home food count, from the public food page, and from the nutrition sitemap, by the leftover food row's stored `sourceId` in `food_source_ids.source_id`. That key is not the supplement pharmacopoeia `identifier`. A database that already holds the earlier dual import follows the same exclusion. The diary and the Suplementos category of FR-010 stay for ordinary nutrient rows. Those rows are not supplement catalog cards. Logging keeps decision 0014: a catalog link is created only when the food row already carries a product id. The diary does not link that row to a compound. A public food page does not link that row to a catalog product. The owner approved this amendment on 2026-12-24. Product implementation is on the pull request to `dev`.

Amendment 2026-12-24, sourced nutrient fill. An empty nutrient on a common food is filled only when an accepted composition table declares that value for the same food and the same preparation. USDA FoodData Central remains accepted. A later composition table is accepted only when its validator accepts the stored source and the record is the same food and the same preparation. The later tables the validator accepts are USDA Foundation October 2026, Canadian Nutrient File 2026, CIQUAL 2020, Frida 6.1, BLS 4.0, and the Standard Tables of Food Composition in Japan, 2023. A nearest row is not that record. Collagen stays empty unless a source declares a proven unit. A glycemic index still needs the same preparation. A field that no accepted source declares stays empty. The public response still omits source keys. The owner required this fill on 2026-12-24.

Amendment 2026-12-25 (XNU-348). The public food list shows one row per food. An exact twin collapses: two rows with the same normalized Portuguese name and the same nutrient numbers, null equal to null, become one food, and the surviving food keeps every source id. Glycemic index is not one of the nutrient numbers used to decide an exact twin. The surviving food keeps a confirmed glycemic index and that index's source rank. If both twins have a confirmed glycemic index and those values disagree, the field stays empty until an operator confirms one value, and that hold is not filled by a later source or by a later exact twin with an unconfirmed index. If neither is confirmed, the surviving food takes the glycemic index of 023/FR-003 and that index's source rank. A pair with the same name and different nutrients stays separate and marked. A closest-row nutrient copied from another food is no longer a working value; specs 015 and 017 state that rule. The public food stores a glycemic index only under 023/FR-003: a published table, a peer-reviewed study, or a community source, always for the same food and the same preparation. While the launch switch is off, a published-table, peer-reviewed, or community glycemic index is shown, and a community value is shown with the community label. When the launch switch is on, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted. A confirmed published-table or peer-reviewed value is shown without a community label. A confirmed community value is shown with the community label. A glycemic index an operator has confirmed stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. This amendment is In Review until the owner approves it. Product implementation has not started.

## 1. Problem

A member needs a food diary and a daily target computed from their own measurements. The food table already exists in another app by the same authors. The owner required that table to be imported and improved, not copied and left as it is. Checked on 2026-12-06 it had 233 foods: 229 had no serving, three Portuguese names were duplicated, and one row failed the calorie check.

## 2. Goals

- The diary stores grams and a snapshot of nutrients, so a later catalog edit does not rewrite a meal.
- The daily target uses Mifflin-St Jeor and the goal the member can edit. Missing inputs produce no invented number.
- Body fat shows every formula whose inputs exist, each labeled, and none replaces the others.
- The food import keeps the original snapshot, flags problems, and does not call a model.
- The public food list shows one row per food. An exact twin collapses. A pair with the same name and different nutrients stays separate and marked.
- A public food page follows the launch switch of spec 007.

## 3. Non-goals

- A public food page linking a food, including one in Suplementos, to the supplement or peptide catalog. Logging keeps the product-id rule of decision 0014: a catalog link is created only when that food row already carries a product id.
- A customer adding a shared food.
- Inventing a zero micronutrient, or a model writing a nutrient during import. A published zero from an accepted table may fill an empty field.
- Copying a nutrient from a different food, including a closest published row. Specs 015 and 017 no longer treat that copy as the working value.
- Treating a body-fat result as a diagnosis. Spec 025 may include the daily target in a prescription suggestion that the member has not accepted.
- Training sessions, which are spec 007. The share flag defined there does not include measurements.
- The development-time pipeline. The product applies a snapshot file. It does not call x-synth.
- Renaming the repository, the packages, or the Linear key.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member with an account | Signed-in person | Diary, target, measurements |
| Group owner | Account owner | That member's diary only while sharing is on |
| Member without an account | Dependent recorded for doses | No diary and no measurements, and nobody creates them |
| Catalog editor | Operator | Create, edit, and retire foods; confirm values; see provenance |
| Visitor | No session | The public food page, under the launch rules |

## 5. User scenarios

### Scenario 1: Log a meal

1. The member picks a food and enters a mass.
2. The diary stores the grams and the nutrients scaled at that moment.
3. An operator later corrects the catalog. The meal already logged does not change.

### Scenario 2: See the target

1. The member has sex, age, height, and weight.
2. The screen shows the basal rate, the day calories, and the three macros for the selected goal.
3. If sex is `other`, or any of those inputs is missing, the target is absent and the screen names the missing input.

### Scenario 3: Body fat

1. The member enters the measurements they have.
2. Each formula that has its inputs shows a result and a lean mass.
3. A formula with a missing input is absent. No formula fills the gap of another.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The shared food catalog has a Portuguese name and an English name, either of which may be absent and is then a gap rather than a translation. Per 100 g it stores calories, protein, carbohydrate, fat, collagen, vitamins A, C, E, K, D, B1, B2, B3, B5, B6, B9, and B12, and the minerals iron, zinc, manganese, magnesium, calcium, phosphorus, potassium, sodium, selenium, and copper. Per 100 g it stores the amino acids leucine, isoleucine, valine, threonine, lysine, methionine, phenylalanine, tryptophan, histidine, tyrosine, glycine, arginine, and citrulline. The category is one of Carnes, Laticínios, Grãos, Frutas, Vegetais, Leguminosas, Oleaginosas, Óleos e Gorduras, Bebidas, Doces, Frutos do Mar, Outros, or Suplementos. The serving unit is `g`, `scoop`, or `unit`, plus the serving size in grams. A null nutrient stays null. A zero stays zero. | Must |
| FR-002 | The eaten quantity is stored in grams, at most three decimal places. Display units are g, oz, lb, scoop, and unit. One ounce is 28.349523125 g. One pound is 453.59237 g. A scoop or unit entry is refused while the serving size is missing or still the marked default. A mass entry is allowed. Grams are what the diary stores. | Must |
| FR-003 | A diary entry belongs to one member and one local day. It stores the food, the grams, and the nutrients scaled from the working per-100 g values at save time. A later catalog edit does not change that entry. The member edits or deletes their own entry. The entry may name a meal, a time, and an own food, and it can be written for a past day (014/FR-001 to FR-004, FR-012). | Must |
| FR-004 | Amino acids and collagen are stored and shown as detail. They are not added to protein. | Must |
| FR-005 | The basal metabolic rate uses Mifflin-St Jeor and only when `biologicalSex` is `male` or `female` and age, height, and weight are all present. Male: `10×kg + 6.25×cm − 5×years + 5`. Female: `10×kg + 6.25×cm − 5×years − 161`. The rate is rounded to one decimal place, halves away from zero. Age is the completed years on the local day. Weight is the latest weight record up to that local day, from training or from progress (014/FR-007). The profile weight is not a source. When a weight record is used, the target names that record's local day, its kilograms, and whether it was recorded in training or in progress. For `other`, or when any input is missing, the target is absent and the screen names each missing input. When the missing input is the weight, the screen also points to the training adjustments entry where the day's weight is recorded, so the member knows where to complete it. `other` is not mapped to `male`. No number is invented. The profile enum is not changed. | Must |
| FR-006 | The activity factor is a nutrition setting. Until the member edits it, it follows the profile: sedentary 1.2, moderate 1.55, active 1.725, athlete 1.9. A later profile change updates the factor only when the member has not edited it. An edited factor is kept. The saved factor must be greater than 0 and at most 2.5. The profile enum is not rewritten and no fifth level is added. | Must |
| FR-007 | The goal is a nutrition setting, separate from the free-text profile goals. Choosing a goal sets its defaults. Lose fat: −500 kcal, 2.2 g protein per kg, 25% fat. Maintain: 0 kcal, 1.8 g per kg, 30% fat. Gain muscle: +300 kcal, 2.0 g per kg, 25% fat. The member can then edit the adjustment, the protein rate, and the fat share. Day calories are the basal rate times the activity factor, plus the adjustment, rounded to the nearest integer, halves away from zero. Protein grams are the rate times body weight. Fat grams are the fat share of day calories, divided by 9. Each of those gram values is rounded to one decimal place, halves away from zero, and that rounding is not fed back into the next line. Carbohydrate energy is the day calories minus the unrounded protein energy minus the unrounded fat energy. Carbohydrate grams are that energy divided by 4, then rounded to one decimal place, halves away from zero. If the carbohydrate energy is negative, stored carbohydrate is 0 and the target is marked inconsistent. The target is derived. The value that applies from a day on is recorded under 014/FR-006, and a past one is never recomputed. | Must |
| FR-008 | Body fat shows every formula in §8 whose inputs exist. None replaces another and none invents a number. The formulas are a manual value from 0 to 100 inclusive; U.S. Navy; Deurenberg; Jackson-Pollock 3-site; and Jackson-Pollock 7-site. For `other`, Navy, Deurenberg, and both Jackson-Pollock formulas are absent. Manual remains available. A result below 0 or above 100 is absent, not clamped. Each shown result is labeled with its formula. Lean mass is weight × (1 − percent / 100), one decimal place, and only for a shown result when weight exists. It is labeled with the same formula. | Must |
| FR-009 | Weight, height, sex, and date of birth stay on the profile and the weight record. Waist, neck, hip, and the skinfold sites in §8 are one measurement record per member per local day. Circumferences are centimeters, greater than 0 and at most 300. Skinfolds are millimeters, greater than 0 and at most 100. An out-of-range value is refused. Empty fields stay empty. | Must |
| FR-010 | A food in Suplementos is a nutrient row for the diary. It is not a product in the supplement catalog, and logging it does not create stock or a dose. The diary does not link that row to a compound. Logging creates a catalog link only when that food row already carries a product id (decision 0014). A row that does not name a product creates no link. No product is guessed. The public food page does not link that nutrient row to a catalog product. A pharmacopoeia item published as a supplement is not a food of this catalog. Diary search `/v1/app/nutrition/foods` omits that leftover food row. The leftover row stays only so a meal already saved from it still opens. A new log of that leftover row is refused. A copy of a saved leftover meal skips that leftover row and names it (014/FR-009). An ordinary nutrient row in Suplementos stays. | Must |
| FR-011 | The food import reads a snapshot file of every food row and upserts by that row's stable id, not by name. It does not open a connection to x-synth. Each food keeps the imported numbers as an original snapshot. Working values start equal to that snapshot and then receive only the improvements in this requirement. A later import refreshes the snapshot and does not replace a value an operator has confirmed. A confirmed glycemic index is such a value: a later source does not replace it, does not leave that confirmation on a number the operator never accepted, and does not change that index's source rank. The import does not call a model. Two rows with the same normalized Portuguese name (case, whitespace, and hyphens) and the same nutrient numbers, null equal to null, collapse into one food. The surviving food keeps every source id, and a second English name is kept as an alias. The collapse also runs on foods already stored as separate rows, and on a later keto import. An upgraded or hosted catalog does not keep two exact twins as two public foods. Glycemic index is not one of the nutrient numbers used to decide an exact twin. When exact twins collapse, the surviving food keeps a glycemic index an operator confirmed, and it keeps that index's source rank, so a confirmed community value keeps the community label and a confirmed published-table or peer-reviewed value keeps the community label absent. The other twin's source rank is not attached to that number. When both twins have a confirmed glycemic index and those values disagree, the field stays empty until an operator confirms one value. That empty field is a hold: the surviving food records the hold, a later source does not fill it, and a later exact twin with an unconfirmed glycemic index does not fill it. The field stays empty until an operator confirms one value. When neither twin has a confirmed glycemic index, the surviving food takes the glycemic index of 023/FR-003 and that index's source rank. Rows that share a name and differ in any nutrient stay separate and are flagged. When serving unit and serving size are both empty, the working values become unit `g` and 100 g, marked as a default. The snapshot stays empty. The default is not a measured portion and it is not a scoop. A negative nutrient is cleared on the working value, marked as a gap, and reported. The snapshot keeps the negative number. When calories differ from `4×protein + 4×carbohydrate + 9×fat` by more than 20% and by more than 30 kcal, the food is imported, flagged, and left on the original numbers. It is not dropped. If calories are 0, the check is a mismatch when that macro energy is more than 30 kcal. An operator accepts a correction. The import does not invent one. An unknown category is stored as Outros and flagged. Suplementos is a legal category. | Must |
| FR-012 | A null nutrient stays null until an operator types a number or accepts an estimate. On the estimate path, a zero is never filled. A published zero from FR-019 stays zero. An estimate is stored apart from the snapshot and apart from the working value, and it is labeled estimate. The operator sends the number and the inclusive minimum and maximum they accept. The number must lie inside that range, must not be negative, and must leave the food passing the calorie check of FR-011. There is no hidden system range. Accepting copies it to the working value. Until the operator accepts, the working value is unchanged. The diary copies working nutrients, so an unaccepted estimate does not enter a meal. | Must |
| FR-013 | A customer does not add a shared food. They log foods the catalog already has and their own private foods (014/FR-012). An operator creates, edits, and retires shared foods. | Must |
| FR-014 | The public site has a page for a shared food. It uses the launch switch of 007/FR-009. While the switch is off, the page sends `noindex`, is absent from the sitemap, and shows every kind of value, each labeled: working, snapshot, default, estimate, conflict, and gap. A visitor without an account can open it, matching 007/FR-009 and the owner reversal of a login gate. The mitigation that remains is `noindex`, exclusion from the sitemap, labeled values, and the absence of source keys, hosts, and raw pages. A zero is shown as zero. A null is shown as absent. When the switch is on, only operator-confirmed fields are shown. An unconfirmed field is omitted. A food with no confirmed field still opens, shows no invented nutrient, and is not listed. The public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap show shared foods. They do not list a pharmacopoeia item that spec 023 publishes only as a supplement. The exclusion uses the leftover food row's stored `sourceId` from the earlier food import, kept in `food_source_ids.source_id`. It does not use the pharmacopoeia `identifier` stored on the supplement. It does not drop the whole Suplementos category and does not match by name. A database that already holds the earlier dual import follows the same exclusion. A visitor who opens that leftover food address does not receive a public food page. The sitemap omits it. A meal already saved from that row still opens in the diary. The page does not link a Suplementos food to a catalog product. The public food list shows one row per food. An exact twin collapses under FR-011, including twins already stored as separate foods and twins from a later keto import. A pair with the same name and different nutrients stays separate and marked. The public food stores a scientific name when a source states one, a glycemic index only under 023/FR-003, and the illustrated marks of diets whose published recipes include the food. Spec 023 states those three facts. While the launch switch is off, a published-table, peer-reviewed, or community glycemic index is shown, and a community value is shown with the community label. When the launch switch is on, a glycemic index is shown only after an operator confirms it. A confirmed published-table or peer-reviewed value is shown without a community label. A confirmed community value is shown with the community label. An unconfirmed published-table, peer-reviewed, or community glycemic index is omitted after launch, as any unconfirmed field is, and does not place the food in the glycemic filters of 023/FR-003. After launch, those filters use only a glycemic index the card is allowed to show. A missing fact is omitted and is not invented. A working nutrient is not a value copied from another food. The customer app does not show the backoffice consistency analysis. The page also reads 100 g against the adult 19-to-30 Dietary Reference Intakes already published for 014/FR-024: a strip of the nutrients 100 g covers most, one track per referenced vitamin, mineral, and fiber, both labeled values and no bar when a nutrient is in conflict, a kept zero, and collagen only in the labeled list because that table publishes no collagen reference. The comparison is not a prescription. | Must |
| FR-015 | Diary entries, nutrition settings, and measurements are server records. Nothing from them is written to browser storage or the service-worker cache. A member reads and writes only their own records. The share flag is the one in 007/FR-011, default off. While it is on, the group owner can read that member's diary and cannot read measurements or nutrition settings. While it is off, the owner is denied and the response has no meal and no count. A member without an account has no diary and no measurements. Nobody creates them, including the group owner. The diary day is the group's time zone. Application logs do not contain meal names, nutrients, or measurements. Account deletion and the export of 001/FR-049 and 002/FR-031 include these records. | Must |
| FR-016 | A catalog editor creates, edits, and retires shared foods. Provenance, conflicts, gaps, and confirmation are 003/FR-031. Confirming a value sets the working value. A later import does not replace it. A confirmed glycemic index is such a value: a later source does not replace it, does not leave that confirmation on a number the operator never accepted, and does not change that index's source rank. An operator cannot open a member's diary, settings, or measurements. | Must |
| FR-017 | The daily target and each body-fat result are labeled as calculations from the member's inputs. The target may appear in the prescription suggestion of spec 025, marked as not accepted until the member accepts. A body-fat result is not a diagnosis. | Must |
| FR-018 | The running product never calls x-synth and never calls a model to fill a food. A model may name the foods of a photo the member sent and suggest their grams; the member reviews them before anything is saved, and the nutrients come from the food record (021/FR-010 to FR-012). The snapshot file is produced outside the product. A missing file fails the import before any write. | Must |
| FR-019 | An empty nutrient on a common food is filled only when an accepted composition table declares the value for the same food and the same preparation. A later table is used only when the validator accepts its source and the record matches. A nearest row is not used. Collagen stays empty unless a source declares a proven unit. A published zero stays zero. A field that no accepted source declares stays empty. The public food page and the public food response omit source keys. | Must |

### Acceptance criteria

- **AC-001.1** — Given a snapshot row with the nutrient columns of FR-001, when it is imported, then the food stores each named nutrient and no extra invented vitamin.
- **AC-001.2** — Given vitamin C of 0, when the import and a later estimate run, then the stored vitamin C is still 0.
- **AC-001.3** — Given a null mineral, when the import runs, then the working value stays null.
- **AC-002.1** — Given 2 oz, when the member saves, then the stored grams are 56.699.
- **AC-002.2** — Given a serving still marked default, when the member enters 1 scoop, then the entry is refused. Given 50 g, when they save, then the entry is stored.
- **AC-003.1** — Given a meal saved from a food of 100 kcal per 100 g, when an operator changes that food to 400 kcal, then the saved meal still shows the nutrients it stored.
- **AC-004.1** — Given protein 20 g and leucine 2 g per 100 g, when the member logs 100 g, then protein is 20 g and leucine is shown as detail and is not inside the protein total.
- **AC-005.1** — Given a male, 30 years, 180 cm, and 80 kg, when the target is read, then the basal rate is 1780.0.
- **AC-005.2** — Given sex `other`, or a missing weight, when the target is read, then no calorie number is shown and the screen names the missing input.
- **AC-005.3** — Given the target is absent because the weight is missing, when the screen is read, then it names the weight and asks for it on the same screen, which records the day's weight (amended 2026-12-17 by 014/AC-040.3).
- **AC-005.4** — Given a training weight of 80 kg on a local day and a profile weight of 99 kg, when the target is read, then the screen shows 80 kg and that local day, and it does not show 99 kg as the weight used.
- **AC-006.1** — Given a profile activity of athlete and no edited factor, when nutrition settings are read, then the factor is 1.9.
- **AC-006.2** — Given the member set the factor to 1.6, when the profile activity later changes, then the factor stays 1.6.
- **AC-006.3** — Given a factor of 0 or 3, when the member saves, then it is refused. The profile enum still has exactly sedentary, moderate, active, and athlete.
- **AC-007.1** — Given the male of AC-005.1, factor 1.2, and the lose-fat goal with no further edits, when the target is read, then day calories are 1636, protein is 176.0 g, fat is 45.4 g, carbohydrate is 130.8 g, and the target is not inconsistent.
- **AC-007.2** — Given an edited fat share that makes carbohydrate energy negative, when the target is read, then carbohydrate is 0 and the target is marked inconsistent.
- **AC-007.3** — Given the member edits the adjustment, when they have not chosen a different goal, then the edited adjustment remains.
- **AC-008.1** — Given BMI inputs for a male of BMI 25 and age 30, and no skinfolds, when body fat is read, then Deurenberg is 20.7 and both Jackson-Pollock formulas are absent.
- **AC-008.2** — Given a female Navy measurement with no hip, when body fat is read, then Navy is absent and a present manual value is still shown.
- **AC-008.3** — Given sex `other` and a manual value of 18, when body fat is read, then only the manual result is shown.
- **AC-008.4** — Given two formulas with results and a weight, when the screen is read, then each result and each lean mass is labeled with its formula and neither is marked as the true one.
- **AC-009.1** — Given waist and chest on a local day, when the member saves thigh the same day, then one measurement row holds all three.
- **AC-009.2** — Given a skinfold of 0 or 101 mm, when the member saves, then it is refused.
- **AC-010.1** — Given a food in Suplementos with no product id, when the member logs it, then the diary has the nutrients, no catalog link is created, the diary does not link the row to a compound, and no stock movement or dose is created. Given a food in Suplementos that already names a product, when the member logs it, then the diary has the nutrients, the catalog link uses that product id, the diary still does not link the row to a compound, and no stock movement or dose is created. No product is guessed. The public food page does not show that row as a supplement catalog card.
- **AC-011.1** — Given two source ids with the same Portuguese name and the same numbers and two English names, when the import runs, then one food remains, both ids resolve to it, and both English names are kept.
- **AC-011.2** — Given the same Portuguese name and different protein, when the import runs, then two foods remain and the pair is flagged.
- **AC-011.3** — Given an empty serving, when the import runs, then the working unit is `g` and the working size is 100, marked default, and the snapshot serving stays empty.
- **AC-011.4** — Given calories that miss `4P+4C+9F` by more than 20% and more than 30 kcal, when the import runs, then the food is stored on the original numbers and flagged, not dropped.
- **AC-011.5** — Given a negative iron, when the import runs, then the working iron is empty and marked as a gap, and the snapshot still holds the negative number.
- **AC-011.6** — Given an operator-confirmed protein, when a later snapshot has a different protein, then the working protein stays the confirmed value and the snapshot shows the new number.
- **AC-011.7** — Given a category the list does not name, when the import runs, then the category is Outros and the food is flagged.
- **AC-011.8** — Given two exact twins under FR-011 and one twin with an operator-confirmed glycemic index, when they collapse, then the surviving food keeps that confirmed index and that index's source rank. A confirmed community value keeps the community label. A confirmed published-table or peer-reviewed value keeps the community label absent. The other twin's source rank is not attached to that number. Given two exact twins whose confirmed glycemic indexes disagree, when they collapse, then the field stays empty until an operator confirms one value. Given that hold, when a later source declares a glycemic index, or a later exact twin with an unconfirmed glycemic index collapses into that food, then the field stays empty. Given two exact twins and neither glycemic index confirmed, when they collapse, then the surviving food takes the glycemic index of 023/FR-003 and that index's source rank.
- **AC-012.1** — Given a null folate, when an operator submits an estimate inside the bounds they sent and the calorie check passes, then the estimate is stored apart and the working value is still null until they accept it.
- **AC-012.2** — Given an estimate outside the operator's bounds, or one that fails the calorie check, when they submit it, then it is refused.
- **AC-013.1** — Given a signed-in member, when they try to create a shared food, then the action is refused.
- **AC-014.1** — Given the launch switch off and a default portion, when a visitor opens the food page, then the response is `noindex`, the sitemap omits it, and the portion is labeled default.
- **AC-014.2** — Given the launch switch on and an unconfirmed calorie, when a visitor opens the page, then the calorie is absent.
- **AC-014.3** — Given a Suplementos food page, when its links are read, then none points at a catalog product or a compound. Diary logging of that row is AC-010.1: the diary does not link the row to a compound.
- **AC-014.4** — Given the launch switch off, when a visitor without an account opens a food page that has a conflict, then the page is shown, both values are labeled, and the response is `noindex`.
- **AC-014.5** — Given any food page, when its HTML and response headers are read, then they contain no source key, no source host, and no raw source page.
- **AC-014.6** — Given a food in the public list with energy, protein, carbohydrate, and fat for 100 g, when the list is read, then it returns the four values, as the plate of 005/FR-028 needs; given one of them missing or with two published versions, or the launch switch on and one of them unconfirmed, then it returns none of the four.
- **AC-014.7** — Given the launch switch off and a food with referenced nutrients, when a visitor opens the food page, then the reading strip and the daily-reference charts are shown, a zero stays zero, a conflict keeps both labeled values and draws no bar, and collagen stays in the labeled list and off the charts.
- **AC-014.8** — Given the copied 19-to-30 table on the public page, when it is compared with `NutrientReference` for ages 19 to 30, then every referenced nutrient has the same male amount, female amount, and allowance kind.
- **AC-014.9** — Given a pharmacopoeia item published as a supplement, when the public food list, a ranking, the search, the title count, the home food count, the public food page, and the nutrition sitemap are read, then that item is absent from each. The exclusion uses the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not the pharmacopoeia `identifier` stored on the supplement. Given a database that already holds the earlier dual import, when those surfaces are read after the amended seed, then the same item stays absent, a visitor who opens the leftover food address does not receive a public food page, a meal already saved from the earlier food row still opens, and an ordinary Suplementos nutrient row remains. Given that leftover food row, when the member searches `/v1/app/nutrition/foods`, then that row is absent, and when the member logs it, then the new log is refused. Given a meal already saved from that leftover row, when the member copies that meal, then the leftover row is skipped and named, and a food the member can still log is copied. Given a shared food the member can log, including an ordinary Suplementos nutrient row, when the diary opens, then that food can still be logged.
- **AC-014.10** — Given two source rows that are exact twins under FR-011, when the public food list is read, then one row is shown, and both source ids resolve to that food. Given two exact twins already stored as separate foods, when the public food list is read, then one row is shown, and both source ids resolve to that food. Given two exact twins from a later keto import, when the public food list is read, then one row is shown, and both source ids resolve to that food. Given two foods with the same Portuguese name and different nutrients, when the public food list is read, then both rows remain and the pair is marked.
- **AC-014.11** — Given the launch switch off and a food whose accepted glycemic index is a community value under 023/FR-003, when the public food card or page is shown, then the value and the community label are shown, the source name is absent, and the public response has no source key.
- **AC-014.12** — Given the launch switch on and a community glycemic index that an operator has not confirmed, when the public food card or page is shown, then that glycemic index is omitted. Given the launch switch on and a community glycemic index that an operator confirmed, when the public food card or page is shown, then the confirmed value and the community label are shown, and the source name is absent. Given the launch switch on and a food whose only glycemic index is an unconfirmed community value, when the glycemic filters of 023/FR-003 are applied, then that food is absent from the result.
- **AC-014.13** — Given the launch switch on and a published-table or peer-reviewed glycemic index that an operator has not confirmed, when the public food card or page is shown, then that glycemic index is omitted. Given the launch switch on and a published-table or peer-reviewed glycemic index that an operator confirmed, when the public food card or page is shown, then the confirmed value is shown and the community label is absent. Given the launch switch on and a food whose only glycemic index is an unconfirmed published-table or peer-reviewed value, when the glycemic filters of 023/FR-003 are applied, then that food is absent from the result. Given the launch switch on and a food whose published-table or peer-reviewed glycemic index an operator confirmed, when the matching glycemic filter is applied, then that food may appear, and the card shows the confirmed value.
- **AC-019.1** — Given an empty nutrient that an accepted table declares for the same food and the same preparation, when the catalog is read, then that nutrient holds the declared value. Given collagen with no proven unit, or a field that no accepted source declares, when the catalog is read, then the field stays empty. Given the public food page and the public food response, when they are read, then they contain no source key.
- **AC-015.1** — Given sharing off, when the group owner requests the diary, then access is denied and the response has no meal.
- **AC-015.2** — Given sharing on, when the owner reads the diary, then the meals are visible and the measurements are still denied.
- **AC-015.3** — Given a member without an account, when the owner tries to log a meal for them, then the action is refused.
- **AC-015.4** — Given a group time zone where local midnight is 03:00 UTC, when the member logs a meal at 02:30 UTC, then the diary day is the local day that is ending.
- **AC-015.5** — Given a saved meal, when the application log of that request is read, then it contains neither the food name nor a nutrient amount.
- **AC-015.6** — Given diary rows, when the account is exported, then they are in the file. When the account is deleted and no other member has an account, then those rows are gone.
- **AC-015.7** — Given member A and member B in the same group, when A's account is deleted and B's account remains, then A's diary, nutrition settings, and measurements are gone, and B's diary and the group remain.
- **AC-016.1** — Given an imported food with two calorie values, when the editor opens it, then both values are visible as 003/FR-031 requires. When they confirm one, then a later import keeps that working value. Given an operator-confirmed glycemic index, when a later source declares a different glycemic value, then the working value stays the confirmed number, the confirmation stays on that number, and the source rank of that confirmed index stays.
- **AC-016.2** — Given a member diary, when a catalog editor requests it, then access is denied.
- **AC-017.1** — Given a target and a body-fat result, when the text is read, then each is labeled as a calculation. A target shown as a prescription suggestion says it has not been accepted. The body-fat result is not labeled as a diagnosis.
- **AC-018.1** — Given a food import, when the network log of the run is read, then it contains no call to x-synth and no model call. Given a missing snapshot file, when the import starts, then nothing is written.

### Amendment to spec 006

Applied on approval (2026-12-06) as 006/FR-021: spec 006 gains the food snapshot of FR-011 and FR-018. The seed reads that file after the catalog import, upserts by the food row id, and still does not connect the running product to x-synth.

Day calories for AC-007.1 are checked as follows. Basal 1780.0 × 1.2 = 2136, minus 500 = 1636. Protein 2.2 × 80 = 176.0 g. Fat energy is 0.25 × 1636 = 409 kcal, so fat grams are 409 / 9 = 45.444…, which displays as 45.4 g. Carbohydrate energy uses the unrounded 409, not 45.4 × 9: 1636 − 704 − 409 = 523 kcal, so carbohydrate is 130.75 g, which displays as 130.8 g. The target is not inconsistent.

Deurenberg for AC-008.1: `1.20×25 + 0.23×30 − 10.8×1 − 5.4 = 20.7`.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Diary, settings, and measurements are encrypted in transit and at rest with the same duty as doses (001/NFR-001). | AC-015.1, AC-016.2 |
| NFR-002 | Application logs and client storage do not contain meal names, nutrients, or measurements. | AC-015.5 and a client-storage inspection |
| NFR-003 | 99% line coverage of the nutrition production code (001/NFR-006). | Suite report |
| NFR-004 | New nutrition screens meet WCAG 2.1 AA. | Automated check and manual review |
| NFR-005 | Every fixed nutrition text exists in English and in Portuguese. Food names the catalog already has stay as written. | One flow in each language |
| NFR-006 | The rules live in use cases the later mobile adapter can call. No rule exists only in the browser. | Architecture test: the domain package does not import a client |
| NFR-007 | Every acceptance criterion is proven end to end: a Playwright test drives the real screen, through the real API, against real Postgres (AGENTS.md section 9). A unit test alone does not close a criterion. | Phase B end-to-end tasks in tasks.md |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Food | Shared catalog row. Source ids, names, aliases, category, serving, snapshot nutrients, working nutrients, confirmed flags, default flag, conflict flags. |
| Diary entry | Member, local day, food, grams, scaled nutrient snapshot. |
| Nutrition settings | Activity factor, whether the member edited it, goal, adjustment, protein rate, fat share. |
| Measurement | One row per member per local day. Circumferences and skinfolds. Not a second weight table. |
| Estimate | Operator-supplied number, bounds, and label, apart from the working value until accepted. |
| Food confirmation | Field and confirmed value of one food, with the operator who confirmed it and when. The audit record keeps the event too. |
| Launch switch | The switch in 007/FR-009. This spec does not create a second one. |

Mifflin-St Jeor, 1990, is the basal equation in FR-005.

U.S. Navy, Hodgdon and Beckett, 1984. Height and circumferences in centimeters. Logarithms are base 10. Body fat is `495 / density − 450`, then one decimal place, halves away from zero.

- Male density: `1.0324 − 0.19077×log10(waist − neck) + 0.15456×log10(height)`.
- Female density: `1.29579 − 0.35004×log10(waist + hip − neck) + 0.22100×log10(height)`.
- If a log argument is not positive, or density is not positive, Navy is absent.

Deurenberg and others, 1991. BMI is kilograms per meter squared. Male sex is 1 and female sex is 0.

- `1.20×BMI + 0.23×age − 10.8×sex − 5.4`.

Jackson and Pollock, 1978, for males. Jackson, Pollock, and Ward, 1980, for females. Skinfolds are millimeters. Sum is the sum of the sites. Body fat is `495 / density − 450`.

- Male 3-site, chest, abdomen, and thigh: `1.10938 − 0.0008267×sum + 0.0000016×sum² − 0.0002574×age`.
- Female 3-site, triceps, suprailiac, and thigh: `1.0994921 − 0.0009929×sum + 0.0000023×sum² − 0.0001392×age`.
- Male 7-site, chest, midaxillary, triceps, subscapular, abdomen, suprailiac, and thigh: `1.112 − 0.00043499×sum + 0.00000055×sum² − 0.00028826×age`.
- Female 7-site, the same sites: `1.097 − 0.00046971×sum + 0.00000056×sum² − 0.00012828×age`.
- A missing site makes that formula absent. Density that is not positive makes it absent.

## 9. Health data and privacy

- **Data involved:** meals, nutrients, targets, body measurements, and body-fat results. The public food page shows the shared catalog only, never a member's diary.
- **Who can see it:** the member. The group owner sees the diary only while the share flag of 007/FR-011 is on, and never sees measurements. Operators see the food catalog and its provenance, not a member log.
- **At rest and in transit:** as 001/NFR-001 and 002/NFR-001.
- **Retention and deletion:** a meal lasts until the member deletes it or the account or member is deleted. Export includes the diary, the settings, and the measurements.

## 10. Edge cases and errors

- Height of 0 or a future date of birth counts as that input missing.
- A food with only one language shows that name and labels the other as a gap. The import does not translate.
- Collapsing twins does not discard a source id. The next file still matches the surviving food.
- Exact twins already stored as separate foods, and exact twins from a later keto import, collapse the same way. An upgraded or hosted catalog does not keep two exact twins as two public foods.
- Exact twins can share nutrients and hold different glycemic values. The surviving food keeps a confirmed glycemic index and that index's source rank. If both are confirmed and disagree, the field stays empty until an operator confirms one value. That hold is not filled by a later source or by a later exact twin with an unconfirmed index. If neither is confirmed, 023/FR-003 applies and the surviving food keeps that index's source rank.
- A later source does not replace a confirmed glycemic index and does not leave that confirmation on a number the operator never accepted.
- The public food list shows one row per surviving food. An exact twin does not appear twice. A pair with the same name and different nutrients stays two rows and stays marked.
- After launch, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted and does not place the food in the glycemic filters of 023/FR-003. A confirmed published-table or peer-reviewed value is shown without a community label. A confirmed community glycemic index is shown with the community label. After launch, those filters use only a glycemic index the card is allowed to show.
- A nutrient copied from another food is not a working value. Specs 015 and 017 look up the food's own row. With no own row, the field stays empty.
- A calorie flag and a default portion can both be present. Each stays labeled.
- The member cannot log a retired food. Meals already saved still open.
- A pharmacopoeia supplement is absent from the public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap, including on a database that already stored the earlier food row. The match uses the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not the supplement pharmacopoeia `identifier`. Diary search `/v1/app/nutrition/foods` omits that leftover row. The leftover row stays only so a meal already saved from it still opens. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it. An ordinary diary nutrient row in Suplementos remains a food the member can log.
- Logging a Suplementos food with a stored product id creates that catalog link. Logging one without a product id creates none. Neither path changes stock or a dose.
- Two devices logging the same local day append entries. They do not overwrite each other.
- The target of a past day is not reconstructed. A day before the first recorded target has none (014/FR-006).

## 11. Open questions

None. The owner settled these choices in decision 0007 on 2026-12-06: the four activity factors, the three goal presets, all five body-fat formulas, the 100 g default portion, import-and-flag for a calorie mismatch, collapsing only exact twins, the group time zone, and public food pages under the same launch switch as training. Decision 0014 later settled the Suplementos catalog link: logging creates a catalog link only when that food row already carries a product id, and a public food page does not link that row to a catalog product. The owner approved the 2026-12-24 amendment: public food surfaces omit pharmacopoeia supplements by the leftover food row's stored `sourceId` in `food_source_ids.source_id`, including on an upgraded database, and FR-010 keeps ordinary Suplementos rows as diary nutrient rows. Logging keeps the product-id rule of decision 0014 and does not link the row to a compound. Diary search `/v1/app/nutrition/foods` omits a leftover pharmacopoeia food row, that row stays only so a saved meal opens, a new log of that row is refused, and a copy of that saved meal skips the leftover row and names it.

The 2026-12-25 amendment is In Review. The defaults that close it are: the public list shows one row per food; an exact twin collapses, including twins already stored and twins from a later keto import; a pair with the same name and different nutrients stays separate and marked; the surviving food keeps a confirmed glycemic index and that index's source rank; if both twins have a confirmed glycemic index and those values disagree, the field stays empty until an operator confirms one value, and that hold is not filled by a later source or by a later exact twin with an unconfirmed index; if neither is confirmed, the surviving food takes the glycemic index of 023/FR-003 and that index's source rank; a copied closest-row value is no longer the working value; a glycemic index follows 023/FR-003; a confirmed glycemic index stays the working value, a later source does not replace it, and that index's source rank stays; after launch, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-06 | Written from accepted decision 0007. Status In Review. Spec 006 is not amended until this spec is Approved. | Eduardo Almeida |
| 2026-12-06 | Carbohydrate uses unrounded fat energy. AC-007.1 is 130.8 g. Deleting one member removes only that member's nutrition rows. | Eduardo Almeida |
| 2026-12-06 | The food page states the missing source key, host, and raw page once. | Eduardo Almeida |
| 2026-12-06 | Nutrition schema files come before every task that stores a nutrition row, including the food itself. | Eduardo Almeida |
| 2026-12-06 | NFR-007: every acceptance criterion is proven by a Playwright test through the real screen, API, and Postgres, as AGENTS.md section 9 requires. | Eduardo Almeida |
| 2026-12-06 | Approved by the owner Spec 006 gains the food snapshot (006/FR-021) in the same change. | Eduardo Almeida |
| 2026-12-11 | Owner answered the data-model gaps (decision 0019): a food confirmation records who confirmed it and when. | Claude Code for Eduardo Almeida |
| 2026-12-11 | FR-005 and AC-005.4: the target names the training weight's local day. The profile weight is not a source. | Eduardo Almeida |
| 2026-12-17 | XNU-184: FR-003, FR-005, FR-007, and FR-013 point to spec 014 for meals, past days, the two weight sources, the recorded target, and own foods. In the plan the owner approved on 2026-12-17. | Claude Code for Eduardo Almeida |
| 2026-12-17 | XNU-194: AC-005.3, the screen that names the missing weight also asks for it (014/AC-040.3). In the plan the owner approved on 2026-12-17. | Claude Code for Eduardo Almeida |
| 2026-12-16 | XNU-179: AC-014.6, the public food list returns the four values of the illustrated plate (005/FR-028). In the plan the owner approved on 2026-12-16. | Claude Code for Eduardo Almeida |
| 2026-12-18 | XNU-208: FR-014, AC-014.7, and AC-014.8. The owner asked for the illustrated public food sheet: 100 g against the adult daily reference. | Grok Build for Eduardo Almeida |
| 2026-12-18 | Done. Pull request 236 merged to `dev` after the Playwright proof, the drift test, green CI, and a re-review with no open must-fix finding. | Grok Build for Eduardo Almeida |
| 2026-12-19 | FR-018: a model may name the foods of a member's photo and suggest grams for review, never a nutrient (spec 021, XNU-188). | Claude Code for Eduardo Almeida |
| 2026-12-19 | Amendment for spec 023: FR-014 adds a sourced scientific name, a glycemic index only with a published value and an accepted cutoff, and diet marks from published recipes. A Suplementos food still does not link to a catalog product. | Grok for Eduardo Almeida |
| 2026-12-20 | Amendment for spec 023: after launch, a food with no confirmed nutrient still opens and is not listed. | Grok for Eduardo Almeida |
| 2026-12-22 | Spec 025: the daily target may appear in a prescription suggestion that the member has not accepted. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Amendment for spec 023 exclusive lists (XNU-312): the public food list omits pharmacopoeia supplements. FR-010 keeps Suplementos as diary nutrient rows, not catalog cards. Status In Review until the owner approves. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 302: public exclusion uses the stored source identifier, including an upgraded database. FR-010 and AC-010.1 keep the decision 0014 product-id exception. Public pages keep the no-link rule. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Bugbot on pull request 302: FR-010 again forbids a diary link to a compound. Exclusion uses the food row's stored source id, not the supplement pharmacopoeia identifier. The public food page and the nutrition sitemap omit the leftover row. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-24 | The owner approved the exclusive-list amendment. Exclusion names the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not the supplement pharmacopoeia `identifier`. Status Approved. Product implementation has not started. | Grok Build for Eduardo Almeida |
| 2026-12-24 | The owner required empty nutrients to be filled from an accepted source, and from a later composition table when the validator accepts it and the record is the same food and the same preparation. FR-019 and AC-019.1. Collagen stays empty without a proven unit. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | The owner approved the FR-019 text: an empty nutrient is filled only from an accepted composition table of the same food and the same preparation; a published zero stays zero; collagen stays empty without a proven unit; the public response omits source keys. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: the non-goal is the public-page no-link rule, with the decision 0014 product-id exception on log. Diary search `/v1/app/nutrition/foods` omits a leftover pharmacopoeia food row. That row stays only so a saved meal opens. A new log of that row is refused. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: the non-goal keeps an invented zero out. A published zero from an accepted table may fill an empty field. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: FR-012 keeps the estimate path. A zero is never filled by an estimate. A published zero from FR-019 stays zero. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: a copy of a saved leftover pharmacopoeia meal skips that leftover row and names it (014/FR-009). A mixed copy still logs a food the member can log. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: a copy that still cannot log a remaining row skips that row and names it (014/FR-009). Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Amendment for one public row per food, exact-twin collapse, and no copied closest-row value (XNU-348). FR-014 follows 023/FR-003 for a glycemic index, including a community value with the community label. Status In Review until the owner approves. Product implementation has not started. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Review of pull request 315: the exact-twin collapse also runs on foods already stored and on a later keto import. After launch, an unconfirmed community glycemic index is omitted. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Re-review of pull request 315: AC-014.10 covers twins already stored and twins from a later keto import. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: after launch, the glycemic filters of 023/FR-003 use only a glycemic index the card is allowed to show. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: after launch, an unconfirmed published-table or peer-reviewed glycemic index is omitted from the card and does not place the food in those filters. AC-014.13 covers that case. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: a confirmed glycemic index stays through a later source. Exact-twin collapse keeps a confirmed index; disagreeing confirmed indexes leave the field empty; unconfirmed twins follow 023/FR-003. AC-011.8 covers the collapse. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: exact-twin collapse keeps a confirmed glycemic index's source rank. Disagreeing confirmed indexes leave a hold that a later source or a later unconfirmed twin does not fill. Status stays In Review. | Grok Build for Eduardo Almeida |

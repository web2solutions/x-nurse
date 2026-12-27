# Spec 020: Diet recipes and menus

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-26
- **Related:** 008 (nutrition), 014 (nutrition follow-up), 015 (food catalog corrections), 016 (personal trainer), 017 (ketogenic foods), 006 (seed), constitution VI, XNU-219

> The owner asked on 2026-12-19 for recipes divided by diet, a page that explains each
> diet, menus for the day's occasions, seed updates, and the hosted catalog. The short
> diet list in that request is an entry reference only. This spec states the product
> behavior. Approving it amends 014 and 017 where those specs currently forbid a diet
> label, a ready-made dish, and a menu.

## 1. Problem

The member opens Alimentos, then Receitas, and sees only the recipes of that account.
On the hosted customer app those are the meals the demo account already saved. There is
no diet, no catalog recipe, and no menu. A member who wants a ketogenic breakfast, a
vegan snack, or a post-training plate has to invent it from the food list.

Specs 014 and 017 left that gap on purpose: 014 does not tell the member to change a
diet, and 017 adds foods without a diet label, a meal plan, or a ready-made dish. The
owner now wants the product to know ten named diets and to offer recipes and menus for
them. Spec 025 may show a diet as a prescription suggestion that the member has not accepted.

## 2. Goals

- The member can open each of the ten diets and read what that diet is, what it usually
  includes and avoids, and what the product will not claim.
- Each diet lists 30 catalog recipes, spread across breakfast, meal, snack, dessert,
  pre-training, and post-training.
- Each diet has a training-day menu and a rest-day menu built from those recipes.
- The member can set one active diet, or none. That choice filters recipes and menus.
  It does not rewrite the diary.
- The product may suggest a diet from the member's stored nutrition goal and from
  whether a training plan exists. The suggestion is not a diagnosis and is never Detox.
- The member can copy a catalog recipe into the account and log a portion with the
  existing recipe rule.
- The member can tag an own recipe with one or more of the ten diets.
- The seed writes the diets, recipes, and menus. Production receives that catalog and
  still creates no test account.

## 3. Non-goals

- Diagnosing a condition, reading a lab result, a blood-pressure value, or a ketone
  value, or telling the member that they have a disease.
- Suggesting Detox, or presenting Detox as a treatment.
- A ketone tracker, a fasting timer that locks the diary, or a rule that refuses a food
  because it does not fit the active diet.
- Changing the daily target formula of 008, or the portion-adjustment rule of 014.
- A public recipe page on the marketing site, or a second interface language.
  Spec 021 opens a professional account. Spec 023 opens attendance. This spec still does not
  publish a full recipe on the marketing site. The public food card may show the
  illustrated mark of a diet whose published recipe includes that food.
- Copying recipe prose from an outside site. Catalog recipes are original text built
  from foods already in the catalog, or from foods added under the published-nutrient
  rules of 015 and 017.
- Creating demo accounts or demo health rows in production.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | A person with an account | Diet pages, catalog recipes, menus, an active diet, and a way to log a copied recipe |
| Visitor | Not signed in | Nothing from this spec. Diet pages and catalog recipes stay inside the signed-in customer area |
| Owner | Approves the spec and the hosted catalog | The hosted customer area shows the ten diets and 30 recipes for a chosen diet after the seed |

## 5. User scenarios

### Scenario 1: A diet page

1. The member opens Dietas and chooses Cetogênica.
2. The page explains the diet from the rules in section 8, names what it usually
   includes and avoids, and shows the nutrition notice.
3. The same page lists that diet's recipes and its two menus.

### Scenario 2: Filter by the active diet

1. The member sets Vegana as the active diet.
2. Receitas shows catalog recipes tagged Vegana, and the member can still open another
   diet.
3. Clearing the active diet shows the catalog without that filter.
4. The diary of earlier days does not change.

### Scenario 3: Copy and log

1. The member opens a catalog recipe that yields four portions.
2. Copiar para as minhas receitas copies it into the account, with the same foods, grams, and yield.
3. Logging one portion writes the diary by the rule of 014/FR-045.

### Scenario 4: A suggestion that does not diagnose

1. The member has a stored goal and a training plan, and has not set an active diet.
2. Dietas shows one suggested diet drawn only from that goal and from the presence of
   the training plan.
3. The suggestion never names Detox, never cites a lab, a weight diagnosis, or a
   condition, and carries the nutrition notice.
4. The member can ignore it, choose another diet, or set none.

### Scenario 5: Training day shortcut

1. The member has an active diet and today is a training day on the plan.
2. Hoje offers that diet's pre-training and post-training recipes.
3. The offer does not log a meal and does not change the training plan.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The customer nutrition area has a Dietas section. It lists the ten diets of section 8, each with its name and a one-line description. | Must |
| FR-002 | Each diet has a page. The page states what the diet is, the usual foods and limits in section 8, what the evidence cited there does and does not support, and the nutrition notice of 008/FR-017. Spec 025 may show the diet as a suggestion that has not been accepted. The page does not diagnose. | Must |
| FR-003 | The catalog holds 30 recipes for each of the ten diets, each one reviewed under 029/FR-033 and 029/FR-034. A recipe may belong to more than one diet when its foods and its computed portion values fit each of those diets' rules. Each diet still lists 30 recipes. Until a diet has its 30, it lists the reviewed recipes it has. | Must |
| FR-004 | Each catalog recipe has a name, one occasion, a yield in portions, ingredients that are catalog foods with grams, steps, and the kcal, protein, carbohydrate, and fat of one portion computed from the catalog. An unpublished nutrient stays absent and is never displayed as zero. The recipe does not invent a nutrient. An Atkins recipe also names the phase it fits. | Must |
| FR-005 | The six occasions are breakfast, meal, snack, dessert, pre-training, and post-training. Each diet has at least one recipe for each occasion. | Must |
| FR-006 | A menu also follows 029/FR-041 and 029/FR-042. Each diet has a training-day menu and a rest-day menu. Each menu names recipes of that diet and covers the six occasions. An intermittent-fasting menu places meals inside the eating window the member chose, and does not start a fast the member did not choose. | Must |
| FR-007 | The member can set one active diet, or none. Intermittent fasting also stores the eating window: 16/8 or 5:2. The active diet filters catalog recipes and menus. It does not change a diary entry, a planned meal, or the daily target. | Must |
| FR-008 | When the member has no active diet, Dietas may show one suggested diet. The suggestion uses only the nutrition goal already stored and whether a training plan exists. It never uses a lab result, a measurement interpretation, or a named condition. It never suggests Detox. An active diet suppresses the suggestion. The member can dismiss it. | Must |
| FR-009 | Receitas shows the member's own recipes and the catalog. The member can filter the catalog by diet, by occasion, and by name. Opening a catalog recipe shows ingredients, steps, yield, and portion macros. | Must |
| FR-010 | Copiar para as minhas receitas copies a catalog recipe into the member's recipes. The copy is a recipe of 014/FR-045. Later edits of the catalog recipe do not change a copy already saved, and do not change a diary entry already logged. | Must |
| FR-011 | The member can tag an own recipe with one or more of the ten diets, and can clear those tags. A tag does not change the recipe's foods or grams. | Must |
| FR-012 | On a training day, when an active diet is set, Hoje shows that diet's pre-training recipes and its post-training recipes as separate shortcuts. Name order must not hide one of those two occasions. The shortcut does not log food. | Must |
| FR-013 | Diet pages, catalog recipes, menus, the active diet, diet tags, and copied recipes belong to the rules of section 9. The export and the deletion of 008/FR-015 include the member's active diet, eating window, diet tags, and copied recipes. | Must |
| FR-014 | The seed writes the ten diet pages, the catalog recipes, and the menus from committed files. A second run changes nothing the member or the catalog already holds, except a catalog text or ingredient list that the committed file changed. For every catalog recipe, decided by an operator or not, 037/FR-017 to 037/FR-019 say what the seed changes, keeps, and retires, and they come before the rule of the second run. Production still refuses test accounts (006/FR-014). | Must |
| FR-015 | If a recipe needs a food the catalog does not hold, that food is added under the published-nutrient rules of 015 and 017 before the recipe is published. A food that fails those rules is not invented, and the recipe is not published with a missing ingredient. | Must |

### Acceptance criteria

- **AC-001.1** — Given a signed-in member, when Dietas opens, then the ten diets of section 8 are listed by name.
- **AC-002.1** — Given the Cetogênica page, when it opens, then it states the carbohydrate range and the fat emphasis of section 8, states that a clinical ketogenic protocol is supervised care and not a product recommendation, and shows the nutrition notice.
- **AC-002.2** — Given the Detox page, when it opens, then it states that the evidence for detoxification diets is weak and that the page is not a treatment.
- **AC-002.3** — Given the DASH page, when it opens, then it states the sodium limits of section 8 and does not say that the member has high blood pressure.
- **AC-003.1** — Given the complete seeded catalog, when the member opens each diet, then that diet lists 30 recipes, and each one was reviewed.
- **AC-003.2** — Given an Atkins catalog recipe, when the member opens it, then the page names the Atkins phase that recipe fits.
- **AC-004.1** — Given a catalog recipe, when the member opens it, then one portion shows kcal, protein, carbohydrate, and fat computed from the ingredient foods, and a nutrient the catalog does not publish is not shown as zero.
- **AC-005.1** — Given each diet, when its recipes are listed, then breakfast, meal, snack, dessert, pre-training, and post-training each have at least one recipe.
- **AC-006.1** — Given an active diet, when the member opens that diet's menus, then a training-day menu and a rest-day menu each name recipes of that diet for the six occasions.
- **AC-006.2** — Given intermittent fasting as the active diet and 16/8 as the window, when the menu opens, then every named meal sits inside an eight-hour eating window, and the diary still accepts a food outside that window.
- **AC-006.3** — Given the member changes the fasting window from 16/8 to 5:2, when Dietas is opened again, then the stored window is 5:2 and the menu follows that window. Until the member marks the two low-energy days, the menu is the eating-day menu.
- **AC-006.4** — Given a published menu, when it is checked, then it adds up to at least 1,200 kcal before scaling and is scaled to the target, or that menu is absent.
- **AC-007.1** — Given Vegana as the active diet, when Receitas opens, then the catalog list shows recipes tagged Vegana. Given the active diet cleared, when Receitas opens, then the catalog is not limited to Vegana.
- **AC-007.2** — Given a diary entry saved before the active diet changed, when the member opens that day, then the entry is unchanged.
- **AC-008.1** — Given a member with a stored goal, a training plan, and no active diet, when Dietas opens, then any suggestion names one of the ten diets other than Detox, cites neither a lab nor a condition, and shows the nutrition notice.
- **AC-008.2** — Given that suggestion, when the member dismisses it, then Dietas no longer shows it until the goal or the training plan changes.
- **AC-008.3** — Given an active diet, when Dietas opens, then no suggestion is shown, even when a stored goal would otherwise suggest a different diet.
- **AC-009.1** — Given the catalog, when the member filters by dessert, then every listed catalog recipe has the dessert occasion.
- **AC-010.1** — Given a catalog recipe that yields four portions, when the member copies it and logs one portion, then each ingredient enters the diary with a quarter of its grams.
- **AC-010.2** — Given a copied recipe already logged, when the catalog recipe later changes, then the diary of that earlier log does not change.
- **AC-010.3** — Given a catalog recipe whose ingredient has left the catalog, when the member opens it, then the recipe stays readable by name, and copying it is refused with that food named.
- **AC-011.1** — Given an own recipe, when the member tags it Cetogênica and Low carb, then both tags show on that recipe and the grams stay the same.
- **AC-012.1** — Given an active diet and a training day, when Hoje opens, then the pre-training and post-training recipes of that diet are offered, and the diary gains no entry until the member logs one.
- **AC-012.2** — Given an active diet whose pre-training recipe name sorts after its post-training recipe name, when Hoje opens on a training day, then both shortcuts stay visible as separate occasions.
- **AC-013.1** — Given two accounts, when one sets an active diet and copies a recipe, then the other account reads neither that choice nor that copy.
- **AC-014.1** — Given production, when the seed runs, then the ten diets and the catalog recipes are present and no `@x-nurse.test` account is created.
- **AC-014.2** — Given a seed that already wrote the catalog, when the seed runs again with the same files, then the diet count and the recipe count stay the same.
- **AC-015.1** — Given a recipe whose ingredient is not in the catalog and has no published nutrient row that passes 015 and 017, when the seed runs, then that recipe is not published.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Catalog diet pages, recipes, and menus are readable by every signed-in member. A member's active diet, eating window, diet tags, and copied recipes are readable and writable only by that account. | Isolation test on real Postgres: the second account sees none of the first account's rows |
| NFR-002 | Portion macros come from the same catalog nutrients the diary already uses. The recipe stores grams, not a second nutrient table. | Opening a recipe after a published nutrient correction shows the corrected portion values |
| NFR-003 | Diet pages, recipe names, steps, and menus use the language the nutrition screens already use. | The Dietas screens and the existing Alimentos screens are in the same language |
| NFR-004 | The seed does not call an outside site. Diet texts and recipes are committed files. | The seed run reads only repository files and the database |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Diet | One of the ten named eating patterns in this section. A diet is catalog text plus the rules that decide which recipes it lists. |
| Catalog recipe | A published recipe of the product, with foods, grams, yield, occasion, steps, and one or more diets. |
| Occasion | Breakfast, meal, snack, dessert, pre-training, or post-training. |
| Menu | A training-day or rest-day set of catalog recipes for one diet, covering the six occasions. |
| Active diet | The one diet the member chose, or none. Intermittent fasting also keeps the eating window. |
| Suggestion | One diet named from the stored goal and the presence of a training plan. Never Detox. |

The ten diets, and what each page must say:

- **Cetogênica.** Very low carbohydrate, usually 20 to 50 g a day, with fat as the main energy share and protein moderate. Clinical forms differ, including a supervised protocol used in epilepsy care. The page says that use is clinical supervision, not a product recommendation. A catalog recipe of this diet keeps carbohydrate low on the portion the member logs.
- **Low carb.** Carbohydrate reduced, with the owner's ceiling of about 150 g a day. The page says published definitions vary, and that this catalog uses that ceiling. Protein and fat are not forbidden.
- **Mediterrânea.** Vegetables, fruit, whole grains, olive oil, nuts, and fish; red meat limited. The page may cite a published association with cardiovascular outcomes and must say that association is not a promise for the member.
- **Jejum intermitente.** A schedule, not a food list. The windows offered are 16/8 and 5:2. Recipes are meals that can sit in the eating window. The page says intermittent fasting is not superior to continuous energy restriction for every outcome, and that the product does not lock the diary.
- **Paleo.** Minimally processed foods. Grains, dairy, legumes, and refined sugar are excluded. The page says there is no single prehistoric menu, and that cutting those groups can lower intake of some nutrients.
- **Vegana.** No animal products: meat, fish, dairy, eggs, and honey are out. The page says the member still needs the nutrients those foods usually carry, without prescribing a supplement.
- **IIFYM.** Foods are free when the day's protein, carbohydrate, and fat stay inside the member's targets. A catalog recipe of this diet shows portion macros so the member can see the fit. The page says this pattern has little direct research of its own.
- **Detox.** The page says claims of detoxification are not supported by good evidence, that the liver and kidneys already handle waste, and that the catalog only offers short whole-food menus. The product never suggests this diet.
- **DASH.** Vegetables, fruit, whole grains, low-fat dairy, and lower sodium. The page states the usual sodium limits of 2,300 mg a day and 1,500 mg a day, and says the product does not measure blood pressure and does not say the member has hypertension.
- **Atkins.** Carbohydrate is restricted in phases, starting near 20 g of net carbohydrate a day, with protein and fat not limited in the first phase. Later phases add carbohydrate back. A catalog recipe of this diet stores the phase it fits, and the page names that stored phase.

Suggestion defaults, used only when the member has no active diet:

- Goal lose, with or without a training plan: Low carb.
- Goal keep, with a training plan: Mediterrânea.
- Goal keep, without a training plan: Mediterrânea.
- Goal gain, with a training plan: IIFYM.
- Goal gain, without a training plan: IIFYM.
- No stored goal: no suggestion.

These defaults are a starting filter, not a clinical match. The member can choose any of the ten diets, including Detox, or none.

## 9. Health data and privacy

- **Data involved:** the active diet, the eating window, diet tags on own recipes, and recipes copied into the account. Diet pages, catalog recipes, and menus are catalog text, not a member's health record. The suggestion reads the stored nutrition goal and whether a training plan exists. It does not read labs, diary contents, or measurements.
- **Who can see it:** every signed-in member reads the catalog. Only the owning account reads or writes its active diet, window, tags, and copies. A group share does not include them.
- **Retention and deletion:** the export and the deletion of 008/FR-015 include the active diet, the window, the tags, and the copied recipes. Catalog diets and recipes stay when an account is deleted. Nothing from the member's diet choice enters an application log or browser storage.

## 10. Edge cases and errors

- A catalog recipe whose food later leaves the catalog stays readable by name, and copying it is refused with the missing food named.
- A portion nutrient that the catalog does not publish is omitted, not shown as zero.
- Setting an active diet while a copy is open does not discard the copy.
- Two devices that set different active diets keep the last write, and the next read shows that write.
- A 5:2 window does not invent which two days are low-energy days. The member marks those days. Until they do, the menu is the eating-day menu.
- A suggestion is absent when the goal is absent.
- Dismissing a suggestion does not set an active diet.
- The seed refuses a recipe with no ingredient, a yield that is not positive, or an occasion outside the six.
- Production seed writes the catalog and creates no test account.

## 11. Open questions

None that block the written behavior. On 2026-12-19 the owner chose a public catalog that the member can copy, diet tags on own recipes, an active diet that filters recipes and menus, and a suggestion from goal and training that does not diagnose. The owner also chose to keep remote schema changes on the current migration path, with the Supabase CLI used for login and inspection.

The same day the owner asked for a revision against the open findings on pull request 261 before approval. Those findings are now acceptance criteria: an absent nutrient is omitted, the fasting window is stored, a suggestion stops when an active diet is set, a retired ingredient blocks the copy, both training occasions stay on Hoje, an own recipe keeps every selected diet tag, the export includes those tags, and each Atkins recipe names its phase.

On 2026-12-20 the owner asked to finish the open work and land it on `dev`. The corrective criteria are implemented. The 16/8 clock default is 12:00–20:00, because the spec names the eight hours and not the clock. The catalog file stores each Atkins phase. The importer writes that stored phase and does not infer one. The stored phases were checked against one portion's published carbohydrate: at most 10 g is phase 1, at most 20 g is phase 2, at most 30 g is phase 3, and above that is phase 4. All 30 Atkins recipes in the catalog file are phase 1, and each portion is between 1.31 g and 2.43 g of carbohydrate.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-19 | Created from the owner's request for diets, recipes, and menus. Status In Review. Owner choices from the same day are recorded in section 11. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Linear issue XNU-219 opened and claimed. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Owner: revise against pull request 261 before approval. Added AC-003.2, AC-006.3, AC-008.3, and AC-010.3. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Added AC-012.2 so Hoje keeps the pre-training and post-training shortcuts separate when name order would hide one. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Amendment for spec 023: attendance may use a professional account; the public food card may show a diet mark without publishing the recipe. | Grok for Eduardo Almeida |
| 2026-12-20 | Owner asked to finish the open work. Corrective criteria of section 11 implemented, including the 12:00–20:00 default and the Atkins phase rule. | Grok Build for Eduardo Almeida |
| 2026-12-21 | Each Atkins recipe in the catalog file names its phase. The importer writes that stored phase and does not infer one. | Grok Build for Eduardo Almeida |
| 2026-12-21 | The stored Atkins phases were checked against published portion carbohydrate. All 30 recipes are phase 1, and each portion is at most 2.43 g. The page names the stored phase. | Grok Build for Eduardo Almeida |
| 2026-12-22 | Spec 025: a diet may appear as a prescription suggestion that the member has not accepted. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Owner confirmed spec 020 is Done. The index follows that confirmation. Linear XNU-219 stays open until it is closed. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Amended by spec 029, approved by the owner: FR-003, AC-003.1, and FR-006. The count stays at 30 for each diet, each recipe is reviewed, and a menu has a minimum energy and is scaled to the target. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Amended by spec 029: the copy action of FR-010 is named Copiar para as minhas receitas, and the notice of FR-002 says only what is true of each screen. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Owner answer in the 2026-12-24 session: "Sim, 020 está Done; feche XNU-219". Spec 020 stays Done. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Added AC-006.4 so a published menu meets the 1,200 kcal floor and the scale, or is absent. | Cursor for Eduardo Almeida |
| 2026-12-26 | Amended by spec 037, approved by the owner: the seed does not undo what an operator decided or wrote about a recipe, and it retires a recipe that left the file (FR-014). | Claude Code for Eduardo Almeida |

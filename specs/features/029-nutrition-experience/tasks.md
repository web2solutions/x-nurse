# Tasks 029: Nutrition experience

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

Linear holds the state of the work. This table traces requirements to tests. The test of a
task is written first and fails before the code. A box is checked only when its end-to-end
test passes through the real screen, the API, and Postgres.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| **D1** | **Stop showing a bad day (XNU-333)** | | | |
| T-001 | Fetch `origin/dev`, rebase, and measure the hosted catalog: recipes, distinct sets, portion energy, and menu totals | Spec section 1 | XNU-340, XNU-341 | Figures written in XNU-333 |
| T-002 | Table of each capability kept, its address, its present test, and its new place | FR-002, spec section 8 | T-001 | [capabilities.md](capabilities.md): no capability without a place |
| T-003 | Script that fails when an AC of this spec has no test naming it, limited to the deliveries already released | NFR-003 | T-001 | `tools/architecture/src/criterion-coverage.test.ts`, run by `bun run arch`: it fails with a missing AC. Test titles name `029/AC-xxx.x` |
| T-004 | Menus below 1,200 kcal are not returned, and the diet page says that the menu is being reviewed | FR-042 | T-001 | `nutrition-diets.spec.ts`: a 379 kcal menu is absent and the diet text stays |
| **D2** | **Actions and orientation (XNU-335 to XNU-338)** | | | |
| T-010 | Undo and refused writes in one hook | FR-005 / AC-005.1, AC-005.2, AC-005.3, AC-005.4, AC-005.5 | T-004 | e2e: undo in time, and a refused write shows the stored state |
| T-011 | Log and plan from a recipe page | FR-005, FR-032 | T-010 | e2e: the diary and the plan hold the recipe |
| T-012 | Recipes in pages of up to 24 | FR-031 / AC-031.1 | T-001 | Contract test and e2e |
| T-013 | Diet tag that fails returns and says so | FR-035 / AC-035.1 | T-010 | e2e with a refused write |
| T-014 | The tab of an inner page stays marked | FR-001 | T-001 | e2e on a diet and on a recipe |
| T-015 | Portuguese in the whole area, including Quem vê | FR-003, FR-070 / AC-003.1, AC-070.1 | T-001 | e2e on each page and dialog |
| T-016 | One true notice for each screen | FR-006 / AC-006.1 | T-015 | e2e counts one, and reads it |
| **D3** | **Real recipes (XNU-334, XNU-342)** | | | |
| T-020 | `DietCatalogRules`: duplicates, minimum energy, occasion, menu floor, diet limits | FR-033, FR-034, FR-042 / AC-034.1, AC-042.1 | T-001 | Unit with one failing example for each rule |
| T-021 | Migration for retirement, review, and timed steps | FR-033 | T-020 | Migration test, up and down |
| T-022 | The importer retires what left the file (since 037, unless an operator approved it), refuses to empty a diet, and writes in one transaction | FR-033 / AC-033.1, AC-034.1 | T-021 | Seed test: a removed recipe is not listed, unless the last decision of an operator approved it (037/FR-019), a second run changes nothing, and a failure writes nothing |
| T-023 | Draft the recipes: 30 for each diet, covering the six occasions, from foods of the catalog. A recipe may serve more than one diet | FR-033, FR-034, 020/FR-003 | T-020 | The rules pass on the file, and each diet has 30 |
| T-024 | **The owner, or a person the owner names, reviews each recipe.** Since 037 the review happens in the backoffice, in the area Receitas | FR-033 / AC-033.1 | T-023 | First catalog: `reviewed_by` and `reviewed_on` on each one, and written approval on the pull request. Since 037: the decision in the history of the recipe (037/FR-014) |
| T-025 | Menus from the reviewed recipes, for training and rest days | FR-042 / AC-042.1 | T-024 | The rules pass on the file and on the seeded database |
| T-026 | Import on the hosted database when the owner asks for it, measured again | FR-033 | T-022, T-025, owner request | Figures written in XNU-334 |
| T-027 | Nutrition of the whole meal in the plan dialog, the logger, and the recipe, and on the cards | FR-008, FR-009 / AC-008.1, AC-009.1, AC-009.2 | T-025 | Unit for the sums and the index, and e2e in both dialogs |
| T-028 | The diet text as a game | FR-046 / AC-046.1 | T-025 | Seed test: one statement for each paragraph. e2e by keyboard |
| T-029 | The dish in 3D, over its drawing | FR-004, NFR-001, decision 0050 | T-030 | Scene test for every food, and e2e with and without reduced motion |
| **D4** | **Agora and Semana (XNU-343, after XNU-330)** | | | |
| T-030 | Plate and food drawings, with the category as fallback | FR-004 / AC-004.1, AC-004.2 | T-001 | Unit for size and fallback, and e2e for the text and the fig |
| T-031 | Size control that keeps its drag | FR-007, NFR-002 / AC-007.1 | T-030 | e2e: mouse from end to end, keyboard, and 2 seconds of network delay |
| T-032 | Migration, store, export, and deletion of the planned dish | FR-021, FR-022 | T-001 | Isolation, export, and deletion tests |
| T-033 | `NextMeal` rule and endpoint | FR-010 / AC-010.1, AC-010.2, AC-010.3 | T-032 | Unit and e2e |
| T-034 | Agora: plate, ring, macronutrients, size, and eat | FR-010, FR-011, FR-012 / AC-011.1, AC-012.1 | T-031, T-033 | e2e reads the diary |
| T-035 | Every other way to log, the six meals, water, other days, and the day record | FR-013, FR-014 / AC-013.1, AC-014.1 | T-034 | e2e, with the existing day suites moved, and a new one for recent foods |
| T-036 | Semana: today first, place by drag, touch, or keyboard, and today from the diary | FR-020, FR-021, FR-022 / AC-020.1, AC-021.1, AC-022.1 | T-032 | e2e at 375 px and at 1280 px |
| T-037 | `WeekFill` rule, endpoint, and undo | FR-023 / AC-023.1, AC-023.2 | T-036 | Unit and e2e, with a meal changed after the fill |
| T-038 | Shopping list without past days or logged meals | FR-024 / AC-024.1 | T-036 | Unit and e2e |
| **D5** | **Cozinha and Dietas (XNU-344)** | | | |
| T-040 | Foods at home: migration, store, endpoint, export, and deletion | FR-030, spec section 9 | T-001 | Isolation test, and the professional does not read it |
| T-041 | Cozinha: what is at home, the dishes in order, and every tool of Alimentos | FR-030, FR-031 / AC-030.1 | T-030, T-040 | e2e, with the existing food suites moved |
| T-042 | Recipe one step at a time, from any tab | FR-032 / AC-032.1, AC-032.2 | T-025, T-030 | e2e logs from the last step |
| T-043 | What each diet leaves out, as reviewed data. A food without a classification is said to have none | FR-040 / AC-040.1 | T-024 | Seed test, and e2e |
| T-044 | `DietDay` rule and endpoint | FR-041, FR-043 / AC-041.1, AC-043.1 | T-025 | Unit for ten diets at four targets, and e2e |
| T-045 | Dietas: rule, today's foods, full day, evidence, and activation | FR-040, FR-041, FR-044 / AC-040.1, AC-040.2, AC-044.1, AC-044.2 | T-037, T-043, T-044 | e2e |
| T-046 | Eating window that moves, with 5:2 kept | FR-045 / AC-045.1 | T-045 | e2e, and the 5:2 tests of 020 pass |
| T-047 | One meal at a time in 3D on the day and on the plan | FR-016 / AC-016.1 | T-027, T-029 | Unit for the first meal, and e2e |
| T-048 | Monte o prato, with the limits of each diet stored | FR-047 / AC-047.1, AC-047.2, AC-047.3 | T-027, T-029 | Unit for the rounds and the goals, and e2e that reads the plan |
| T-049 | Living plate: eat, plan with a name, save, missing goal, portion carbohydrate, refusal reason | FR-047 / AC-047.4, AC-047.5, AC-047.6, AC-047.7 | T-048, T-045 | e2e |
| T-063 | Shells of the long nutrition pages | FR-071 / AC-071.1, AC-071.2 | T-045, T-049 | e2e at 375 px and at desktop |
| T-064 | Plate and foods in one view of Monte o prato | FR-047 / AC-047.8 | T-049 | e2e at desktop and at 375 px |
| T-065 | Entenda a dieta: illustrated explanation, catalog charts, paragraph cards | FR-046 / AC-046.1, AC-046.3, AC-046.4 | T-028 | Unit for the chart means, and e2e |
| **D6** | **Resultado, Minha meta, and Quem vê (XNU-339)** | | | |
| T-050 | The first sentence, and the days that count | FR-050, FR-052 / AC-050.1, AC-050.2, AC-052.1 | T-001 | Unit with zero, one, and two weights, and e2e |
| T-051 | One chosen day through the whole screen | FR-051 / AC-051.1 | T-050 | e2e |
| T-052 | Body figure with an equivalent list, and the rest one step away | FR-053, FR-054 / AC-053.1, AC-054.1 | T-051 | e2e by keyboard, with the existing suites moved |
| T-053 | Goal control with live preview and the basal limit | FR-060, FR-061 / AC-060.1, AC-061.1 | T-030, T-031 | e2e: nothing is stored before saving |
| T-054 | Only the missing field, and a goal that starts today | FR-062, FR-063 / AC-062.1, AC-063.1 | T-053 | e2e |
| T-055 | Quem vê, with the preview, in Portuguese | FR-003, FR-070 / AC-070.1 | XNU-327 | e2e with the professional's next read refused |
| **Close** | | | | |
| T-060 | Seven tabs, and each old address | FR-001, FR-002 / AC-001.1, AC-002.1 | T-035, T-036, T-041, T-045, T-052, T-054, T-055 | e2e at 375 px and for each address of spec section 8 |
| T-061 | Accessibility of the seven tabs: keyboard alone, 375 px, 200% zoom, reduced motion, text equivalents | NFR-001 | T-060 | `nutrition-a11y.spec.ts`, and a review with a screen reader |
| T-062 | No example data and no color literal in the area | NFR-004, NFR-005 | T-060 | Lint rule fails on a planted case |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-010
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015
- [x] T-016
- [x] T-020
- [x] T-021
- [x] T-022
- [x] T-023
- [x] T-024
- [x] T-025
- [x] T-026 (dropped)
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
- [x] T-038
- [x] T-040
- [x] T-041
- [x] T-042
- [ ] T-043
- [x] T-044
- [x] T-045
- [x] T-046
- [x] T-047
- [x] T-048
- [x] T-049
- [x] T-050
- [x] T-051
- [x] T-052
- [x] T-053
- [x] T-054
- [x] T-055
- [x] T-060
- [x] T-061
- [x] T-062
- [x] T-063
- [x] T-064
- [x] T-065

## Visual review of D2

The owner scored the first version of the D2 screens 30 out of 100 on 2026-12-24. The plate of
T-030 came forward from D4 to answer it.

| Finding | Mitigation |
| --- | --- |
| A recipe was a list of text, with no food in sight | The recipe opens with its plate, drawn from its foods and grams, inside the ring of the day (FR-004, FR-032) |
| The size was two buttons with no visible effect | A slider changes the plate, the grams, the energy, and the macronutrients together |
| The plan asked for a day without showing the week | Each of the seven days shows the plate it has, or that it is free |
| The catalog was a wall of equal names | Recipes with the same foods share one card. Those with the same grams share one link until T-022 retires them |
| A diet opened with four paragraphs | A diet opens with three of its plates, and the text comes after the action |

T-034 and T-036 brought the same plate to the day and to the plan, and T-031 has its test with a
delayed network, so T-030 and T-031 are closed.

The audit of every tab, with what was fixed and the task that closes the rest, is in
[audit.md](audit.md).

## Visual review of D5

Reviewed on 2026-12-27, before the pull request, on the screens of XNU-394 and XNU-464.

| Finding | Mitigation |
| --- | --- |
| A diet mixed the training day with the rest day when the two answers came out of order: the grams of one day on the dishes of the other, and a sum that was of neither | An answer that is not of the chosen day is dropped, and the test compares the sum on the screen with the energy of the strip (AC-041.1) |
| A statement that is a myth was the title of a card, with nothing that said so, before the game asked about it | Each title says Verdade or Mito, and the cards open only on request (AC-046.3) |
| The eating window was two lists, and FR-045 asks for a clock | A dial of 24 hours, moved by drag, touch, or keys, with the meals on it |
| The strip of a diet was four lines of text | A card for the diary, the energy, the protein, and the limit, each with its bar |
| Quem vê said that a professional was reading, with no access in force | The strip says that nobody reads, or joins what every access in force opens |
| Comi isto was on the last step only, and pressed another button of the page | It is on every step, with the same action as the strip (FR-032) |
| The dish on the plate of the day could no longer be chosen | The meals of the day are back under the plate |
| The names of the recipes ran into each other below a chart | One bar for each recipe, with its name and its grams |
| The browser suite of the shells needed the catalog of another suite | `diet-catalog-seed.ts` writes it for each suite |

T-043 stays open: the strip reads the limits stored with each diet, which were approved with the
recipes. The review of every food of the catalog by diet is XNU-396.

## Writes that still have no undo

FR-005 asks for an undo on every write that can go back. T-010 gives it to a logged meal, a
planned meal, a meal eaten as planned or replaced, adjusted portions, a copied recipe, the
goal weight, and the active diet. An entry deleted from the diary already had one. D4 gives it
to the amount and the meal of an entry, the copy of a logged meal or day, water, a favorite, a
saved meal, the check-in, the copy of the plan, a filled week, and the shopping list. T-041
gives it to a food at home, an own food, a food measure, and a food to avoid. The
writes below say that they were saved and have no way back yet. Each one is closed by the
task that rebuilds its screen, and that task is not checked before it.

| Write | Closed by |
| --- | --- |
| Marks on the chart | T-052 |
| Goal, measures, and the assessment record | T-054 |

A dismissed diet suggestion has no undo by design: the diet stays in the list, one tap away.

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

## Review of D3 (T-024)

Since spec 037 a recipe is reviewed in the backoffice, in the area Receitas.

The 95 recipes are in `tools/seed/data/diet-recipes.json`, with a sheet to read them in
`recipes.md`. An agent wrote them. The owner decided 25 of them one by one in the chat on
2026-12-25, and then approved all the others together: publish everything now, review later, and
remove what is not good. Each recipe carries that difference in `review`, `one-by-one` or `bulk`.
The first catalog, its script, and the plain-list format are gone.

| Finding | Mitigation |
| --- | --- |
| 70 recipes were approved together, not read one by one, which is less than FR-033 asks | Reversal of the default by the owner on 2026-12-25. `review: bulk` names them, `recipes.md` lists what to look at first, and the owner reads them later. Removing a recipe from the file retires it |
| Recipes 3, 7, and 22 were refused one by one before the order to approve all | They are published by the later order, marked `bulk`, and first in the list to read again |
| The pull request still needs the owner's written approval | The approval is recorded here, and the pull request of D3 quotes it before it is merged |
| The CI job on `main` seeds the hosted catalog from this file, so the merge into `main` publishes it | Only the owner opens the pull request from `dev` to `main`. T-026 measures the result |
| The food catalog does not say whether a weight is of raw or cooked food | Default: the step says it where it changes the energy. Recipe 84 still does not, and is in the list to read again |
| The food catalog has no salt and no dry spice, so the sodium shown leaves cooking salt out | No recipe names a food that is not in its list. `recipes.md` says it |
| The category `Carnes` also holds tuna, sardine, and cod, which a limit by category alone refuses | The limits of each diet name their exceptions, and the seed test runs the rules on the seeded values |
| The limits of each diet were written by an agent | They are in `diets.json` and were approved with the recipes. T-043 reads the same data. On 2026-12-26 the review of every food corrected them (023, plan) |
| The importer now retires a recipe that is not in its file, so a browser suite that writes its own recipe lost it to a parallel import | `holdRecipeCatalog` keeps the recipe catalog to one suite at a time. `session-021.spec.ts` and `nutrition-diets.spec.ts` hold it |

## Menus of D3 (T-025)

`tools/seed/data/diet-menus.json` has a day of training and a day of rest for each diet, six
occasions each. An agent chose them from the approved recipes. Besides FR-042, the choice keeps
these defaults: no dish is in both days of a diet, none of the recipes listed in `recipes.md` to
read again first is used, the main foods vary within the day, and the ketogenic days stay under
50 g of carbohydrate up to a target of 2,100 kcal.

| Finding | Mitigation |
| --- | --- |
| A rest day still names its last two dishes after training, because 020/FR-006 asks for the six occasions on both days | T-045 redraws the day. Default for it: on a rest day the two dishes are called Lanche and Segunda refeição |
| Most dishes of the menus were approved together and not read one by one | When the owner removes a recipe, the importer refuses the menu day that uses it and names it, so the menu gets another dish in the same change |
| A menu before scaling has between 1,366 and 1,796 kcal, which is not the target of each member | T-044 scales it to the target (FR-041). The page shows the energy of the day |

## Whole meal, game, and 3D (T-027 to T-029)

| Finding | Mitigation |
| --- | --- |
| Only 19 foods have a published glycemic index, so most dishes have no number | The screen names the foods that lack it (FR-009). More values enter only from a published table, through 023 |
| The statements of the game were written by an agent from the approved paragraphs | Each one is answered by its own paragraph, and the seed test keeps one for each. The owner can change them in `diets.json` |
| A 3D scene costs battery and memory | It loads when the plate is near the screen, stops drawing when nothing moves, and gives way to the drawing with reduced motion, data saving, or no WebGL |
| The day screen would show two plates, the new one and the one of the balance | The balance keeps its numbers and a bar, and the plate belongs to the meals |
| A diet page would keep three scenes alive | A plate gives its graphics context back when it is far from the screen |
| The rule of what a diet leaves out existed only at import | It is one method of `DietCatalogRules`, used by the import and by the game, and the limits are stored with the diet |
| Until the catalog is imported again, a database has no stored limits | The game does not appear, and nothing else on the page changes |
| Orange was drawn as lime, garlic as onion, tuna as beef, and corn as bread, because their group lent the drawing | Ten more foods have a drawing of their own, flat and in 3D, and a test names them |
| Spec 015 removed values borrowed from another food, so corn couscous has no known sodium and its dish cannot be a DASH one | The dish lost the DASH tag, and Aveia dormida com morango e chia, with 11 mg of sodium a portion, got it. Each diet keeps 30 recipes. The owner can reverse the choice |

## Agora and Semana (D4)

| Finding | Mitigation |
| --- | --- |
| On a machine without a graphics card each frame of the plate took about a second, so a click waited two seconds and the size could not be dragged | The plate has the light mode that the public scenes already had: no shadow, half the resolution, foods already in place, and one frame for each change. Six slow frames in a row turn it on elsewhere |
| At 375 px the row of other dishes made the page wider than the screen | The row scrolls inside its own box, and AC-020.1 measures the width of both screens |
| The button that logs the meal was below the fold on a laptop | It comes right after the name and the energy, before the numbers |
| The five past days of the week took most of the screen | On a phone they are behind one button, and on a wide screen an empty past day is a narrow column |
| Dishes come from the catalog, so a test that reads the plate depends on what is published | Each test chooses its meal on the strip, or publishes its own dishes while it holds the catalog |

### Review of pull request 331

| Finding | Mitigation |
| --- | --- |
| XNU-412, XNU-415. The undo of a copy read again what the copy had written, and gave meals back one by one | The copy answers each meal it changed, as its transaction left it and found it. One call gives all of them back or none, so it can be tried again |
| XNU-413. Changing grams did not wait for the lock of the plan, so undoing a fill could delete a changed meal | Every write of the plan takes the same lock, and the deletion itself checks that the meal is still of the fill |
| XNU-414. Eating a planned meal logged the plan of that moment, not the one on the screen | The screen sends the foods it shows, and the transaction refuses when the plan is no longer that |
| XNU-416. The plate of today in Semana showed the plan of a meal already logged | The diary takes the place of the plan, with its own foods, grams, and values |
| XNU-417. Trying again to bring a deleted meal back could save it twice | The API answers the id it saved, and a new try finds the meal the earlier one left |
| XNU-418. A dish with an avoided food went to the week without a word | A dialog names the food, and the member places the dish or chooses another |
| XNU-419. While another week was loading, the buttons changed the week still on the screen | They wait for the week that was asked for |
| XNU-420. An export made before the dishes existed no longer opened | An absent list reads as empty, and a malformed one is still refused |
| XNU-421. A size or an amount could round to zero in the database | The least is 0.001, and a dish with a food below it at half its size is not offered |
| XNU-422. A planned meal that was skipped still took energy from the next one | Only the meals after the next one have their energy set apart |
| XNU-427. Any new migration fails the check of the promoted catalog (034/FR-018) | The owner decided that all data enters `dev` and is validated later in the backoffice (034/FR-024). The check lists what has no release and continues. The hosted seed still refuses it |
| An undo of water removed whatever record was the last one | The API answers the id it recorded and the amount it removed, so an undo touches only its own record |
| An undo lost the name of a dish whose recipe or saved meal was gone | The name goes with the undo |
| The review of 673abab3: the restored meal was linked by its name, a retry could take another meal with that name, and a copy read its source before the lock | A deletion answers the diets and the planned meals of the meal. The way back sends them with the same id in one write, so a retry adds nothing and another dish with the name stays. The copy reads its source under the lock that writes it |
| A deleted meal that came back was no longer the dish of what was planned from it | The planned meals that lost it point to it again |

### XNU-365 • T-010 CI regression

- AC-005.1 and AC-005.2. Reproduce the stale button and repeat the two real
  device flows in Chromium against the API and isolated PostgreSQL. Keep the
  six-second undo window, the actual second write and all persistence checks.

## Visual review of D6

| Screen | Finding | Mitigation |
| --- | --- | --- |
| Resultado | The mean of the period counted today, which is still open | The server leaves it out of every mean (AC-052.1) |
| Resultado | A mark typed while the last one was saving was erased | The field keeps what was typed after the save began |
| Resultado | On a phone Marcas was a second row of tabs, and at desktop its address opened an empty part | One row of tabs; with room for the marks beside the parts, that address opens Corpo |
| Resultado | A new member saw a wall of empty cards | A number with no record has no card, and an empty Corpo is one card |
| Resultado | In the list of measurements the value covered the name | One column until there is room for two |
| Minha meta | The usual step of losing fat could pass the basal rate | It stops at the end of the control (AC-061.1) |
| Ficha | Five blank text boxes | One question open at a time, with the answer in sight when it is closed |
| Quem vê | With no access the screen only said that nobody reads | It offers the invitation |
| Dietas | A diet that did not open said "Abrindo" forever, with no title | A title, and a button to try again |
| `nutrition-a11y` | It passed only after another suite wrote the diets | It writes its own catalog |
| Qualidade | A member who logged only today read that nothing was logged, and the chosen day was empty | The text says that today enters the mean tomorrow, and the chosen day shows its foods |
| Resultado | With a measure already saved, no link led to Medidas | A button in the header, always there |
| Resultado | The CSV was closed for a member who logged only today | It opens with any logged day |
| Qualidade | A member without sex or birth date in the record read that the chosen day had no food | Every nutrient of the day is shown, with no comparison when there is no reference |
| Semana | A tap on a meal right after a tap on a day was lost while the address changed | A day of the week on the screen no longer blocks its meals |
| Two quick taps in Agora or Semana lost the first one: the second was built from the address on the screen (found by CI speed, 029/AC-014.1) | `useAddress` keeps the last address asked for; the e2e of AC-014.1 taps twice in a row |

## Open after the close

| Open | Why | Next step |
| --- | --- | --- |
| T-061 | Keyboard, 375 px, 200% zoom, reduced motion, and names are tested. No person read the seven tabs with a screen reader | The owner decided on 2026-12-29 that there is no such review. The automated tests stay in the CI. A report of a user becomes an issue |
| T-043 | The review of every food by diet is XNU-396, on `claude/food-shelves` | It lands with its own pull request. The strip reads the stored limits until then |
| T-026 | There is no hosted database: the product uses its own server since 2026-12-27 | The owner dropped the task on 2026-12-29. The release of the own server fills the catalog |
| `apps/web/public/food` | The photographs have no reader left | They stay until the owner agrees to remove them |

- [x] T-066 (FR-040, FR-046, AC-046.4, XNU-522): restore the published
  weak-evidence sentence in the first Detox explanation without losing the
  descriptive pattern, body, quiz, classification or limits. Prove actual catalog
  reseed over an existing older summary, PostgreSQL/typed member API and the
  first browser block, retaining the complete original acceptance and gates.

T-066 proof: Actions 52437373098 identifies the existing acceptance and its
first-block assertion. The original real browser reproduces the missing sentence,
and the new precondition independently reproduces the same omission in PostgreSQL
after the actual seed CLI updates an existing legacy row. Restoring the previously
published sentence before the current description changes only Detox's summary;
every other diet field remains identical. The acceptance then verifies the actual
reseeded row, unchanged body/limits/quiz, HTTP 200 and the typed member response,
and the full summary in the first browser block. Every original plate, chart,
table, ceiling and phone assertion remains, with the same title and timeout.
The focused case passes (1/1 in 9.0s), and the entire affected production file
passes (16/16 in 1.2m) against the real API and isolated PostgreSQL. Focal lint
and independent source/evidence review pass. Publication is held for the separate
shared provenance-navigation finding; exact-head provider gates remain required.

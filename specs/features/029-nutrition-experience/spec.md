# Spec 029: Nutrition experience

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-24
- **Last updated:** 2026-12-27
- **Related:** 008 (nutrition), 014 (nutrition follow-up), 020 (diet recipes), 021 (professional access, barcode, photo), 025 (prescription suggestions), decision 0005 (web platform), decision 0027 (language), constitution VI, XNU-332 and its children XNU-333 to XNU-344, XNU-464
- **Prototype:** [docs/layouts/nutrition-v2/index.html](../../../docs/layouts/nutrition-v2/index.html). It uses example data and is not product code.

> The owner asked on 2026-12-24 for a review of every tab of Nutrição: interactive,
> illustrated, the answer at first glance, and no form, screen, or field that the member
> has to decipher. This spec changes how the area answers the member. It keeps the
> calculations and the records of 008, 014, 020, and 021 unless section 9 says otherwise.
> The owner approved it on 2026-12-24 with the defaults of section 11.

## 1. Problem

The area stores the right data and makes the member do the reasoning. Each screen shows
records or fields, and the member has to turn them into a decision.

| Today | What the member wanted to know | Issue |
| --- | --- | --- |
| A diet menu for one day adds up to between 379 and 851 kcal, and no screen says so. | Can I eat this today? | XNU-333 |
| The 300 catalog recipes use 27 foods in 79 distinct sets, or 123 when the grams count, with a median portion of 67 g and 83 kcal. 44 of the 50 desserts are savory or not a plausible dish. | Is this food? | XNU-334 |
| A recipe page has no action to log it or plan it. | I want to eat this. | XNU-335 |
| Receitas draws 300 cards in one page, about 19,000 px tall, with rows of checkboxes. | What can I cook now? | XNU-336 |
| Two languages share the area, and an inner page leaves no tab marked. | Where am I? | XNU-337 |
| Notices on one screen contradict the content next to them. | Can I trust this? | XNU-338 |
| Avaliação asks for a deficit, a protein coefficient, and a fat share. Evolução draws charts without a conclusion. | Am I getting there? | XNU-339 |

The catalog figures were measured on the committed seed files at `c84e3a08`. On 2026-12-24
the public hosted food list was compared with them: the 27 foods exist there with the same
diet marks, and the hosted calories give the same 379 to 851 kcal. The hosted recipes and
menus need a member session and were not read.

## 2. Goals

- Each tab opens with one sentence or one picture that answers one question.
- The plate is the interface: food appears as a plate drawn from its grams, and changing the amount changes the plate.
- Every recipe, menu, and diet ends in an action: eat, plan, or cook.
- A choice shows its effect before the member confirms it, and can be undone.
- The member never has to know a coefficient to set a goal. The exact fields stay available.
- Every capability of section 8 keeps working.

## 3. Non-goals

- Diagnosis, medical advice, or the interpretation of a lab result.
- A change to the formulas of 008, or to the nutrients of a food.
- A model that writes recipes, picks meals, or fills nutrients.
- A streak, a score, a badge, or a message that shames the member for a day.
- The professional's own screens (021), except the preview in FR-070.
- The product color palette, which belongs to XNU-330. This area uses its tokens.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | Signed-in customer | Decide the next meal, the week, and the goal without doing the sums |
| Professional | Approved account with a grant (021) | No new right. The member sees what the grant opens |
| Catalog editor | Maintains the shared catalog | Publish only recipes and menus that pass section 6.4 |

## 5. User scenarios

### Scenario 1: Dinner time

1. The member opens Nutrição and sees the dinner plate, what it uses of the day, and what is left.
2. They drag the plate size. The drawing, the energy, and the macronutrients follow.
3. They choose Comi isto. The diary has the meal, and Desfazer is offered.

### Scenario 2: Trying a diet

1. The member opens Dietas and touches Vegana.
2. The screen marks which foods of today leave the plate and shows a full day scaled to their target, with the protein that is missing.
3. They choose to use it. Only the free meals of the week are filled. The diary does not change.

### Scenario 3: Cooking with what is in the house

1. The member marks the foods they have.
2. Dishes are ordered by how many foods are missing, and each names them.
3. They open one, follow it a step at a time, and log it at the end.

## 6. Functional requirements

### 6.1 The area as a whole

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The area has seven tabs: Agora, Semana, Cozinha, Dietas, Resultado, Minha meta, and Quem vê. The tab of an inner page stays marked. At 375 px every tab is visible without scrolling sideways. | Must |
| FR-071 | A long page of the area is a shell: a strip that stays visible, and tabs that hold one part of the page. The old address opens the first tab. The query `parte` opens the named tab. An unknown `parte` opens the first tab. At 375 px the tabs of the shell do not scroll the page sideways. | Must |
| FR-002 | The current addresses keep working and open the tab that now holds their content, with their query kept. | Must |
| FR-003 | The whole area uses one language: Portuguese. There is no second language and no language switch. | Must |
| FR-004 | A dish, a planned meal, and a logged meal appear as a plate drawn from the foods and grams they hold. A food the member can tell apart keeps its own drawing, on the flat plate and on the plate in 3D. A food without its own drawing uses the drawing of its category. The drawing always has the name in text beside it. | Must |
| FR-005 | An action that writes data confirms what was written and offers Desfazer for six seconds (014/FR-014). An action that fails says what failed and changes nothing on the screen. An undo that was cut short can be tried again. An undo of the plan never replaces what was planned after it. | Must |
| FR-006 | A calculation notice appears once per screen and says only what is true of that screen. | Must |
| FR-007 | A control that is dragged also works by keyboard and by touching, and does not lose the drag while the screen updates. | Must |
| FR-008 | Where a meal is composed or planned, and on a recipe, the screen shows the whole meal: energy, protein, carbohydrate, fat, fiber, vitamins, and minerals, each vitamin and mineral as a part of the member's daily reference (014/FR-030). It follows each change of food or grams. A value that some foods lack says how many foods have it, and is never shown as zero. The cards of a dish show the macronutrients, the glycemic index, and the two vitamins or minerals that cover most of the day. | Must |
| FR-009 | The glycemic index of a meal is an estimate: the mean of the published indices of its foods, weighted by their carbohydrate without fiber. It appears only when foods with a published index hold at least 75% of that carbohydrate, and it says the part covered and names each food that is not covered. A food of unknown fiber is not covered and counts with all its carbohydrate, because an unknown fiber is not zero. Below 5 g of that carbohydrate the screen says that the index does not apply. No label says low or high, and no value is invented (023/FR-003). | Must |

### 6.2 Agora

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-010 | Agora shows the next meal without a record as a plate. A dish planned for that meal comes first. Without one, the dish is the closest fit to the energy left, from the member's recipes and the catalog, limited to the active diet if there is one. It is labeled as a calculation, not advice. | Must |
| FR-011 | A ring around the plate shows the energy of the meals already logged, the energy this plate would add, and what is left. The three macronutrients show the same. A macronutrient that would pass the target says by how many grams. | Must |
| FR-012 | One control changes the plate between half and twice its size (014/FR-042). Comi isto logs the foods with the grams shown. | Must |
| FR-013 | Up to four other dishes that fit are offered, and choosing one replaces the plate. Comi outra coisa opens every way to log of 014/FR-011, plus barcode and photo (021). | Must |
| FR-014 | The day strip shows the six meals and water. Touching a logged meal opens it for editing. Another day up to today can be opened, and the day record of 014/FR-060 is reached from here. | Must |
| FR-016 | The day and each day of the plan show one meal at a time on a plate in 3D, with the ring of FR-011 and the nutrition of FR-008. The first one is the next planned meal, or else the last one eaten. A planned meal is confirmed or replaced beside its plate. An empty day offers to fill the meal of this hour. | Must |

### 6.3 Semana

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-020 | The title says how many meals are free until the end of the week. On a small screen the week opens on today. | Must |
| FR-021 | The member places a dish by dragging it, or by touching the dish and then the space. Each day shows its total against the target. | Must |
| FR-022 | Today shows what was logged, not what was planned, for each meal that already has a record. Its total equals the total of Agora. | Must |
| FR-023 | Preencher o que falta fills only free spaces from today on, avoids repeating a dish on neighboring days when there is another, respects the active diet and the foods to avoid (014/FR-046), and is undone in one action. | Must |
| FR-024 | The shopping list covers today to the end of the week, leaves out meals already logged, groups by aisle, and keeps what was ticked. | Must |

### 6.4 Cozinha and the recipe catalog

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-030 | The member marks the foods they have at home. Dishes are ordered by the number of missing foods, then by time, and each names what is missing. | Must |
| FR-031 | Cozinha keeps the food search, the food sheet, the comparison, own foods, favorites, and own recipes. Recipes load in pages of up to 24. | Must |
| FR-032 | A recipe opens as a shell. The strip holds the plate, the name, the energy, the size, Comi isto, and Pôr no plano. The tabs are the foods, the nutrition of FR-008, and the preparation. The preparation shows one step at a time with its duration. From any step the member can log it or place it in the week. Copying it to their recipes (020/FR-010) and its diet tags stay available. A recipe or a planned meal with a food the member avoids names that food before it is eaten or planned, and stays available (014/AC-046.2). | Must |
| FR-033 | A catalog recipe is published only when a person has reviewed it as a real dish, its steps match its foods, its portion suits its occasion, and no other recipe of the catalog has the same foods in the same proportion. The review happens in the backoffice (037). | Must |
| FR-034 | The minimum energy of a portion is 250 kcal for a meal, 150 kcal for breakfast, and 80 kcal for the other occasions. A recipe below it is not published. When it is a new version of a recipe that members already see, they keep the version they had (037, section 10). | Must |
| FR-035 | A diet tag that fails to save says so and returns to its previous state. | Must |

### 6.5 Dietas

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-040 | Each of the ten diets opens as a shell. The strip stays visible and shows its rule in one or two sentences, which foods of today's diary it leaves out, the scaled day against the target, and the eating window when the diet has one. The tabs hold the full day, Monte o prato when the diet has stored limits, Entenda a dieta, and the recipes. The texts required by section 8 of 020 stay. | Must |
| FR-041 | The full day is scaled to the member's target with one factor for every dish, between half and twice its size. It shows the energy and the macronutrients against the target. Energy between 95% and 105% of the target means the day fits. Outside that range the strip says how many kilocalories are missing or extra. A shortage of protein above 15% is said in grams. Without a target the day is not scaled and the strip asks for the target. | Must |
| FR-042 | A published menu adds up to at least 1,200 kcal before scaling, uses each dish only at an occasion it belongs to, and does not repeat a dish in the day. A menu that fails is not shown. | Must |
| FR-043 | A diet with a numeric limit in 020 shows whether the scaled day respects it. When the catalog lacks the nutrient to decide, such as fiber for the net carbohydrate of Atkins, the screen says that it cannot decide. | Must |
| FR-044 | Activating a diet offers to fill only the free spaces of the week. It names how many planned meals do not belong to the diet and leaves them as they are. It never changes the diary or the target. | Must |
| FR-045 | Intermittent fasting shows the eating window on a clock that the member moves, with the times of the meals. 5:2 stays available. The diary still accepts any time. | Must |
| FR-046 | The tab Entenda a dieta explains the diet with an illustrated plate, the foods that enter and the foods that leave, charts of the catalog numbers of that diet, and one card for each paragraph, with the benefit or the limit already published. The text of a diet is also a game of true or false: one statement for each paragraph, and the paragraph is the answer. Each right answer puts food on a plate. It works by keyboard, nothing is stored, and the whole text stays one touch away, as cards and not as columns of prose. The page does not promise a clinical result and does not diagnose. A diet without statements shows the explanation without the game. | Must |
| FR-047 | Each diet with stored limits offers a game that composes a meal: twelve foods of the catalog meals, some of which the diet leaves out. The game shows the plate and the twelve foods in the same view. Choosing a food updates the plate without another tab. The other parts of the game are Nutrição and Usar. A food it leaves out stays off the plate, and the screen says so, naming the category, or the food when the exclusion is of that food, or that the food has no classification. A complete plate has three foods or more, at least 250 kcal, no more than the energy left today when a meal fits in it, and no more carbohydrate than the limit of the diet. The strip says the first goal that is still missing. Each food card shows the grams and the carbohydrate of the portion. A complete plate can be eaten today, placed in the plan with the names of its foods, or saved as a meal of the member, each with undo. Eating updates the diary and the strip of the diet. Planning does not change the diary. A food the member avoids is never offered: no food is offered before the list of avoided foods is read, and a food marked after it was chosen leaves the plate. | Must |

### 6.6 Resultado

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-050 | The first sentence says how the weight changed in the period and how far the target weight is, when both exist. With fewer than two weights it says what is missing and offers to record it. | Must |
| FR-051 | Moving along the weight line, or choosing a day of the calendar, shows the weight and the energy of that day in every part of the screen. | Must |
| FR-052 | A day without a record is a gap, and today counts only after it ends. Neither enters a mean (014/FR-028). The state of a day is never told by color alone. | Must |
| FR-053 | Measurements are chosen on a body figure or by an equivalent list, with the value and the change since the earlier record. | Must |
| FR-054 | Nutrients, exams, photos, marks, report, and CSV of 014 stay one step away. Exams stay without interpretation. | Must |

### 6.7 Minha meta

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-060 | One control goes from losing to gaining. The plate, the energy, the grams, and the calculated weekly pace change with it before the member saves. | Must |
| FR-061 | The control does not go below the basal metabolic rate of 008/FR-005. The exact fields of 008 stay under Ajuste fino, which also shows the calculation line by line. | Must |
| FR-062 | When an input is missing, the screen asks only for that input, in place, and says what it is used for. | Must |
| FR-063 | A saved goal applies from today and does not change the target recorded for earlier days (014/FR-006). | Must |

### 6.8 Quem vê

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-070 | Beside the switches of the five sections, the member sees what the professional can read now. The invitation, the confirmation, the period, the end of access, and the read history of 021 stay. The page is a shell in Portuguese, with the preview in the strip. | Must |

### Acceptance criteria

- **AC-001.1** — Given a 375 px screen, when any page of the area opens, then the seven tabs are visible, exactly one is marked, and the page does not scroll sideways.
- **AC-002.1** — Given each address of section 8, when it is opened, then the page answers with the content that address had, inside the new tab.
- **AC-003.1** — Given the seven tabs and a recipe, when they are read, then no interface text is in a second language.
- **AC-004.1** — Given a dish, when its size doubles, then the drawn foods grow and the name and grams are present as text.
- **AC-004.2** — Given watermelon, a fig, or a scoop of whey, when the plate is drawn, then each keeps its own drawing and does not borrow the drawing of another food.
- **AC-005.1** — Given a logged plate, when Desfazer is chosen within six seconds, then the diary no longer has those entries.
- **AC-005.2** — Given that the server refuses a write, when the member acts, then the screen says so and shows the state stored in the server.
- **AC-006.1** — Given any tab, when it opens, then it has one notice and no statement on the screen contradicts it.
- **AC-007.1** — Given each slider, when it is dragged from one end to the other in one movement, then the final value is the end value. The same end is reached with the keyboard.
- **AC-008.1** — Given foods in the plan dialog or in the logger, when a food or its grams change, then the energy, the macronutrients, and each vitamin and mineral of the whole meal follow, and a value that a food lacks says so.
- **AC-005.3** — Given an undo of several entries that the server stops halfway, when the member tries again, then the diary has none of those entries.
- **AC-005.4** — Given a meal planned on one device and changed on another, when the first one chooses Desfazer, then the change stays and the screen says that the plan changed.
- **AC-005.5** — Given meals copied from another day, when Desfazer is chosen, then only the copied entries leave the diary.
- **AC-009.1** — Given foods whose published indices cover at least 75% of the carbohydrate, when the meal is shown, then the estimate, its coverage, and the foods without an index are shown. Given less, then there is no number and the missing foods are named.
- **AC-009.2** — Given a food with carbohydrate and unknown fiber, when the meal is shown, then that food is named and its fiber is not taken as zero, in a meal and in a recipe. The fiber of the meal says how many foods have the value.
- **AC-010.1** — Given a dish planned for dinner and no dinner logged, when Agora opens after lunch was logged, then that dish is on the plate.
- **AC-010.2** — Given an active diet, when Agora offers dishes, then each one belongs to that diet.
- **AC-010.3** — Given every meal logged, when Agora opens, then it says the day is closed and offers tomorrow.
- **AC-011.1** — Given a plate that passes the carbohydrate target by 6 g, when it is shown, then the screen says that it passes by 6 g.
- **AC-012.1** — Given a plate at 150%, when Comi isto is chosen, then the diary has each food with 1.5 times its grams and the current nutrients.
- **AC-013.1** — Given Comi outra coisa, when it opens, then recent foods, favorites, saved meals, own foods, catalog, barcode, and photo can each be reached.
- **AC-014.1** — Given a past day, when it is opened from Agora, then its meals can be logged, edited, and deleted.
- **AC-016.1** — Given a planned meal and a logged one, when the day opens, then the planned meal is on the plate with its nutrition, confirming it writes the diary, and the other meal can be put on the plate.
- **AC-020.1** — Given a 375 px screen on a Thursday, when Semana opens, then Thursday is the first visible day.
- **AC-021.1** — Given a dish and a free space, when the member uses only the keyboard, then the dish is placed there and the total of the day changes.
- **AC-022.1** — Given three meals logged today, when Agora and Semana open, then both show the same energy for today.
- **AC-023.1** — Given a week with planned, free, and past spaces, when Preencher o que falta is chosen, then only the free spaces from today on change, and Desfazer restores the week.
- **AC-023.2** — Given a food marked to avoid, when the week is filled, then no dish placed contains it.
- **AC-024.1** — Given a planned lunch that was logged, when the shopping list opens, then the foods of that lunch are not in it.
- **AC-030.1** — Given the member marks the last missing food of a dish, when the list updates, then that dish says that nothing is missing and comes first.
- **AC-031.1** — Given the seeded catalog, when recipes open, then at most 24 are drawn until the member asks for more.
- **AC-032.1** — Given the last step of a recipe, when Comi isto is chosen, then the diary has the recipe with the size shown.
- **AC-032.2** — Given a food marked to avoid, when a recipe or a planned meal that has it opens, then that food is named, and the meal can still be planned and eaten.
- **AC-033.1** — Given the committed catalog, when it is checked, then no two recipes have the same foods in the same proportion and each one records who reviewed it.
- **AC-034.1** — Given a recipe below the minimum of its occasion, when the seed runs, then it is not published and the run names it. When members already see an earlier version of it, they keep that version (037, section 10).
- **AC-035.1** — Given that saving a tag fails, when the member taps it, then the tag returns to its previous state and the screen says so.
- **AC-040.1** — Given chicken in today's diary, when Vegana opens, then chicken is marked as leaving the plate in text and not only by color.
- **AC-040.2** — Given an empty diary, when a diet opens, then that part says there is nothing logged today, and the full day is still shown.
- **AC-041.1** — Given a target of 1,605 kcal, when a diet opens, then the day adds up to between 95% and 105% of it, or says that it does not reach it.
- **AC-042.1** — Given the committed catalog, when it is checked, then every published menu passes FR-042.
- **AC-043.1** — Given Cetogênica, when the scaled day is shown, then the screen says whether its carbohydrate is at most 50 g. Given Atkins without fiber data, then the screen says that net carbohydrate cannot be calculated.
- **AC-044.1** — Given planned meals and a logged day, when a diet is activated and the week is filled, then neither the planned meals nor the diary changed.
- **AC-044.2** — Given planned meals that do not belong to the diet, when the diet is activated, then the screen names how many of those meals stay as they are.
- **AC-045.1** — Given 16/8, when the window is moved to start at 10, then every meal time shown is between 10 and 18.
- **AC-046.1** — Given a diet, when Entenda a dieta opens, then that tab is marked and `parte=texto` opens it. When each statement is answered with the keyboard alone, then its paragraph appears, the score counts the right answers, and the game can start again. The whole text can be read without playing.
- **AC-046.3** — Given the whole text open, then each paragraph is on its own card, with the statement as the title when the game has one, marked Verdade or Mito, and not in columns of prose.
- **AC-046.4** — Given Cetogênica on Entenda a dieta, then the summary, the illustrated plate, the chart of macros with its table, and the carbohydrate ceiling of the portion are visible without opening the whole text. Given Detox, then the sentence of the weak evidence is visible in the first block. Given 375 px, then the page does not scroll sideways.
- **AC-047.1** — Given Vegana, when a food it leaves out is chosen, then it does not enter the plate and the screen says why. When the goals are met, then the plate is saved in the plan with the grams shown.
- **AC-047.2** — Given a food marked to avoid, when any round is drawn, then that food is not offered.
- **AC-047.3** — Given a food on the plate, when it is marked to avoid on another device, then the plate is not saved and that food leaves it. Given that the avoided foods do not open, then no food is offered and the member can try again. This also holds when the member comes back to the page and a list from the earlier visit is still in memory.
- **AC-047.4** — Given a complete plate, when Comi isto is chosen, then the diary and Agora hold the foods with the grams shown, and Desfazer removes them.
- **AC-047.5** — Given a complete plate placed on today's dinner, when Agora, Semana, and the shopping list open, then the meal is there with the names of its foods, and Comi este prato writes the diary.
- **AC-047.6** — Given a complete plate saved as a meal, when Cozinha opens on Receitas, then the meal is there with the same grams and can be planned again.
- **AC-047.7** — Given a plate that is not complete, when the game is shown, then the strip says the first goal that is missing, each food card shows the carbohydrate of the portion, and a refused food says why.
- **AC-047.8** — Given Monte o prato, when the Prato tab opens, then the plate, the goals, and the twelve foods are visible together, and there is no Alimentos tab. When an allowed food is chosen, then it enters the plate and its amount appears without changing tab. Given `jogo=alimentos`, then the same view opens. Given 375 px, then the page does not scroll sideways.
- **AC-071.1** — Given each shell of section 8, when the old address opens, then the first tab is shown, and when `parte` names a tab, then that tab is shown.
- **AC-071.2** — Given a 375 px screen, when a shell opens, then its tabs do not scroll the page sideways and the seven tabs of the area stay visible.
- **AC-050.1** — Given weights of 65.6 and 63.9 kg and a target weight of 62 kg, when Resultado opens, then it says that the weight fell 1.7 kg and that 1.9 kg remain.
- **AC-050.2** — Given one weight, when Resultado opens, then it states no change and offers to record another.
- **AC-051.1** — Given a day chosen in the calendar, when it is chosen, then the weight line shows the same day.
- **AC-052.1** — Given today with one meal logged, when the mean of the period is shown, then today is not part of it.
- **AC-053.1** — Given two waist records, when the waist is chosen by keyboard, then the value and the change are shown.
- **AC-054.1** — Given Resultado, when it opens, then nutrients, exams, photos, marks, report, and CSV are each reached in one step.
- **AC-060.1** — Given the goal control, when it moves, then the energy, the grams, and the pace change, and the stored goal does not change until the member saves.
- **AC-061.1** — Given a basal rate of 1,358 kcal, when the control is at its lowest end, then the energy is not below 1,358 kcal.
- **AC-062.1** — Given a member without height, when Minha meta opens, then height is the only field asked, with its reason.
- **AC-063.1** — Given a goal saved today, when yesterday is opened, then yesterday shows its earlier target.
- **AC-070.1** — Given an access in force, when the member closes Corpo, then the preview shows it closed and the next read of that section by the professional is refused.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | WCAG 2.1 AA, keyboard alone, 375 px, 200% zoom, and reduced motion (014/NFR-002). Each drawing and chart has a text equivalent. | Automated check and browser review of the seven tabs |
| NFR-002 | A drag answers without waiting for the server. | The value on the screen follows the control with the network delayed by 2 seconds |
| NFR-003 | Every acceptance criterion is proven through the real screen, API, and Postgres. The checks of the committed catalog (AC-033.1, AC-034.1, AC-042.1) run on the files and on the seeded database. | End-to-end suite |
| NFR-004 | Runtime code holds no example dish, person, or value from the prototype. | Review and search |
| NFR-005 | The colors come from the shared tokens, so the area follows the theme of XNU-330. | No color literal in the screens of the area, except in food drawings |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Plate | The picture of a dish or a meal, drawn from its foods and grams. It is not stored. |
| Dish | A catalog recipe or a recipe of the member, at a chosen size. |
| What I have | The set of foods the member marked as being at home. New record, one set per account. |
| Free space | A meal of the week, from today on, with no plan and no record. |
| Diet day | The six dishes of one kind of day, scaled by one factor to the member's target, with the limit of the diet and the foods of today that leave. |
| Shell | A page with a strip that stays visible and tabs that hold one part. |

**Addresses kept, and where they open**

| Address | Tab |
| --- | --- |
| `/nutricao`, `/nutricao?dia=` | Agora |
| `/nutricao/plano`, `/nutricao/plano?dia=` | Semana |
| `/nutricao/alimentos`, `/nutricao/receitas/:id` | Cozinha |
| `/nutricao/dietas`, `/nutricao/dietas/:slug` | Dietas |
| `/nutricao/evolucao`, with `dias` and `parte`; `/nutricao/medidas`; `/nutricao/avaliacao?parte=medidas` | Resultado |
| `/nutricao/avaliacao`, `/nutricao/avaliacao?parte=ficha`, `/nutricao/meta`, `/nutricao/ajustes` | Minha meta |
| `/nutricao/acessos` | Quem vê |

**Capabilities kept.** Own foods, favorites, saved meals, copy of a meal or a day, household
measures, water goal, day record, reminders, foods to avoid, food comparison, plan
adherence, assessment and history, circumferences and skinfolds, every body-fat formula,
photos, exams, marks, report, CSV, barcode, meal photo, training-day shortcuts (020/FR-012),
the diet suggestion (020/FR-008), and professional access. The plan maps each one to its
new place and to the existing test that proves it. A capability with no place blocks the release.

## 9. Health data and privacy

- **Data involved:** the records of 008, 014, 020, and 021, plus the new set of foods at home.
- **Who can see it:** only the member. The foods at home are not part of any section a professional can read.
- **Retention and deletion:** the foods at home enter the export and the deletion of 008/FR-015. No value of this area enters a log, browser storage, or the service-worker cache.
- **Use of the diary by Dietas:** FR-040 compares today's diary with the diet the member opened, on the member's own screen. The suggestion of 020/FR-008 still does not read the diary.

**What this spec changes in other specs**

| Spec | Today | With this spec |
| --- | --- | --- |
| 020/FR-003, AC-003.1 | 30 recipes for each diet | Still 30 for each diet. Each one also passes FR-033 and FR-034. Until a diet has its 30, it lists the reviewed recipes it has. |
| 020/FR-006 | A menu names six recipes, with no total | A menu also passes FR-042 and is scaled by FR-041. |
| 020/FR-002 | Each diet has its own page of text | The same content is in the Dietas tab, and each diet keeps its address. |
| 020/FR-002 | The page shows the text open | The text opens on request, below the game of FR-046. |
| 020/FR-010 | The action is named Usar esta receita | The action is named Copiar para as minhas receitas, because the recipe can now also be eaten or planned from its page. |
| 020/FR-002, 008/FR-017 | One notice text on every nutrition screen | Each screen keeps one notice, and it says only what is true of the values on that screen (FR-006). |
| 014, presentation | Hoje, Evolução, Avaliação, Plano, Alimentos | The tabs of FR-001. The calculations and records stay. |
| Decision 0027 | The product is in English only | Nutrição is an exception, in Portuguese. Decision 0043 records it. |

## 10. Edge cases and errors

- No profile, weight, or target: Agora shows the plate and its energy without a ring, and asks for the one missing input.
- The energy left is zero or negative: the screen says by how much the day passed and does not suggest skipping a meal.
- No dish fits the diet and the foods to avoid: the space stays free and the screen says why.
- A planned dish has a food that left the catalog: the plate stays readable, and logging names the food that was skipped.
- A diet cannot reach the target within half and twice the size: the day says how much is missing.
- The local day changes while the page is open: the next action uses the new day and says so.
- Two devices change the same space: the last write wins, and the other screen shows it on its next read.
- No target: the diet day is shown without scaling, and the strip asks for the target.
- A menu in review, or a 5:2 day of lower energy: the strip and the day tab say so, and the menu is not shown.
- A food marked to avoid after the plate was composed leaves the plate, and a write is refused.
- The name of a composed plate longer than 200 characters is cut at that limit.
- Two writes of the same space: the second sees the changed plan and does not erase the undo of the first (AC-005.4).
- Without WebGL the flat drawing stays.
- An unknown `parte` or `jogo` opens the first tab. `jogo=alimentos` opens Prato.
- A nutrient unknown on every meal recipe is a gap on the chart of Entenda a dieta, not zero.

## 11. Open questions

None. The owner approved each default below on 2026-12-24. A different choice is a reversal
of the default and changes this spec first.

| Point | Default | Reason |
| --- | --- | --- |
| Language | Portuguese in the whole area | Most of it is already in Portuguese, and mixing is the finding of XNU-337 |
| Recipes for each diet | 30, reviewed, with no repeated combination | The owner reversed the earlier default of 12 on 2026-12-24 |
| Menus until the new catalog is ready | Hidden, with the diet text kept | A 379 kcal day must not look like a recommendation (XNU-333) |
| Lowest menu before scaling | 1,200 kcal | Keeps the scale inside half and twice the size |
| Lowest point of the goal control | Basal metabolic rate | The exact fields stay for a goal set with a professional |
| Scale of the diet day | One factor for every dish: target energy divided by the energy of the day, kept between 0.5 and 2 | FR-041 asks for each dish between half and twice |
| Day without a target | Factor 1, and the day is still shown | The member still needs to see the dishes |
| Energy that fits | Between 95% and 105% of the target | AC-041.1 |
| Protein shortage | Below 85% of the protein target, said in grams | FR-041 |
| Food below 0.001 g after scaling | The dish does not enter | The earlier plan of this spec |
| Cetogênica day | Carbohydrate of the scaled day at most 50 g. The 10 g ceiling of the game is of one portion | AC-043.1 |
| Low carb day | Carbohydrate of the scaled day at most 40 g, the portion ceiling of that diet, said as the ceiling of the page | The stored limits |
| Atkins | Net carbohydrate is carbohydrate minus fiber. Missing fiber: the screen says it cannot decide. With fiber: the phase stored on the dish, or 30 g when the day has no phase | AC-043.1 |
| DASH | Sodium of the day at most the stored `maxSodium` of each portion, summed. Missing sodium: the screen says the data is missing | FR-043 |
| Diet without a numeric ceiling | The strip invents no limit | FR-043 |
| Eating window | Whole hour from 0 to 16, 12 by default | Keeps the current 12:00 to 20:00 |
| Name of a composed plate | The names of its foods, joined by a comma, cut at 200 characters | The plan already accepts a dish named without a recipe |
| Shell tabs | Agora: plate, meals, day. Semana: week, day, shopping. Diet: day, plate, understand (`parte=texto`, label Entenda a dieta), recipes. Recipe: foods, nutrition, preparation. Cozinha recipes: own, catalog. Quem vê: access, invitation, reads. Resultado keeps its current tabs and the rail becomes the Marks tab below `xl` | FR-071 |
| Plate game tabs | Plate with the twelve foods, nutrition, use. `jogo=alimentos` opens the plate | FR-047 |
| Understand charts | Means of the meal recipes, the portion ceiling when it exists, and the energy of the menus when the day passes FR-042. A missing nutrient is a gap | FR-046 |

**Delivery order.** (1) Hide the menus that fail and measure the hosted catalog. (2) Actions
on the recipe, navigation, language, and notices. (3) New recipes and menus. (4) Agora and
Semana. (5) Cozinha and Dietas. (6) Resultado, Minha meta, and Quem vê. Each step is
released with its own end-to-end tests. Step 4 starts after XNU-330 lands, because both
change the nutrition chart and the shell. `access.tsx` waits for XNU-327.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-24 | Created, In Review, with the interactive prototype | Claude Code for Eduardo Almeida |
| 2026-12-24 | Approved by the owner with the defaults of section 11. Decision 0043 records the language. | Claude Code for Eduardo Almeida |
| 2026-12-24 | The owner reversed one default: each diet keeps 30 recipes, and not a minimum of 12. The review and the ban on repeated combinations stay. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Implementing. D1 written: a menu day below 1,200 kcal, or with a dish of unknown energy, is not returned, and the diet page says it is in review. | Claude Code for Eduardo Almeida |
| 2026-12-24 | D2 written: undo and refused writes in one place, eat and plan from a recipe page, recipes in pages of 24, diet tags that return when they are not saved, the tab of an inner page, Portuguese, and one notice for each screen. Section 9 names the amended wording of 020 and 008. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Visual review by the owner, 30 out of 100. The plate of FR-004 came forward to the recipe, the catalog, and the diets, and recipes with the same foods share a card. `tasks.md` lists each finding with its mitigation. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Visual audit of the whole area asked by the owner. Findings, fixes, and the task that closes each open one are in `audit.md`. No requirement changed. | Claude Code for Eduardo Almeida |
| 2026-12-25 | D3 written up to the review: the rules of the catalog, retirement, an importer that writes all or nothing, and a draft of 95 recipes with 30 for each diet. The draft is not published until a person reviews it (T-024). No requirement changed. | Claude Code for Eduardo Almeida |
| 2026-12-25 | The owner approved the 95 recipes: 25 one by one, and 70 together with the decision to read them later. Each recipe says which. This reverses, for those 70, the review before publication of FR-033. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Menus of the ten diets written from the approved recipes (T-025). Every day passes FR-042. No requirement changed. | Claude Code for Eduardo Almeida |
| 2026-12-25 | The owner asked for the nutrition of the whole meal, more informative cards, a game in place of the long diet text, and the 3D of the public site: FR-008, FR-009, FR-046, and decision 0050. | Claude Code for Eduardo Almeida |
| 2026-12-25 | The owner chose the next two pieces: the plate in 3D on the day and on the plan (FR-016), and the game that composes a meal (FR-047). FR-010 keeps the suggestion of a dish that fits, which this does not deliver. | Claude Code for Eduardo Almeida |
| 2026-12-25 | FR-003 now matches decision 0043: the area is Portuguese, with no second language. AC-044.2 names the planned meals that stay when a diet is activated. | Cursor for Eduardo Almeida |
| 2026-12-25 | AC-043.1 now matches FR-043: the screen says whether the scaled Cetogênica day respects the 50 g carbohydrate ceiling. | Cursor for Eduardo Almeida |
| 2026-12-26 | The review of pull request 324 found four gaps, closed here: the game waits for the avoided foods (AC-047.3), an unknown fiber is not zero (AC-009.2), an undo can be tried again (AC-005.3), and it never erases a later change of the plan (AC-005.4). | Claude Code for Eduardo Almeida |
| 2026-12-26 | The author reviewed the whole branch at the request of the owner. A dish with a food to avoid says so (AC-032.2), copying a day can be undone (AC-005.5), the fiber says how many foods have it, and pear, honey, seeds, and milk have their own drawing. | Claude Code for Eduardo Almeida |
| 2026-12-26 | The second review of pull request 324 found that the game offered foods from a list kept in memory. It now waits for a list read in the current visit (AC-047.3). | Claude Code for Eduardo Almeida |
| 2026-12-26 | D4 written: Agora opens on the meal that comes next, with its size and its effect on the day, and Semana opens on today, takes a dish by drag, touch, or keyboard, and fills the free spaces. The defaults chosen are in `plan.md`. No requirement changed. | Claude Code for Eduardo Almeida |
| 2026-12-26 | Amended by spec 037, approved by the owner: the review of FR-033 happens in the backoffice, and the standalone page of T-024 is no longer used. | Claude Code for Eduardo Almeida |
| 2026-12-26 | The plan of FR-040 reads the reviewed fit of each food (023/FR-004), the same data as the public list. No requirement changes. | Claude Code for Eduardo Almeida |
| 2026-12-27 | Amended by spec 037, section 10: when a new version of a published recipe falls below the minimum energy, the new version is not published and members keep the one they had (FR-034, AC-034.1). The changelog of 037 has the question that the owner was asked and the answer. | Claude Code for Eduardo Almeida |
| 2026-12-27 | Cozinha of D5 written (T-040, T-041): the foods at home, the dishes in the order they can be cooked, and the undo of an own food, a food measure, and a food to avoid. The page keeps the name Alimentos until T-060. No requirement changed. | Claude Code for Eduardo Almeida |
| 2026-12-27 | The owner confirmed the complete plan for a living plate, the diet day, and shells with tabs, and asked to implement it. FR-032, FR-040, FR-041, FR-047, and FR-070 change. FR-071, AC-047.4 to AC-047.7, AC-071.1, and AC-071.2 are added. The defaults of the diet day and of the shells are in section 11. | Cursor for Eduardo Almeida |
| 2026-12-27 | The owner asked to join Prato and Alimentos, to rename Texto to Entenda a dieta, and to explain the diet with illustrations and charts of the catalog. FR-040, FR-046, and FR-047 change. AC-046.3, AC-046.4, and AC-047.8 are added. | Cursor for Eduardo Almeida |
| 2026-12-27 | The owner passed XNU-464 from Cursor to Claude Code, to deliver D5 in one pull request. Dietas is written up to T-046, with T-049, T-055, T-063, T-064, and T-065. AC-046.3 now says that a myth is marked as one. The findings of the review are in `tasks.md`. | Claude Code for Eduardo Almeida |
| 2026-12-27 | D6 written: Resultado opens with the change in weight and follows one day, Minha meta is one control with a live preview, and Quem vê offers the invitation when nobody reads. The defaults are in `plan.md`. No requirement changed. | Claude Code for Eduardo Almeida |
| 2026-12-27 | The seven tabs have their final names, every address of section 8 opens in its tab with its query, and a lint rule keeps example data and color literals out of the area (T-060, T-062). The review of T-061 with a screen reader is open. No requirement changed. | Claude Code for Eduardo Almeida |
| 2026-12-27 | FR-004: a food the member can tell apart keeps its own drawing on the flat plate and on the plate in 3D. The rebase onto `dev` had left the flat plate on the older set of shapes, so watermelon, fig, and a scoop borrowed another food. | Grok for Eduardo Almeida |
| 2026-12-30 | XNU-439: the six seconds of Desfazer are six seconds of answered page time. A page held by the first software-rendered 3D drawing no longer loses the notice nor sends the deferred write early (AC-005.1, `e2e/nutrition-undo-held-page.spec.ts`). | Kimi |

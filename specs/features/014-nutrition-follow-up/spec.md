# Spec 014: Nutrition follow-up

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-17
- **Last updated:** 2026-12-25
- **Related:** [008 Nutrition](../008-nutrition/spec.md), [009 Interface experience](../009-interface-experience/spec.md), [011 Customer area audit](../011-customer-area-audit/spec.md), [012 Coming-soon modules](../012-coming-soon-modules/spec.md), [020 Diet recipes](../020-diet-recipes/spec.md), XNU-184, XNU-219

## 1. Problem

The customer nutrition area is a flat list of the foods of today. It has no meals, no other
days, and no comparison with the daily target, which is on another screen. The member cannot
plan, cannot see how they evolve, and cannot take a report to an appointment. The owner asked
for a complete follow-up on 2026-12-17.

The audit also found wrong data on screen. Vitamins and minerals are labelled in grams while
the stored values are milligrams or micrograms. A weight saved in Progresso does not reach the
target. A food that left the catalog loses its name in the history.

## 2. Goals

- The member logs a whole meal in one step, on any day up to today.
- The member sees what the day has against its target without leaving the screen.
- The member follows body, target, diet quality, and lab results on one timeline.
- The member assesses themselves, plans the week, and knows how much of the plan they followed.
- Every number on screen has its correct unit and says where it comes from.

## 3. Non-goals

- Professional access, barcodes, and meal photos. They belong to [spec 021](../021-nutrition-access-barcode-photo/spec.md).
- Diagnosis. No screen diagnoses or interprets a lab result. Spec 020 may describe a diet, filter recipes by a diet the member chose, and suggest a diet from the stored goal and the presence of a training plan. Spec 025 may show that diet as a prescription suggestion. The suggestion is not a diagnosis, is not accepted until the member accepts, and does not rewrite the diary.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | A person with an account | Log, plan, and follow their own nutrition |
| Group owner | Owns the group | Reads a member's diary only while the share flag of 007/FR-011 is on |

## 5. User scenarios

### Scenario 1: A forgotten lunch

1. The member opens yesterday and chooses Almoço.
2. They pick rice, beans, and chicken, set each portion, and see how the day will look.
3. They save the three foods in one step.

### Scenario 2: The usual breakfast

1. The member opens Café da manhã and repeats yesterday's.
2. They change one portion and save the meal under a name for the next time.

### Scenario 3: Ninety days

1. The member opens Evolução for the last 90 days and compares it with the 90 days before.
2. They choose a day on the timeline and see the weight, the intake, and the photo of that day.
3. They print the report for an appointment.

## 6. Functional requirements

### Delivery 1, day

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A diary entry may belong to one of six meals: breakfast, morning snack, lunch, afternoon snack, dinner, and supper. It may hold the local time it was eaten. An entry with no meal, such as the ones written before this spec, is shown under "Sem refeição" and the member can move it to a meal. | Must |
| FR-002 | The member logs one to thirty foods into one meal in one step. Either every food is saved or none is. | Must |
| FR-003 | The member opens, logs, edits, and deletes on any local day up to today. A future day is refused. | Must |
| FR-004 | A diary entry keeps the name the food had when it was logged. A food that later leaves the catalog, or an own food that is deleted, keeps that name in the diary. | Must |
| FR-005 | The day screen shows, together, the consumed energy and macronutrients, the target of that day, and what is left or what exceeds it. Choosing a macronutrient on the plate lists the foods that supplied it, from largest to smallest. | Must |
| FR-006 | The target is recorded with the day it starts to apply: when the nutrition day of today is read and when nutrition settings are saved, if the computed target differs from the latest recorded one. The target of a day is the latest one recorded up to that day. A day before the first recorded target has no target, and the screen says so. A past target is never recomputed. | Must |
| FR-007 | The weight the target and the body-fat formulas use is the latest record up to the day among training (007/FR-007) and progress (012/FR-010). On the same day the one saved last wins. The screen names the day and where it was recorded. The profile weight is still not a source. | Must |
| FR-008 | Each nutrient has one unit. Energy is in kilocalories. Macronutrients, fiber, and amino acids are in grams. Vitamins A, D, K, B9, and B12 and selenium are in micrograms. The other vitamins and minerals are in milligrams. Collagen is not shown to the member, because the unit of its stored values is not proven. | Must |
| FR-009 | The member copies a meal, or the whole day, from another day into the open day. The copy uses the current values of each food. A food that can no longer be logged is skipped and named. | Must |
| FR-010 | The member saves the foods of a meal under a name, loads that saved meal when logging, and deletes it. Deleting a saved meal does not change the diary. | Must |
| FR-011 | When logging, the member chooses from the foods they logged most recently, their favorites, their saved meals, their own foods, and the catalog by category. The search ignores accents and case. | Must |
| FR-012 | The member creates, edits, and deletes their own foods from a label: name, optional brand, label portion in grams, and the nutrients of that portion. Energy, protein, carbohydrate, and fat are required; fiber, sodium, and calcium are optional. The stored values are per 100 g. An own food is private to the account and never enters the shared catalog. | Must |
| FR-013 | The member records water in millilitres on the open day, removes the last record of that day, and sets their own daily water goal from 250 to 10,000 ml. With no goal the screen shows only the total. The product does not suggest an amount. | Must |
| FR-014 | Deleting a diary entry can be undone for six seconds. After that the entry is gone. | Must |
| FR-015 | Own foods, favorites, saved meals, water, goals, and recorded targets belong to one account. Only that account reads or writes them. The export and the deletion of 008/FR-015 include them. Nothing from them enters an application log or browser storage. | Must |

### Delivery 1, evolution

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-020 | Evolução shows 7, 30, 90, or 365 days, or a chosen range of up to 365 days, and can compare it with the range of the same length just before. | Must |
| FR-021 | One timeline carries weight, the seven-day mean of the recorded weights, the optional target weight, and the marks. Choosing a day by pointer, touch, or keyboard shows that day in every part of the screen and links to its diary. | Must |
| FR-022 | Corpo shows circumferences, skinfolds, one body-fat line per formula, and the progress photos of 012/FR-011 side by side by angle, each with its day and weight. | Must |
| FR-023 | Meta shows energy, protein, carbohydrate, fat, and water per day and per week against the target of each day, a calendar of logged days, and the mean per weekday and per meal. A day is inside the range when energy is between 90% and 110% of its target. Today stays open and is not compared until it ends. | Must |
| FR-024 | Qualidade shows vitamins and minerals against a published reference for the member's sex and age, names the source, and says how many of the logged foods had the value. A catalog food whose calcium, phosphorus, potassium, and sodium are all zero counts as having no value for those four. A nutrient known for less than half of the logged foods is not compared. Vitamin A stays out of Evolução while the catalog mixes micrograms and international units (XNU-187). It also shows how many different foods and groups were eaten and which foods supply each nutrient most. | Must |
| FR-025 | Exames shows the values of 012/FR-020 by analyte on the same timeline, with value, unit, and day. Different units are different series. There is no reference range, risk color, or interpretation. | Must |
| FR-026 | A target change, a lab result, a photo, and reaching the target weight are marks. The member writes and deletes their own marks, up to 200 characters. | Must |
| FR-027 | The observed expenditure is shown only when the range has at least 14 logged days and weights at least 14 days apart. It is the mean intake minus 7,700 kcal for each kilogram gained per day, and it is labeled as a calculation. | Must |
| FR-028 | A day with no entry is a gap. It is never a zero and never enters a mean. | Must |
| FR-029 | The member prints the range as a report and downloads it as CSV. | Must |

### Delivery 2, assessment and plan

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-040 | Avaliação holds the member's history, restrictions, allergies, routine, and goal, the target with a live preview before saving, and measurements guided by method. When an input is missing, the same screen asks for it, including the weight of the day. | Must |
| FR-041 | The member plans a week by meal, copies a day, and compares each planned day with the target. | Must |
| FR-042 | Adjusting portions to the target changes only the grams of the foods the member chose, between half and twice their grams, shows the result before saving, and is labeled as a calculation. | Must |
| FR-043 | A planned meal appears on its day and is logged as eaten or replaced. Adherence is the number of planned meals logged as eaten over the number planned in past days. | Must |
| FR-044 | The shopping list sums the grams of the planned foods of the week and keeps what was ticked. | Must |
| FR-045 | A recipe is a saved meal with a yield in portions and is logged by portion. | Must |
| FR-046 | Alimentos shows the full sheet of a food, compares up to four foods per 100 g or per portion, and marks foods to avoid. The screen says that the catalog has no allergen data. | Must |
| FR-047 | A household measure turns a spoon, cup, slice, or unit into grams. A measure of the product needs a published source. The member can store their own measure for a food. | Must |
| FR-048 | The assessment, foods to avoid, own measures, recipes, the plan, and the shopping list belong to one account. Only that account reads or writes them, and the free texts of the assessment are sealed. The export and the deletion of 008/FR-015 include them. Nothing from them enters an application log or browser storage. | Must |

### Delivery 3, routine

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-060 | The member records how any day up to today went: hunger, energy, and digestion from 1 to 5, the hours of sleep, and a note of up to 500 characters. Every answer is optional. There is one record for each day, and emptying every answer removes it. Evolução shows it on the chosen day and the printed report lists the ones of the range. The product does not interpret it. | Must |
| FR-061 | Meal and water reminders are off by default, each with its own switch, and independent of the dose alerts of 001/FR-047. The member sets a time for each meal they want, and for water a start, an end, and an interval. A reminder goes to the devices of the account at its local time, once, and is dropped when it could not be sent within 30 minutes. A meal that already has an entry that day sends none. The message never names a food, an amount, or a person. | Must |
| FR-062 | The records of the day and the reminder choices belong to one account. The answers are sealed. The export and the deletion of 008/FR-015 include both. The reminder job reads only which meals have an entry, never a food. | Must |

### Acceptance criteria

- **AC-001.1** — Given the day screen, when the member logs into Almoço at 12:40, then the entry is listed under Almoço with 12:40.
- **AC-001.2** — Given an entry with no meal, when the member moves it to Jantar, then it is listed under Jantar and no longer under Sem refeição.
- **AC-002.1** — Given three foods chosen for lunch, when the member saves, then the three entries exist in that meal and the day total grows by their sum.
- **AC-002.2** — Given two valid foods and one that cannot be logged, when they are sent together, then the request is refused and no entry exists.
- **AC-003.1** — Given yesterday open, when the member logs a lunch, then the entry belongs to yesterday and today does not change.
- **AC-003.2** — Given tomorrow's day, when an entry is sent, then it is refused.
- **AC-004.1** — Given a logged food, when an operator retires it, then the diary still shows its name.
- **AC-005.1** — Given a target of 2,136 kcal and 1,240 kcal logged, when the day opens, then the screen shows both and 896 kcal left.
- **AC-005.2** — Given two foods with protein, when the member chooses Proteína on the plate, then both are listed with their grams, the larger first.
- **AC-006.1** — Given a recorded target, when the member changes the goal today, then yesterday keeps its target and today shows the new one.
- **AC-006.2** — Given a day before the first recorded target, when it opens, then no target number is shown and the screen says there is none for that day.
- **AC-007.1** — Given a training weight of 80 kg three days ago and a progress weight of 78 kg yesterday, when the day opens, then the target uses 78 kg and names yesterday and Progresso.
- **AC-008.1** — Given a food with 70 of sodium and 835 of vitamin A per 100 g, when 100 g are logged and the detail opens, then it shows 70 mg of sodium and 835 µg of vitamin A.
- **AC-008.2** — Given a food with collagen, when its detail opens, then collagen is absent.
- **AC-009.1** — Given yesterday's breakfast with two foods, when the member repeats it today, then today has both with the same grams.
- **AC-009.2** — Given that one of them was retired, when the member repeats it, then the other is logged and the screen names the one that was skipped.
- **AC-010.1** — Given a meal with two foods, when the member saves it under a name and loads it on another day, then both foods are ready with their grams.
- **AC-011.1** — Given the food Açaí, when the member searches "acai", then it is found.
- **AC-011.2** — Given a food marked as favorite, when the member opens the logger again, then it is under Favoritos.
- **AC-012.1** — Given a label of 120 kcal and 24 g of protein in 30 g, when the member saves the own food and logs 60 g, then the entry has 240 kcal and 48 g of protein.
- **AC-012.2** — Given an own food of member A, when member B searches for it or sends its id, then it is not found.
- **AC-013.1** — Given a water goal of 2,000 ml, when the member adds 300 ml twice, then the screen shows 600 of 2,000 ml; when they remove the last one, then it shows 300.
- **AC-013.2** — Given no goal, when water is recorded, then the total is shown and no goal is suggested.
- **AC-014.1** — Given an entry just deleted, when the member chooses Desfazer, then the entry is still in the diary after a reload.
- **AC-014.2** — Given an entry just deleted, when the six seconds pass, then it is gone after a reload.
- **AC-015.1** — Given rows of every kind in FR-015, when the member exports, then each kind is in the file; when they delete their nutrition data, then none remains.
- **AC-020.1** — Given 60 logged days, when the member chooses 30 days with comparison, then both means are shown and each equals the mean of the logged days of its own range.
- **AC-021.1** — Given the timeline in focus, when the member presses the left arrow, then the previous day is chosen and every part shows that day.
- **AC-022.1** — Given two front photos, when Corpo opens, then both are side by side with their day and weight.
- **AC-023.1** — Given a day at 95% of its target and another at 130%, when Meta opens, then the first counts as inside and the second as outside.
- **AC-024.1** — Given ten logged foods of which seven have the iron value, when Qualidade opens, then iron says 7 of 10 foods.
- **AC-025.1** — Given the same analyte in two units, when Exames opens, then there are two series.
- **AC-026.1** — Given a written mark, when the timeline opens, then the mark is on its day; when it is deleted, then it is gone.
- **AC-027.1** — Given 13 logged days, when Evolução opens, then the observed expenditure is absent and the screen says how many days are missing.
- **AC-028.1** — Given three logged days in a week, when the weekly mean is read, then it is the mean of those three.
- **AC-029.1** — Given a range, when the member downloads the CSV, then it has one line per logged day with the totals of the diary.

- **AC-040.1** — Given the assessment, when the member writes the history, an allergy, and the routine and saves, then they are shown after a reload, and the stored row does not hold the text in the clear.
- **AC-040.2** — Given a computed target, when the member chooses another goal, then the new energy and macronutrients are shown beside the current ones and nothing is stored until they save.
- **AC-040.3** — Given a missing birth date, height, or weight, when Avaliação opens, then the same screen asks for each missing input, and after they are given the target is shown.
- **AC-040.4** — Given the U.S. Navy method for a man, when Medidas opens, then the screen asks only for waist and neck, and after saving it shows the result of that method and the measurement in the history.
- **AC-040.5** — Given the addresses `/nutricao/meta`, `/nutricao/medidas`, and `/nutricao/ajustes`, when one opens, then the member arrives at the matching part of Avaliação.
- **AC-041.1** — Given an empty week, when the member plans lunch for tomorrow with two foods, then the meal is on that day and the day shows its energy against the target.
- **AC-041.2** — Given a planned day, when the member copies it to two other days, then both hold the same meals and grams.
- **AC-041.3** — Given a past day, or a meal already logged from the plan, when a change to its plan is sent, then it is refused.
- **AC-042.1** — Given a planned day below the target, when the member chooses two of its three foods and adjusts, then the screen shows the new grams before saving, the third food does not change, and no food is below half or above twice its grams.
- **AC-043.1** — Given a planned lunch today, when the member chooses Comi, then its foods are in the diary under Almoço and the meal is marked as eaten; when they undo it, then those entries are gone and the meal is planned again.
- **AC-043.2** — Given a planned dinner, when the member chooses Troquei and logs another food, then only that food is in the diary and the meal is marked as replaced.
- **AC-043.3** — Given four meals planned in past days of which three were logged as eaten, when Plano and Evolução open, then both show 3 of 4. A meal planned for today does not count yet.
- **AC-044.1** — Given rice planned on two days of the week, when the shopping list opens, then rice has one line with the sum of both; when it is ticked, then it stays ticked after a reload.
- **AC-045.1** — Given a recipe that yields four portions, when the member logs one portion, then each ingredient enters the diary with a quarter of its grams.
- **AC-045.2** — Given a recipe, when the member changes its yield or an ingredient, then the next log uses the new amounts and the diary of earlier days does not change.
- **AC-046.1** — Given two foods chosen to compare, when the member changes from 100 g to the portion, then each column shows the values of the portion of its own food.
- **AC-046.2** — Given a food marked to avoid, when it appears in the logger, then it is flagged there and can still be logged. The screen says that the catalog has no allergen data.
- **AC-046.3** — Given the sheet of a food, when a nutrient has no value in the catalog, then the sheet says it has no data instead of showing zero.
- **AC-047.1** — Given cooked white rice with the published measure of 25 g for a tablespoon, when the member logs four tablespoons, then the entry has 100 g, and the sheet names the source of the measure.
- **AC-047.2** — Given a measure of 35 g that member A stored for a food, when A logs two of them, then the entry has 70 g, and member B does not see the measure.
- **AC-048.1** — Given rows of every kind in FR-048, when the member exports, then each kind is in the file; when they delete their nutrition data, then none remains.

- **AC-060.1** — Given today's screen, when the member records hunger, energy, digestion, seven and a half hours of sleep, and a note, then they are shown after a reload, and the stored row does not hold the note in the clear.
- **AC-060.2** — Given yesterday open, when the member records it, then today has no record; when a record for tomorrow is sent, then it is refused.
- **AC-060.3** — Given a recorded day, when the member empties every answer and saves, then the day has no record.
- **AC-060.4** — Given a recorded day, when Evolução opens and the member chooses that day, then its answers are shown; on a day with no record, the screen says so.
- **AC-061.1** — Given an account that never chose reminders, when Alertas opens, then both are off; when the member turns them on, sets the times, and saves, then the choices are there after a reload.
- **AC-061.2** — Given a lunch reminder whose time has just come, when the job runs twice, then the device receives one message, and the decrypted message names no food.
- **AC-061.3** — Given a lunch reminder whose time has just come and a lunch already logged, when the job runs, then nothing is sent.
- **AC-061.4** — Given water reminders every two hours from 09:00 to 19:00, when the job runs at 11:05, then one is sent, and at 20:05 none is.
- **AC-062.1** — Given a recorded day and saved reminders, when the member exports, then both are in the file; when they delete their nutrition data, then neither remains.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Every table is scoped by account with forced row-level security. | Direct read from another account returns nothing |
| NFR-002 | The screens meet WCAG 2.1 AA, work by keyboard alone, at 375 px and at 200% zoom, and respect reduced motion. Each chart has a text equivalent. | Automated check and browser review |
| NFR-003 | Every acceptance criterion is proven by a Playwright test through the real screen, API, and Postgres. | The e2e suite |
| NFR-004 | 99% line coverage of the production code. | Suite report |
| NFR-005 | The calculation notice of 008/FR-017 stays on every screen that shows a target or a calculation. | e2e |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Meal | One of the six parts of the day an entry can belong to |
| Recorded target | Energy and macronutrients that apply from a local day on |
| Own food | A food the member copied from a label, private to the account |
| Saved meal | A named list of foods and grams |
| Balance | Target minus consumed |
| Coverage | How many logged foods had a value for a nutrient |
| Mark | An event on the timeline |
| Recipe | A saved meal that says how many portions it yields |
| Household measure | A named amount of one food, such as a tablespoon, with its grams |
| Planned meal | The foods and grams chosen in advance for one meal of one day |
| Adherence | Planned meals logged as eaten over the meals planned, in past days |

## 9. Health data and privacy

- **Data involved:** meals, water, targets, own foods, saved meals, marks, photos, lab results, the assessment (history, restrictions, allergies, routine, and reason), foods to avoid, the plan, how each day went, and reminder times.
- **Who can see it:** the member. The group owner sees only the diary entries, and only while the share flag is on. Operators see none of it.
- **Retention and deletion:** rows last until the member deletes them or the account is deleted. A deleted diary entry is removed, not hidden. The log of reminders already sent holds no health data: it names the account, the day, and the reminder, the job removes it after seven days, and deleting the account removes it at once.

## 10. Edge cases and errors

- Closing the page during the six seconds of FR-014 keeps the deletion the member asked for.
- Two devices that log the same meal add entries. They do not overwrite each other.
- The target can be exceeded. The screen says by how much, in neutral words.
- With an input of the target missing, the day still shows what was consumed and names the missing input.
- Deleting an own food that a saved meal uses removes it from that saved meal.
- A planned food that later leaves the catalog stays in the plan by name. Comi skips it and names it.
- Choosing Comi twice, or on two devices, logs the meal once.
- A published measure is kept only for a food whose catalog values are for the same state, cooked or raw. The catalog has beans as dry grain, so they have no published measure of a cooked ladle.
- A reminder near midnight that the job reaches after 00:00 still belongs to the day before.
- A device that refuses the address is retired by the rule of 002/FR-011, as for a dose alert.
- The adherence of Plano covers the last 30 days; the one of Evolução covers the chosen range. Both leave today out.
- When the chosen foods cannot reach the target between half and twice their grams, the adjustment shows how far the day stays from it.

## 11. Open questions

None.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-17 | Acceptance criteria of delivery 3 and FR-062, before its pull request | Claude Code for Eduardo Almeida |
| 2026-12-17 | Acceptance criteria of delivery 2 and FR-048, before its first pull request | Claude Code for Eduardo Almeida |
| 2026-12-17 | Created and approved in the plan the owner accepted on this date | Claude Code for Eduardo Almeida |
| 2026-12-19 | Amendment In Review with spec 020: diet pages, catalog recipes, and a non-diagnostic suggestion are no longer outside this spec's advice rule. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Section 3 points to spec 021 for professional access, barcodes, and meal photos (XNU-188). | Claude Code for Eduardo Almeida |
| 2026-12-22 | Spec 025: a diet suggestion is not accepted until the member accepts, and it does not rewrite the diary. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Spec 020 is Done. The diet-page amendment stays in force. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Spec 029, approved by the owner, changes the presentation of the area: tabs, addresses, and the way each screen answers. The records and calculations of this spec stay. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Owner answer in the 2026-12-24 session: spec 020 is Done. The diet-page amendment stays in force. | Grok Build for Eduardo Almeida |

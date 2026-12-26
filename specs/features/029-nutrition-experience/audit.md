# Visual audit of the nutrition area

- **Date:** 2026-12-24 and 2026-12-25
- **By:** Claude Code, asked by the owner to audit the whole area, criticize it, and fix it
- **Method:** each tab photographed at 1280 px and 375 px, before and after, with 14 days of diary,
  a plan, and water in the database. A script measured text size, control size, cut text, and
  sideways overflow. The inner screens (register, food, measures, assessment record, and two parts
  of Evolução) were photographed at 1280 px, after the change only.

Severity: **high** misleads or hides the answer, **medium** slows the member down, **low** is finish.

## Fixed

| Screen | Severity | Finding | Mitigation |
| --- | --- | --- | --- |
| All | High | The picture of a food was a photograph of its group: a cucumber beside an onion and a tomato, bread beside rice | Each food has its own drawing, from its name, with its group as fallback (FR-004) |
| All | Medium | Numbers in a monospaced font beside text in another | One font with tabular figures. The chart axes keep theirs until XNU-330 lands |
| All | Medium | On a phone the seven tabs took two lines | One line that slides, and opens at the current tab |
| All | Low | Empty checkboxes in the gray of the browser | A checkbox that follows the theme |
| Hoje | High | The plate was a pie chart with a fork and a knife. No food in sight | The plate holds the foods of the day, inside the ring of its energy |
| Hoje | Medium | The date was written three times, and the header was out of line | One title and one date field |
| Hoje | Medium | A meal was only a list, and an empty one was as loud as a full one | A meal has its plate, and an empty one is a quiet line with Adicionar |
| Hoje | Medium | The floating button covered values on a tablet | It floats only on a phone. From 640 px on it is in the header |
| Hoje | Low | Links under 24 px high, water buttons with no unit, macronutrients of a food with a decimal | 40 px controls, `ml` on each one, whole grams |
| Plano | High | The cells of the week were text | Each planned meal shows its plate, its main food, and its energy |
| Plano | Medium | "passou" was written 18 times on a Thursday | A thin dash where nothing was planned. A past meal still says it |
| Plano | Medium | "sem plano" was the loudest text over a week with a plan | It leaves when there is nothing to count |
| Plano | Low | Text of 10 px, three bars in one color, a shopping list with no pictures | 12 px, the color of each macronutrient, and the food beside its name |
| Alimentos | Medium | Photographs of different styles, and a last group with an icon in place of one | One drawing for each group, three by line on a phone |
| Receitas | Medium | An empty box with a second main button stood above 300 recipes | One line with a secondary button |
| Avaliação | High | Four bare number fields with units few people know | A slider with each field, and a hint that says what the number moves. The field takes values past the slider |
| Avaliação | Low | Choices with no arrow, and an empty weight field | An arrow, and the last weight as an example |
| Medidas | Low | "Só circunferências" ran out of its card | Three cards by line |
| Evolução | High | The tile said "sem peso" over a chart that showed 82,0 kg | One weight is shown, and the tile says that a second one brings the change |
| Evolução | Medium | "sem meta" for a member who has a goal | It says that only complete days count |
| Evolução | Low | "152 de 152 alimentos com o dado" in each nutrient | It is said only when a value is missing |

## Still open, with the task that closes each one

| Screen | Severity | Finding | Closed by |
| --- | --- | --- | --- |
| Hoje | High | It does not say what to eat now, and the planned dinner is far down the page | T-033, T-034 |
| Hoje | Medium | Vitamins are bare numbers here. The reference is only in Evolução | T-035 |
| Plano | Medium | Past days still take three columns, and the day panel repeats the week | T-036 |
| Plano | Medium | No way to fill the week in one step | T-037 |
| Receitas, Dietas | High | The catalog itself: 25 kcal dishes, repeated combinations, and one-line steps | T-020 to T-026 |
| Dietas | High | "Um dia nesta dieta" was in review in every diet. T-025 closed it with new menus. The scale to the target is still open | T-044 |
| Dietas | Medium | A diet opens with paragraphs, and does not say what it leaves out | T-043, T-045 |
| Evolução | High | No sentence says whether things go well. A new member sees one empty card after another | T-050, T-052 |
| Evolução | Low | 11 px text on the chart axes, and a 16 px link to its table | XNU-330 changes that file; T-052 if it does not |
| Ficha | High | Five blank text boxes, each with its own formatting buttons | T-054 |
| Acessos | High | The screen is in English | XNU-327, then T-055 |

The photographs in `apps/web/public/food` have no reader in the member area now. T-062 removes
them after the owner agrees. Until then they are not downloaded by any nutrition screen.

## Found after the audit

| Finding | Mitigation |
| --- | --- |
| The four sliders of Avaliação were hidden from a screen reader and had no name. `nutrition-a11y.spec.ts` failed, and it was not among the suites run for the audit | Each slider has its own name and is reached by the keyboard. The suite is part of every run of the area |

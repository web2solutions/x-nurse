# Audit: Treinos and Agenda (016, second round)

The owner reviewed the first build of PR 234 on 2026-12-18 and rejected it. This audit lists
what the review, the click-through robot, the visual pass at 375, 768, and 1440 px, and the
data check against the demo database found, and the mitigation that closed each finding.
Every finding has a requirement and an automated proof; none is left as a note
(AGENTS.md §7).

## Method

1. **Click-through robot.** It signs in through the form, visits every Treinos route and
   `/agenda`, clicks every visible button and link, and records any control without an
   effect (no change of address, DOM, or network), every console error, and every 4xx or
   5xx answer. The re-run after the fixes is recorded under "Re-audit".
2. **Visual pass** at 375, 768, and 1440 px on each screen: broken text, a number without
   a unit or a source, a widget without a destination, a misleading empty state, keyboard
   focus, and contrast.
3. **Data check.** Each number on Today, Meus planos, and plan statistics is compared with
   SQL on the demo database: the week, the streak, records, tonnage, and sessions.

## Findings and mitigations

| # | Screen | Finding | Mitigation | Proof |
| --- | --- | --- | --- | --- |
| 1 | Today | On a Friday the week marked only Tuesday: no today, no planned day, no missed day. Seeded sessions fell on days off the plan. | FR-022: a plan has weekdays; the week marks today, done, planned, missed, and rest in the member's time zone, and never marks a day before the plan began as missed. The seed logs sessions only on the plan's weekdays, up to yesterday. | domain and application tests; e2e AC-022.1, AC-022.2 |
| 2 | Today | The hero always said "Próximo treino" even on a rest day. | The hero says "Hoje: <dia>" or "Hoje é descanso" and names the next planned day. | e2e AC-022.2 |
| 3 | Today | Records showed "Barra fixa 1RM 77,3 kg" for a body-weight exercise. | FR-024: body-weight, band, and assisted lifts record repetitions; no estimated 1RM. | domain test; e2e AC-024.1 |
| 4 | Today | A record line read "15/12 ·" with nothing after it. | Records use one formatter, `recordText`, that always names load or repetitions. | e2e AC-024.1 |
| 5 | Today | Week days, records, streak, and the "x de y" count went nowhere. | FR-025: each opens its detail (history of the day, exercise sheet at its history, consistency in Evolução, the plan). | e2e AC-025.1 |
| 6 | Programs | "Hipertrofia ABCD" had 2 days of 3 exercises; "Força base 5×5" had 2 days of 3. | FR-023: four complete programs (2, 4, 3, and 3 days of 5 to 6 catalog exercises). The seed refuses a short day or an exercise outside the catalog before publishing. | seed test; e2e AC-023.1 |
| 7 | Programs | A program card started a copy at once, with no view of its days and no word about the current plan. | The card opens the program page with every day; "Usar este plano" asks before switching and reuses an earlier copy. | e2e AC-020.1 |
| 8 | Plans | No way to create another plan, switch plans, or see old plans. | FR-020: Meus planos lists the active, kept, and archived plans with switch, archive, reactivate, edit, and statistics; new plans come from the wizard, a team program, or an own routine. | e2e AC-020.1, AC-020.2 |
| 9 | Plans | No statistics for an old plan. | FR-021: plan statistics with sessions done of planned, adherence per week, tonnage, work sets, muscles, strength, and records. | application test; e2e AC-021.1 |
| 10 | Plan | Only the first day was readable; the plan had no weekdays. | Day tabs show every day; weekday chips set the training days. | e2e AC-022.1 |
| 11 | Plan statistics | An endurance plan with bands showed 0 kg tonnage and an empty strength chart. | The seed's earlier plan is a gym plan; a plan without load says so in words instead of an empty chart. | seed test; visual pass |
| 12 | History | Sessions could not be opened to their sets; muscles were in English. | Completed sessions open to their sets per exercise, filter by day, and name muscles in Portuguese. | e2e AC-025.1 |
| 13 | Agenda | "Excluir" deleted at once, with no confirmation. | A confirmation dialog that says it cannot be undone. | e2e AC-026.2 |
| 14 | Agenda | "Concluir" completed at once, with no confirmation. | A confirmation dialog; cancel keeps the protocol active. | e2e AC-026.2 |
| 15 | Agenda | A form error showed behind the open dialog, where it could not be read. | Errors of the add and edit forms show inside their dialog. | e2e AC-026.2 |
| 16 | Agenda | A failed load looked like an empty agenda. | A load error with "Tentar de novo"; a skeleton while loading. | e2e AC-026.1 |
| 17 | Agenda | A second tap during a request sent it twice. | Buttons are disabled while a request is in flight. | e2e AC-026.2 |
| 18 | Agenda | The action column overflowed at 375 px; the member select cut names. | Actions wrap; the member select is wider. | visual pass at 375 px |
| 19 | Agenda | No week calendar view. | Out of this round's scope: tracked as XNU-209. The list keeps every action. | XNU-209 |
| 20 | Plan statistics | The switch day counted as planned for both plans: "30 de 31" and an empty last week on the earlier plan. | The day a plan ends belongs to the plan that follows it. | application test AC-021.1 |
| 21 | Plan statistics | Every seeded exercise had the same load, so ten records read "1RM estimado 58,3 kg". | The seed derives each load from the equipment, the movement pattern, and a per-member strength. | visual pass; seed test |
| 22 | Agenda | At 375 px the table scrolled sideways and hid every action. | Below md each protocol stacks as a card with labelled cells and its actions in view. | visual pass at 375 px; e2e AC-026.2 |
| 23 | Today | At 375 px exercise names in the hero were cut ("Agachamento gob…"). | Names wrap; the prescription keeps its own column. | visual pass at 375 px |
| 24 | Plans | Using a plan with no active plan still asked to confirm a switch. | With no active plan the program or plan applies at once; a failure shows next to the button. | e2e AC-002.1 (007), AC-020.2 |
| 25 | Plans | Archive asked first in Meus planos but not on the statistics page, and a failure was silent in the list. | One archive dialog on both screens, with its failure inside it. | e2e AC-021.1 |
| 26 | Today | After the planned workout of today was done, the hero read "Hoje é descanso" on a training day. | Today returns `trainedToday`; the hero reads "Treino de hoje feito" and names the next workout. | Unit FR-010/FR-022 switch test; e2e AC-022.1 |
| 27 | Today | The streak judged earlier weeks by the current plan's day count, so a switch to a plan with more days broke it. | Each week is judged by the plans active in it, over their stretches. | Unit FR-010/FR-022 switch test |
| 28 | Today | "x de y" counted every weekday of the plan and every session of the week, even before a mid-week switch. | Planned and done count from the plan's first day; earlier days stay on the strip. | Unit FR-010/FR-022 switch test |
| 29 | Migration | Members with routines before 016 had no active plan after the migration. | The migration opens one activation for each member's newest routine from its creation time. | Migration test FR-020 |
| 30 | API | A plan route with an id that is not a UUID answered 500. | The trainer controller answers 404 for such an id, after the session check. | Route test |

## Re-audit

The robot ran again on the final build over `/treinos`, `/treinos/plano`, `/treinos/planos`,
`/treinos/historico`, `/treinos/evolucao`, `/treinos/ajustes`, and `/agenda`: no failed
request, no console error, and no control without an effect. What it listed as "no effect"
is by design and was checked by hand:

- the Treinos tab of the screen already open (it is the current page);
- a chip that is already chosen (the default exercise on Evolução, the default bar and step
  on Ajustes);
- links inside a closed session in Histórico (they open once the session is expanded);
- "Subir na ordem" on the first exercise of a day, which is disabled.

The e2e sweep AC-026.1 repeats the load check on every Treinos screen in CI. The visual pass
at 375 and 1440 px on Today, Meus planos, plan statistics, and Agenda found findings 20 to 25,
all fixed above.

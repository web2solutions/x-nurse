# Spec 016: Personal trainer

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-18
- **Last updated:** 2026-12-22
- **Related:** spec 007 (weight training, amended here), spec 014 (nutrition follow-up),
  constitution VI, spec 025

## 1. Problem

The member training area (spec 007) records sessions, records, and suggestions. As a product, though, it is a set of forms:

- A routine is built by typing exercise names.
- A set takes seven typed fields.
- A session started from the screen never uses the routine, so the next-load suggestion is never written.
- The exercise catalog has a dozen names and nothing else: no steps, no secondary muscles, no level, no alternatives, no picture.
- There is no goal, no plan for a goal, no chart over time, and no reading of performance.

The owner asked on 2026-12-18 for a complete personal trainer app, without forms:

- plans for different goals;
- illustrated exercises;
- tracking of progress over time;
- analysis of performance.

## 2. Goals

- A member gets a weekly plan for one of seven goals by tapping choices, never by typing.
- Every exercise has an original drawing of the movement and a body that lights its muscles.
- A workout opens with the planned exercises, sets, and loads, and a set is confirmed with one tap.
- The member sees strength, volume, frequency, and body weight over a chosen period.
- The member reads calculated facts about performance, such as a plateau, a weak muscle, or a missed week, each with its number and reason.

## 3. Non-goals

- Diagnosis, pain, injury, or rehabilitation advice. Plans, loads, and readings are labeled as suggestions that have not been accepted (spec 007 FR-014, spec 025). A professional may suggest a plan. Only the member accepts.
- Video, and photographs of people.
- A professional account that edits a member's plan.
- Heart rate, wearables, or GPS cardio.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | Signed-in customer | Get a plan, train it, see progress |
| Group owner | Owner of the member's group | Unchanged from spec 007: sees shared sessions only when sharing is on |
| Operator | Backoffice staff | Unchanged catalog editor; the new catalog fields are read-only there |

## 5. User scenarios

### Scenario 1: first plan

1. A member with no plan opens Treinos and sees "Montar meu plano".
2. They tap a goal, days per week, session length, equipment, and level, all from illustrated cards.
3. They see the generated week, swap one exercise for an alternative, and tap "Usar este plano".

### Scenario 2: a workout

1. Today shows the planned day, with a drawing of the first exercise.
2. "Começar treino" opens the session with every planned set and the target load filled in.
3. For each set the member taps confirm, or adjusts load and reps with steppers first. Rest time starts on its own.
4. "Concluir" shows records beaten, volume, and the next suggested load. The routine stores that load.

### Scenario 3: progress

1. In Evolução the member picks 12 weeks.
2. They see estimated 1RM per exercise, weekly sets per muscle against the goal's range, weekly tonnage, sessions per week against the plan, and body weight.
3. Under Performance they read, for example, "Supino reto: 3 sessões sem subir o 1RM estimado (82,5 kg)".

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The catalog holds about 150 exercises. Each has a Portuguese and English name, a movement pattern, a primary muscle, secondary muscles, equipment, a level, steps, tips, common mistakes, alternatives, and drawing poses. The text is written for this product. | Must |
| FR-002 | Each exercise shows an original animated figure that moves between its key poses with its equipment. With reduced motion, the poses are shown side by side and nothing moves. | Must |
| FR-003 | Each exercise shows a body with its primary muscle and secondary muscles lit. Without WebGL, a 2D body is shown. | Must |
| FR-004 | The catalog can be filtered by muscle (tapping the body), equipment, movement pattern, and level, and by a typed search that narrows the same list. A tap filter stays available. | Must |
| FR-005 | A plan wizard asks: goal (hypertrophy, strength, fat loss, beginner or health, muscular endurance, athletic conditioning, mobility and posture), days per week (2 to 6), session length (30, 45, 60, 75 min), equipment (full gym, dumbbells, home with body weight, bands), and level (beginner, intermediate, advanced). Each answer is a card. A short fixed list stays a tap; it is not a long native menu. | Must |
| FR-006 | The plan generator builds a week from those answers using fixed rules per goal: the split by days, the patterns per session, sets, rep range, and rest. It uses only exercises the chosen equipment allows. The same answers always give the same plan. | Must |
| FR-007 | Before saving, the member sees the whole week and can swap any exercise for an alternative with the same pattern and primary muscle that the equipment allows. | Must |
| FR-008 | Saving the plan creates the member's routine, with one routine day per plan day, and records the goal, days, length, equipment, and level. A new plan replaces the active one; the old routine stays in history. | Must |
| FR-009 | In the plan screen, sets, rep range, and rest change only with steppers, exercises are swapped from alternatives, and order changes with move controls or dragging. The member can add and remove an exercise and a day. An exercise is chosen from the catalog by search or by tap. A name outside the catalog is not saved. | Must |
| FR-010 | Today shows the next planned day, a drawing of its first exercise, this week's days (done, planned, missed), the current streak of weeks that met the plan, and recent records. | Must |
| FR-011 | Starting a workout from the plan opens the session linked to that routine day. Each planned set is listed with its target load, or the last load when there is no target. | Must |
| FR-012 | A set is logged by confirming the planned values with one tap, or after changing load (by the load step) and reps (by one) with steppers. RPE is chosen on a 6 to 10 scale of buttons. Set type is chosen from chips. | Must |
| FR-013 | An exercise not in the plan is added from a catalog picker filtered by muscle or by typed search, never as free text. The saved name is the catalog name. | Must |
| FR-014 | Completing a workout shows records beaten, total work sets, tonnage, and the next suggested load per exercise. It writes the suggestion onto the routine as spec 007 FR-005 says. | Must |
| FR-015 | Evolução offers 4 weeks, 12 weeks, 6 months, and 1 year. Over the period it shows: estimated 1RM and best load per exercise, work sets per muscle per week against the goal's range, tonnage per week, sessions per week against planned days, the timeline of records, body weight from the existing weight records, and mean RPE per week. | Must |
| FR-016 | Each chart has an equivalent table. A week with no session is a gap, never zero, and is left out of averages. | Must |
| FR-017 | Performance lists calculated facts with their numbers. **Plateau:** 3 or more sessions of one exercise with no rise in estimated 1RM. **Regression:** the latest estimated 1RM is 5% or more below the best of the period. **Balance:** push-to-pull and upper-to-lower work-set ratios. **Muscles below range:** muscles under the goal's weekly range. **Consistency:** the share of planned sessions done. A fact may carry a labeled suggestion (another variation, a lighter week), never a diagnosis. | Must |
| FR-018 | History, settings, and social stay. Settings use steppers and chips instead of typed numbers. | Must |
| FR-019 | Seed data gives every demo account a plan and 12 weeks of sessions, with a real progression, one plateau, and one missed week. | Must |
| FR-020 | Every routine is a plan with an origin: wizard, team program, or own. "Meus planos" lists the active plan and the earlier ones. The member activates, archives, or reactivates a plan with one tap; a team program is copied into a plan of the member's own, which the member may edit. One plan is active per account; activating one ends the other, and its history stays. | Must |
| FR-021 | Each plan, active or earlier, has its own statistics over the time it was active: sessions done against planned, adherence per week, work sets per muscle, tonnage per week, records set, and the estimated 1RM of each of its exercises. Each chart has an equivalent table. | Must |
| FR-022 | A plan has training weekdays, chosen by tapping. The default follows the days per week: 2 = Mon/Thu, 3 = Mon/Wed/Fri, 4 = Mon/Tue/Thu/Fri, 5 = Mon-Fri, 6 = Mon-Sat. The week on Today marks today and, for each day, done, planned, missed, or rest, in the member's time zone. The hero names today's workout, or says today is a rest day and names the next planned day. | Must |
| FR-023 | A published team program has as many days as it promises and 5 to 8 catalog exercises per day, each with sets, a rep range, and rest. The importer refuses a program with an empty day (007/FR-010). The seed checks its team programs before it publishes them and stops on a short day or an exercise outside the catalog. The importer keeps 007/AC-010.5, where a new name joins the library, so an operator import is not blocked by a name the catalog lacks. | Must |
| FR-024 | Records are honest: an estimated 1RM only for exercises loaded with external weight. Body-weight exercises record their best reps; assisted exercises never yield a 1RM. | Must |
| FR-025 | Every summary widget opens its detail: a weekday opens that day's session or history, a record opens the exercise sheet at the member's history, the streak opens consistency in Evolução, the "x of y" count opens the plan, and a program card opens the program with all its days. | Must |
| FR-026 | Every control in Treinos and Agenda does what its label says, against the real API: no control without an effect, and a failed request shows an error with a retry. In Agenda: new protocol, edit, pause, resume, complete, delete (with confirmation), and reuse. | Must |

### Acceptance criteria

- **AC-001.1:** Given the catalog, when it is loaded, then it has at least 140 exercises, and every one has steps, a primary muscle, equipment, a level, at least two poses, and at least one alternative.
- **AC-002.1:** Given an exercise sheet, when it opens, then the figure is drawn and changes pose over time.
- **AC-002.2:** Given reduced motion, when the sheet opens, then the poses are shown side by side and nothing animates.
- **AC-003.1:** Given "Supino reto" (barbell), when its sheet opens, then the body lights the chest as primary, and the arms (triceps) and shoulders as secondary.
- **AC-004.1:** Given the catalog, when the member taps the back on the body and chooses dumbbells, then only back exercises with dumbbells are listed.
- **AC-005.1:** Given a member with no plan, when they tap hypertrophy, 4 days, 60 min, full gym, intermediate, then a preview shows 4 days. Each step answers with a card.
- **AC-006.1:** Given the same answers twice, when the plan is generated, then the two plans are identical.
- **AC-006.2:** Given home with body weight, when the plan is generated, then no exercise needs a barbell, a machine, or a cable.
- **AC-007.1:** Given the preview, when the member swaps an exercise, then the alternatives share its pattern and primary muscle, and the chosen one replaces it.
- **AC-008.1:** Given the preview, when the member saves, then the routine has one day per plan day and Today shows the first day.
- **AC-009.1:** Given the plan screen, when the member taps plus on sets, then the set count rises by one and is saved.
- **AC-011.1:** Given a plan, when the member starts today's workout, then the session lists every planned set with its target load.
- **AC-012.1:** Given a planned set, when the member taps confirm, then the set is saved with the planned load and reps, and the rest timer starts.
- **AC-013.1:** Given a workout, when the member adds an exercise, then it comes from the catalog picker.
- **AC-014.1:** Given every work set reached the top of the range, when the member completes the workout, then the summary shows the next load, and the routine line stores it.
- **AC-015.1:** Given the seeded history, when the member picks 12 weeks, then the 1RM chart and its table show the values computed from the logged sets.
- **AC-016.1:** Given the seeded missed week, when Evolução shows sessions per week, then that week is a gap and the average leaves it out.
- **AC-017.1:** Given the seeded plateau, when Performance opens, then it names that exercise and the number of sessions without a rise.
- **AC-018.1:** Given settings, when the member taps the 15 kg bar chip and plus on body weight, then the bar and the weight are saved without typing.
- **AC-019.1:** Given the seed, when a demo member opens Treinos, then a plan, 12 weeks of history, and at least one performance fact are shown.
- **AC-020.1:** Given an active wizard plan, when the member uses a team program, confirms the switch, and later reactivates the first plan from "Meus planos", then each switch keeps one active plan and Today follows it.
- **AC-020.2:** Given a team program in use, when the member changes a line, then the program itself is unchanged and the member's plan keeps the change.
- **AC-021.1:** Given an archived plan with seeded sessions, when the member opens its statistics, then sessions done, planned, adherence, and tonnage equal the values computed from its logged sessions.
- **AC-022.1:** Given a Mon/Wed/Fri plan and a clock on Friday with Monday done and Wednesday not, then the week shows Monday done, Wednesday missed, Friday as today and planned, and the hero names Friday's workout.
- **AC-022.2:** Given the same plan on a Saturday, then the hero says today is a rest day and names Monday's workout.
- **AC-023.1:** Given the seeded team programs, when the member opens one, then every day it promises is listed with 5 to 8 exercises. An import with an empty day is refused, and the seed check names a short day and an exercise outside the catalog.
- **AC-024.1:** Given body-weight pull-ups logged with reps, when records show, then the record reads in reps and carries no estimated 1RM.
- **AC-025.1:** Given Today, when the member taps a weekday, a record, the streak, and the count, then each opens its detail.
- **AC-026.1:** Given the click-through audit of every Treinos and Agenda screen, then no control lacks an effect and no request fails.
- **AC-026.2:** Given an Agenda protocol, when the member edits, pauses, resumes, completes, reuses, and deletes it, then each change is stored and shown.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | WCAG 2.1 AA: keyboard, focus, contrast, a text alternative for every figure and chart. | Axe in e2e and keyboard tests |
| NFR-002 | Reduced motion stops every animation. | e2e with emulated reduced motion |
| NFR-003 | Privacy as spec 007: data by account with forced RLS, nothing in logs, included in export and deletion. | Adapter and e2e tests |
| NFR-004 | Rules live in the domain and use cases; the screens only show results. | Architecture tests and unit tests |
| NFR-005 | Every acceptance criterion has a Playwright test on the real screen, API, and Postgres. | e2e suite |
| NFR-006 | The catalog figure adds no new dependency. | Package review |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Movement pattern | Horizontal push, vertical push, horizontal pull, vertical pull, squat, hinge, lunge, core, carry, conditioning, or mobility. |
| Pose | A set of joint angles that draws the figure at one moment of the movement. |
| Plan | The member's answers (goal, days, length, equipment, level) and the routine generated from them. |
| Goal range | Weekly work sets per muscle that a goal aims for. |
| Estimated 1RM | Epley's formula on a set (spec 007 FR-004). |
| Plateau | Three or more sessions of an exercise with no rise in estimated 1RM. |

## 9. Health data and privacy

- **Data involved:** the plan answers, plus the sessions, sets, and body weight already covered by spec 007.
- **Who can see it:** the member. The group owner sees shared sessions only, as in spec 007 FR-011.
- **Retention and deletion:** the plan follows the member's training data. Export includes it; delete removes it.

## 10. Edge cases and errors

- Equipment that leaves a pattern without an exercise: the generator uses the next allowed pattern for the same muscle. If none exists, the day keeps fewer exercises and says so.
- Fewer than 3 sessions of an exercise: no plateau is claimed.
- No body weight in the period: that chart says there is no data, with a link to log it.
- An exercise retired from the catalog stays readable in history by its stored name.
- A routine built before this spec, with no plan: it keeps working. Today offers "Montar meu plano".

## 11. Open questions

None. The owner's answers of 2026-12-18 close them:

- illustration is an animated original figure plus the 3D body;
- the seven goals;
- the tap wizard;
- a catalog of about 150 exercises.

## 12. Changelog

| Date | Change | By |
| --- | --- | --- |
| 2026-12-19 | FR-004, FR-005, FR-009, and FR-013: the catalog and the picker accept typed search, the plan can add and remove an exercise and a day, and a saved exercise name stays a catalog name. The wizard still answers with cards. | Eduardo Almeida |
| 2026-12-19 | Done. Pull request 245 merged to `dev` after the NFR-001 Axe and keyboard proof, the AC-004.1 body tap, green CI, and a re-review with no open must-fix finding. | Grok Build for Eduardo Almeida |
| 2026-12-18 | Status returned to Implementing after pull request 234 merged without the NFR-001 Axe and keyboard proof and the AC-004.1 body tap. | Grok Build for Eduardo Almeida |
| 2026-12-18 | FR-023 keeps 007/AC-010.5: the catalog check runs on the seed's programs before publishing, not on operator imports. | Eduardo Almeida |
| 2026-12-18 | FR-020 to FR-026 and their criteria after the owner's review of the first build: plans with history and statistics, a real week, complete team programs, honest records, navigable widgets, and every control working in Treinos and Agenda. | Eduardo Almeida |
| 2026-12-18 | FR-004 and FR-013 drop the typed search, per the owner's no-typed-fields rule; AC-003.1 and AC-018.1 name the catalog's barbell bench press and the tap controls. | Eduardo Almeida |
| 2026-12-18 | Amends spec 007 AC-004.1 and AC-005.3: with FR-012 the load stepper starts at the history or target load. | Eduardo Almeida |
| 2026-12-18 | Written and approved with the plan; amends spec 007 (images non-goal removed; goal, level, days, and equipment on programs). | Eduardo Almeida |
| 2026-12-22 | Spec 025: a professional may suggest a plan. Only the member accepts. | Grok Build for Eduardo Almeida |

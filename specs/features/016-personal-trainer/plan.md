# Plan 016: Personal trainer

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-18

> How the approved spec is implemented. Every requirement of the spec is covered here; nothing
> here adds behavior the spec does not ask for.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec approved with the plan on 2026-12-18 before code. |
| II. Spec is source of truth | Pass | Wording changes found while building (FR-004, FR-013, AC-003.1, AC-018.1, 007 AC-004.1 and AC-005.3) were written into the specs first. |
| III. Testable requirements | Pass | Every AC has a Playwright test in `e2e/personal-trainer.spec.ts` or an updated 007 suite. |
| IV. Traceability | Pass | Test titles, code comments, and commits name the FR and AC ids. |
| V. Explicit uncertainty | Pass | No open question; defaults are written in section 7. |
| VI. Health data is sensitive | Pass | Plans, sessions, and sets stay in account-scoped tables with forced RLS; analysis runs per account; nothing is logged. |
| VII. Simplicity | Pass | One figure component draws every exercise from pose data; analysis is plain domain code over the sessions already stored. |
| VIII. Decisions are recorded | Pass | No new architecture: the existing hexagonal ports and stores are extended. |
| IX. Public artifacts stay neutral | Pass | The name guard runs on every commit. |
| XI. Code standard and security | Pass | Static class methods, zod contracts at the API boundary, bearer identity only. |
| XII. Local tests run on PGlite | Pass | Unit and adapter suites run on PGlite; CI runs the e2e suite on Postgres. |
| XIII. One coach | Pass | Plans and analysis are labeled calculated suggestions, never prescription. |

## 2. Approach

- **Catalog (FR-001):** `packages/adapters/data/exercises.json` holds 152 exercises written for
  this product. Migration `20261221100000-personal-trainer.cjs` adds the catalog columns to
  `library_exercises`, loads the file, and adds the plan columns (goal, days, length,
  equipment, level, replaced_at) to `routines`. Down removes only what it added.
- **Figure (FR-002):** `packages/ui/src/exercise-figure.ts` interpolates joint angles between
  2–3 key poses per movement (`exercise-movements.ts`); `exercise-figure.tsx` animates while
  visible and shows the poses side by side with reduced motion or `still`.
- **Body (FR-003):** the sheet passes the primary and secondary muscles to `DomainStage` with a
  `PropArt` body poster as the no-WebGL fallback.
- **Plan rules (FR-005–FR-007):** `TrainingPlan` (domain) holds the rules per goal and
  generates the week deterministically; substitutions keep pattern, primary muscle, and the
  equipment allowed.
- **Use case (FR-008–FR-017):** `PersonalTrainer` (application) previews, saves (replacing the
  active plan), changes lines, and reads Today, Evolution, and Performance. `TrainingAnalysis`
  (domain) builds weeks with gaps, trends (Epley), records, and facts.
- **API:** `TrainerController` under `/v1/app/training` (`catalog`, `plan/preview`,
  `plan/alternatives`, `plan`, `plan/lines/:id`, `today`, `evolution`, `performance`).
- **Screens:** `apps/web/src/pages/training/` (today, wizard, plan, session, exercises,
  exercise sheet, evolution) plus the routine editor and settings, all with steppers, chips,
  and the catalog picker, with typed search that still saves only a catalog name.
- **Seed (FR-019):** `tools/seed/src/trainer-demo.ts` gives each demo account one of seven
  plans and twelve calendar weeks of sessions with a 3% weekly rise, a four-week plateau on the
  first exercise of the first day, and one missed week. The e2e suite runs the same code.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | exercises.json, migration, PostgresExerciseCatalogStore | adapter test; e2e AC-001.1 |
| FR-002 | ExerciseFigure, exercise-movements | unit; e2e AC-002.1, AC-002.2 |
| FR-003 | exercise sheet, DomainStage, PropArt | e2e AC-003.1 |
| FR-004 | exercises page filters in the URL | e2e AC-004.1 |
| FR-005 | wizard tiles | e2e AC-005.1 |
| FR-006 | TrainingPlan rules | unit; e2e AC-006.1, AC-006.2 |
| FR-007 | wizard swap dialog, plan alternatives route | e2e AC-007.1 |
| FR-008 | PersonalTrainer.savePlan, PostgresRoutineStore.replacePlan | adapter test; e2e AC-008.1 |
| FR-009 | plan screen steppers and move controls, PATCH plan line | e2e AC-009.1; routine-labels and programs suites |
| FR-010 | Today hero, week strip, streak, records | e2e AC-008.1, AC-019.1 |
| FR-011 | session opened with routineDayId, planned cards | e2e AC-011.1 |
| FR-012 | planned set confirm, steppers, RPE chips, rest bar | e2e AC-012.1; sessions suite AC-003.1 |
| FR-013 | catalog Picker | e2e AC-013.1 |
| FR-014 | session summary, 007 completion write | e2e AC-014.1; history suite AC-005.3 |
| FR-015 | Evolution tiles and charts | e2e AC-015.1 |
| FR-016 | TrainingAnalysis.weeks and meanOverWeeks, chart tables | unit; e2e AC-016.1 |
| FR-017 | TrainingAnalysis.facts, Performance tab | unit; e2e AC-017.1 |
| FR-018 | settings chips and steppers; history and social kept | e2e AC-018.1; body-weight and sessions suites |
| FR-019 | TrainerDemo in the usage demo | seed test; e2e AC-019.1 |
| FR-020 | routines.origin and archived_at, routine_activations, Meus planos, program page, SwitchDialog | adapter and application tests; e2e AC-020.1, AC-020.2 |
| FR-021 | PersonalTrainer.planStats, plan statistics page | application test; e2e AC-021.1 |
| FR-022 | routines.weekdays, TrainingWeek.week with since, Today hero and week, weekday chips | domain and application tests; e2e AC-022.1, AC-022.2 |
| FR-023 | four complete programs in data/demo-programs.json, UsageDemo.programGaps, importer empty-day rule | seed test; e2e AC-023.1 |
| FR-024 | measureOf and the record union in TrainingAnalysis, recordText | domain and application tests; e2e AC-024.1 |
| FR-025 | links on week days, records, streak, count, and program cards; hash scroll | e2e AC-025.1 |
| FR-026 | Agenda confirmations, errors inside dialogs, retry, busy state | e2e AC-026.1, AC-026.2 |
| NFR-001 | named controls, chart tables | e2e training-a11y over every new screen |
| NFR-002 | reduced motion in the figure | e2e AC-002.2 |
| NFR-003 | withAccount RLS stores | e2e NFR-003; route test isolation |
| NFR-004 | domain and application classes | architecture test; unit tests |
| NFR-005 | e2e per AC | this plan's table |
| NFR-006 | figure in plain SVG and React | package review: no new dependency |

## 4. Data model

`library_exercises` gains slug, name_en, family, pattern, secondary muscles, level, movement,
load, steps, tips, mistakes, and alternatives. `routines` gains goal, days_per_week,
session_minutes, equipment, level, and replaced_at; one active plan per account is enforced by
a partial unique index. Sessions and sets are unchanged.

The second round (FR-020 to FR-022) adds `routines.origin` (wizard, team, own), `weekdays
smallint[]`, and `archived_at`, and the table `routine_activations` (routine, started_at,
ended_at) with at most one open row per account. Plan statistics and the week read the
activation stretches.

## 5. Interfaces and contracts

`packages/contracts/src/trainer.ts` defines the request and response schemas and
`trainerPaths`; `api-client.ts` exposes one method per route.

## 6. Security and privacy

Identity comes from the bearer session only. Every store call runs under `withAccount` with
forced RLS. A line of another account answers 404. No plan, set, or analysis is logged or
cached on the client.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Concurrent reads on one PGlite connection mix the account role | PersonalTrainer reads sequentially; route test covers it. |
| The shipped catalog makes the empty training catalog and the absent exercise guide unreachable on a fresh database | `e2e:empty-catalog` removes the rows the migration created after migrating its isolated database, so 007/AC-015.2 and 005/AC-028.2 stay proven. |
| Old tests assumed an empty exercise library | They now look up or replace their own rows; public list checks use containment. |
| Two quick filter taps lose a filter | Filters live in React state and the address only mirrors them; e2e AC-004.1 taps twice. |
| A barbell set logged without plates loses 007 FR-007 | The plates query feeds both the drawing and the logged set, and logging waits for it; 007 AC-006.4 e2e. |
| An operator confirms a muscle outside the vocabulary on a catalog row | The trainer catalog leaves that row out instead of failing; adapter test. |
| A missed week drawn as zero would bias reading | Weeks without sessions render as "sem treino" and are left out of means; e2e AC-016.1. |
| Exercises without WebGL show nothing | The PropArt body poster is the fallback. |
| Two plans active at once after a race | A partial unique index allows one open activation per account; the switch ends the open row and opens the new one in one transaction; migration test. |
| Switching plans mid-week counts the old plan's days as missed | Each plan's planned days come from its own activation stretches, and the week starts at the open activation (`since`); application test. |
| A seeded session before the plan began reads as missed | `TrainingWeek.week` never marks a day before `since` as missed; domain test. |
| A body-weight lift shows a fake 1RM | Body-weight, band, and assisted lifts are measured in repetitions on the server and the screen; e2e AC-024.1. |
| A team program ships with a short day or an exercise outside the catalog | The seed stops before publishing (`UsageDemo.programGaps`); the importer refuses an empty day. Operator imports keep 007/AC-010.5. |
| Using the same team program twice piles up copies | The program page reactivates the existing copy with the same title; e2e AC-020.1. |
| Archiving deletes history | Archive only sets `archived_at`; sessions and statistics stay, and the plan can return; e2e AC-021.1. |
| Agenda delete or complete by a stray tap | Both ask in a confirmation dialog; delete says it cannot be undone; e2e AC-026.2. |
| A failed Agenda load looks like an empty agenda | The load error shows with "Tentar de novo" and the empty state stays hidden. |
| Agenda week calendar view is out of this round | Tracked as XNU-209; the list view keeps every action. |
| Two plan switches of one member at the same instant | The store takes a per-member transaction lock before it closes and opens a stretch, so the second waits and closes the first instead of failing on the one-open-row index. PGlite runs one connection, so the proof is the CI run on Postgres plus the index itself, which refuses a second open row. |

## 8. Decisions

No new decision record: the feature uses the existing ports, stores, and UI scenes.

## 9. Rollout

One pull request to `dev` (XNU-206). The migration is additive and reversible.

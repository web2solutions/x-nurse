# Plan 001: Agenda week calendar view

- **Spec:** [amendment-agenda-week-view.md](amendment-agenda-week-view.md) (Approved by Eduardo Almeida on 2026-12-19)
- **Status:** Done
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-20

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Behavior is 001/FR-052..054; the protocol list stays |
| II. Spec is source of truth | Pass | No drag, no new dose states, no public week |
| III. Testable requirements | Pass | Each AC has an API or e2e proof in the tasks |
| IV. Traceability | Pass | IDs stay qualified as 001/FR-052 outside this folder |
| V. Explicit uncertainty | Pass | Monday through Sunday and free navigation are decided |
| VI. Health data is sensitive | Pass | The week reads the same schedule the day already shows, scoped to the caller |
| VII. Simplicity | Pass | One week read, the existing dose actions, one Agenda mode switch |
| VIII. Decisions are recorded | Pass | Time zone and windows stay decisions 0010 and 0019 |
| IX. Public artifacts stay neutral | Pass | No external product named |

## 2. Approach

`DoseSchedule` gains a week read. It resolves the Monday-through-Sunday week that contains
the requested local day in the group's time zone. Days before today return the doses
already stored. Today runs the existing day plan and assume-taken close. Later days plan
the active configuration the same way the day plan does, so a future week shows the
schedule FR-018 regenerates. A paused or completed protocol already drops its pending
doses from the pause or end day, and an as-needed frequency never plans a dose.

The API exposes `GET /v1/app/schedule/week?day=YYYY-MM-DD`. The Agenda keeps the protocol
list and adds a Semana mode. Each day column lists member, substance, dose, unit, time,
window, and state. A tap opens the same confirm, edit, reject, and undo actions as Hoje.
A failed read or action shows an error and a retry. At 375 px the week scrolls inside its
container.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| 001/FR-052 | Week read and Semana mode, Monday through Sunday, today marked | API test; e2e AC-052.1 |
| 001/FR-053 | Dose dialog calling the existing confirm, edit, reject, and undo routes | e2e AC-053.1 and AC-053.2 |
| 001/FR-054 | Week navigation; past stored states; future plan; pause and as-needed | API test; e2e AC-054.1..AC-054.3 |
| 001/AC-052.2 | Stored taken and rejected doses keep their chips; completed protocol adds none after its end day | e2e |
| 001/AC-052.3 | Week days come from the group calendar, not the device clock | API test with a group zone |
| 001/NFR-001 | Week container scrolls horizontally at 375 px | e2e |
| 001/NFR-002 | State is text; dose buttons are keyboard reachable; each day has a heading | e2e |

## 4. Data model

No migration. The week reads and plans `scheduled_doses` through the existing store.

## 5. Interfaces and contracts

- `GET /v1/app/schedule/week?day=YYYY-MM-DD` → `{ today, timeZone, monday, windows, days: [{ day, doses }] }`
- A missing or invalid `day` answers `400`.
- The web client calls `api.week(token, day)`.

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A future week invents doses the day plan would not create | Future days use the same active-protocol, in-use item, and frequency rules as the day plan |
| A paused protocol leaves pending doses in the week | Pause already drops pending doses from that day on; the week reads what remains |
| The device time zone shifts the columns near midnight | The week is built from the group's local day |
| The week replaces protocol management | The list stays; Semana is a second mode |

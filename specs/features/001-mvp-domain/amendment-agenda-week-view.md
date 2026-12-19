# Spec 001 amendment: Agenda week calendar view

- **Status:** Draft
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-19
- **Related:** [approved baseline](spec.md) (001/FR-010, FR-011, FR-018, FR-019, FR-038, FR-039),
  spec 011 (customer area, mobile rules), spec 016 audit finding 19 (XNU-209, XNU-226),
  decisions 0010 (assume-taken window) and 0019 (routine windows)

## 1. Problem

The Agenda today is a list of protocols; every action works there (new, edit, pause,
resume, complete, delete with confirmation, reuse). What it does not show is when each
dose falls. A person planning a week, checking a titration day, or answering "what do I
take on Thursday?" must open each protocol and reason from frequencies and weekdays.
Found in the spec 016 audit (audit.md finding 19), tracked as XNU-209.

## 2. Goals

- The Agenda offers a week view: seven days, each dose at its due time.
- Every dose shows its state: pending, taken, or skipped.
- A dose opens from the week with one tap, for the same actions the dose already allows.
- The week respects the group's time zone and the member's routine windows.
- The existing protocol list keeps every action it has today; the week view adds
  scheduling, it does not replace management.

## 3. Non-goals

- Editing protocols or doses from the week: the week opens the dose or the protocol;
  edits stay where they are today.
- New dose states, adherence math, or inventory arithmetic: the week renders the states
  and quantities 001 already defines (FR-019, FR-021).
- Shared links and the public schedule token (FR-030, FR-045) stay unchanged; this
  amendment does not add a week view to them.
- Drag-and-drop rescheduling and any dose moving between days.

## 4. Users and roles

| Role | What they need here |
| --- | --- |
| Person / group owner | See the household's week at a glance, for each member |
| Member with an account | See and open only their own doses, as 001/FR-004 requires |
| Link visitor | Nothing changes; no week view on shared links |

## 5. User scenarios

### Scenario 1: plan the week

1. The person opens Agenda and switches to "Semana".
2. They see seven day columns, today marked, each dose listed at its due time with its
   state chip.
3. Thursday has two evening doses in the same window; they tap one and it opens with
   confirm, edit, and reject, the same actions as from Hoje.

### Scenario 2: catch a missed dose

1. Yesterday's evening dose is still pending.
2. The person flips back one week and sees it pending; they tap it and confirm it.
3. Inventory deducts exactly as FR-019 says; the week chip becomes taken.

### Scenario 3: a paused protocol

1. A protocol is paused mid-week. Its doses from the pause day on no longer appear as
   pending; earlier days keep their taken and skipped states.

## 6. Functional requirements

These requirements extend the approved [baseline](spec.md). IDs continue 001's numbering
(FR-051 is the last baseline requirement).

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-052 | The Agenda has a week view beside the protocol list. The week shows seven days [PROPOSAL: Monday through Sunday, matching the member area week; the owner confirms the first day of the week], today marked, in the group's time zone. Each day lists its doses ordered by due time, each showing member, substance, dose, unit, due time, routine window when it has one, and its state: pending, taken, or skipped. | Must |
| FR-053 | A tap on a dose in the week opens that dose with the actions it already has on Hoje (confirm, edit quantity/unit/note, reject, undo), reading and writing through the same real API; a failed request shows an error with a retry. Doses belonging to another member are not opened. | Must |
| FR-054 | The person moves between weeks. Earlier weeks show doses as they fell, with their final states; the current week shows pending doses still open; later weeks show the doses the active configuration schedules, recomputed per FR-018. A paused or completed protocol contributes no doses after its pause or end day; an as-needed frequency contributes no scheduled dose; a dose with no window shows without one, exactly as FR-038 defines. | Must |

### Acceptance criteria

- **AC-052.1** — Given an active use with doses at 08:00 and 20:00 on Tuesday, when the
  person opens the week containing that Tuesday, then both doses appear on Tuesday at
  their times with member, substance, dose, unit, and state, and today is marked.
- **AC-052.2** — Given a taken dose and a skipped dose on earlier days, when the week is
  shown, then the chips read taken and skipped respectively, and no dose of a completed
  protocol appears after its end day.
- **AC-052.3** — Given the group's time zone differs from the device's, when the week is
  read near midnight, then days and dose times follow the group's time zone.
- **AC-053.1** — Given a pending dose of the person's own member, when the person taps it
  in the week, then it opens with the same actions as from Hoje, and confirming it
  deducts inventory per FR-019 and the chip becomes taken.
- **AC-053.2** — Given a request that fails, when the dose action is retried after the
  error, then the retry succeeds and the week shows the result.
- **AC-054.1** — Given a protocol paused on Wednesday, when the person views that week,
  then doses before Wednesday keep their states and no pending dose of that protocol
  appears from Wednesday on.
- **AC-054.2** — Given an as-needed frequency, when any week is shown, then no scheduled
  dose for it appears in any day column.
- **AC-054.3** — Given an active use whose schedule reaches into next week, when the
  person moves one week forward, then next week's doses appear at their times; when they
  move back past the first scheduled day, then no empty day invents a dose.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | At 375 px the week remains readable: it scrolls inside its container and never pushes the page wider than the viewport, per 011/FR-004. | 011/AC-004.1-style e2e at 375 px |
| NFR-002 | WCAG 2.1 AA holds in the week: the state is text, not color alone; every dose is reachable by keyboard; each day has a text equivalent. | Axe and keyboard e2e |
| NFR-003 | Every acceptance criterion above has a Playwright test on the real screen, API, and Postgres. | e2e suite |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Week view | The Agenda mode that renders seven days with their doses; a rendering of the schedule 001 defines, adding no new stored data. |
| Dose state chip | The visible state of a dose instance: pending, taken, or skipped, using 001's states (FR-019). |

## 9. Health data and privacy

- **Data involved:** the same dose schedule and states the Agenda already shows; the week
  view adds no new stored data.
- **Who can see it:** the same rules as the list and Hoje — a member with an account sees
  only their own doses (001/FR-004); the owner sees the household's.
- **Retention and deletion:** unchanged; the week view reads schedule data covered by
  001's export and deletion rules.

## 10. Edge cases and errors

- A day with no doses says so; it never invents doses.
- A dose due in no window shows without a window label (FR-038), including assume-taken
  closing at the end of the local day.
- A dose pending in a closed window in assume-taken mode closes as FR-003/FR-038 say; the
  week then shows it taken, including when the person flips back to earlier weeks.
- The schedule regeneration of FR-018 applies: doses the week shows for future days are
  those of the active configuration, not a frozen copy.
- A failed week read shows an error with a retry; a failed dose action shows an error
  inside the dose, per the 016 control standard.

## 11. Open questions

- **[PROPOSAL]** The week starts on Monday and runs through Sunday, matching the member
  area week; the owner confirms or changes the first day of the week.
- **[PROPOSAL]** Week navigation is free in both directions (earlier weeks keep history;
  later weeks show the generated schedule). The owner may cap how far ahead the week may
  be paged.

## 12. Changelog

| Date | Change | By |
| --- | --- | --- |
| 2026-12-19 | Draft for owner approval, from spec 016 audit finding 19 (XNU-209). | Kimi for Eduardo Almeida |

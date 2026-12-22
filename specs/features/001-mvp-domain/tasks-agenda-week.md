# Tasks 001: Agenda week calendar view

- **Spec:** [amendment-agenda-week-view.md](amendment-agenda-week-view.md)
- **Plan:** [plan-agenda-week.md](plan-agenda-week.md)
- **Last updated:** 2026-12-21

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | API test: week of a day returns Monday through Sunday, today's doses, and refuses a bad day | 001/FR-052, AC-052.1, AC-052.3 | — | New API test fails before the route exists |
| T-002 | `DoseSchedule.week`, contract, `GET /v1/app/schedule/week`, and `api.week` | 001/FR-052, FR-054 | T-001 | T-001 passes |
| T-003 | Agenda Semana mode: seven days, dose chip, open dose, confirm/edit/reject/undo, retry, week navigation | 001/FR-052, FR-053, FR-054 | T-002 | e2e |
| T-004 | e2e of AC-052.1, AC-052.2, AC-053.1, AC-053.2, AC-054.1, AC-054.2, AC-054.3, and the 375 px scroll | 001/NFR-001, NFR-002, NFR-003 | T-003 | `e2e/agenda-week.spec.ts` |
| T-005 | Retry a failed Next week and Previous week read to that exact Monday | 001/FR-054 | T-003 | `e2e/agenda-week.spec.ts` |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005

## Done when

- [x] Every FR/NFR in the amendment is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Amendment status set to Done

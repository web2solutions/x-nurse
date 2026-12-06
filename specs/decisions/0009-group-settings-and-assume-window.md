# 0009: Group settings and the assume-taken window

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp

## Context

001/FR-003 puts the name, time zone, and confirmation mode on the group. Before this decision the
time zone was stored on the account only, and the schedule read it from there. Members join a
group in 001/FR-004, so the schedule must read one clock that every member shares.

In assume-taken mode a pending dose becomes taken "at the end of its window". A window is defined
by the routine windows of 001/FR-038, which are not built yet. Without them a dose has no window
end, so a default is needed now.

Nothing in the product runs on a timer yet. A closing job would add a scheduler, its own failure
modes, and a second writer of doses.

## Decision

1. The group row holds `name`, `time_zone`, and `confirmation_mode` (`manual` or `assume`). The
   schedule, expiry, and the local day read the group's time zone. The account keeps the device
   time zone captured at sign-up, which seeds the group's time zone.
2. Until routine windows exist, a dose's window ends at the end of its local day in the group's
   time zone. A pending dose of an earlier day closes in assume mode. A dose of the current day
   never closes.
3. Closing happens when the group's schedule is read (`GET /v1/app/today`), in the same request.
   Each closed dose writes its usage entry in the same transaction, through the same database
   limit as a manual confirmation. A dose whose amount passes the item's remaining stays pending.
4. A closed dose is marked once (`auto_closed_at`). When the person undoes it, it goes back to
   pending and never closes again. Doses closed or undone in the last 7 days are listed on the
   Hoje page, so the person can still undo, confirm, or reject them.
5. Only the owner changes the group settings. Until members exist (001/FR-004), the signed-in
   account is the owner.

## Consequences

- No scheduler is needed. A dose closes no later than the next time the schedule is opened.
- Stock read before anyone opens the schedule can still include a dose that should already be
  closed. The remaining is corrected on the next read of the schedule.
- Switching to assume mode closes every pending dose of earlier days at the next read. The
  settings screen says so before the change is saved.
- When routine windows land (001/FR-038), the window end comes from the routine window and this
  default applies only to doses without one.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Window ends at the dose's due time | A dose would count as taken at the moment it is due, before the person had any chance to reject it. |
| Window ends a fixed number of hours after the due time | The number would be invented; the spec defines windows through routines, not offsets. |
| A background job closes doses | Adds a scheduler and a second writer before routines need one; reading closes the same doses. |

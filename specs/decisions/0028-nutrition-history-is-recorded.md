# 0028: The nutrition history is recorded, not recomputed

- **Status:** Accepted
- **Date:** 2026-12-17
- **Deciders:** Eduardo Almeida
- **Related specs:** 014-nutrition-follow-up, 008-nutrition

## Context

008 computes the target when a screen asks for it, from the settings, the profile, and the
latest weight. Comparing a past day with that number is wrong, because a goal changed today
would change every earlier day. The diary had a similar problem with names: it read the name
from the catalog, so a retired food lost its name in the history.

## Decision

- The target is recorded with the day it starts to apply, when today's nutrition day is read and
  when the settings are saved, only if it differs from the latest one. The target of a day is the
  latest recorded up to that day. Nothing recomputes an earlier one.
- A day before the first recorded target has no target, and the screen says so.
- A diary entry keeps the name and the scaled nutrients of the moment it was logged.
- Undoing a deletion is a delay in the client. The server deletes when asked and keeps no
  hidden copy of a deleted meal.

## Consequences

The evolution of a member can compare each day with the target of that day. Days before this
decision have no target. A member who never opens the nutrition area on the day their weight
changes gets the new target from the next day they open it. Closing the page during the undo
delay still deletes, because the client sends the pending deletion as the page is hidden.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Recompute each past day from the settings and weight of that day | The settings have no history, so the number would be invented |
| Record a target row for every day | Most rows would repeat the one before |
| Mark a deleted entry and purge it later | It keeps health data the member asked to remove |

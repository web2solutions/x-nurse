# 0040: Acceptance is one transaction, and the suggestion body is sealed

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida asked for the findings to be resolved; the options below are the safe defaults Claude Code chose, reversible by the owner
- **Related specs:** 025-personal-prescription, 002-platform-backend, 001-mvp-domain

## Context

Accepting a dose updated the newest open protocol of the whole household group, whoever
owned it and whatever its substance was. Each accepted part and the acceptance record were
separate transactions, so a failure in the middle left a half-accepted suggestion. The body
of a suggestion, which holds doses, was readable `jsonb`, while other health text is sealed.

## Decision

- A suggestion names the substance of its dose. The platform also records the protocol the
  dose was read from. Acceptance writes only to an open protocol of the accepting member that
  is that protocol, or that has that substance. The comparison ignores case, accents, and
  repeated spaces. No name refuses; more than one match refuses.
- `AcceptPrescription` in `packages/application` owns the rules. Its port runs the work inside
  one transaction that holds a lock on the suggestion row. A refusal rolls everything back.
  Its first statement takes an advisory lock per member, so the acceptances of one member run
  one after the other: no duplicate draft and no deadlock between part orders.
  There is no unique index on member and substance name: a member may keep two open protocols
  of one substance, and acceptance refuses that case instead of guessing (025/AC-006.4).
- A suggestion has a version, a SHA-256 digest of its body. The board returns it and the
  acceptance sends it back. A board read recomputes the open platform suggestion in place, so
  without the version one screen could accept values that only another screen showed.
- The body is sealed with `HealthFieldVault` in the new column `body_sealed`.
- The migration only adds. SQL has no key, so it cannot seal older rows, and clearing them
  would drop suggestions a Coach or a professional already sent. The API seals older rows in
  small batches when a board is read, in a transaction that holds no other row. A readable body on a row wins over a sealed one, because
  only an API older than this decision writes it.

## Consequences

- A dose suggested before this decision, without a substance, stays visible and its dose part
  can no longer be accepted; the author sends it again with the name.
- `body` is dropped by a later migration, once no row uses it.
- An API older than this decision cannot read a sealed row. Rolling the API back past this
  point needs a forward fix instead.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Clear older rows, as 002/T-114 did for dose notes | It would delete suggestions the member has not decided on. |
| Pick the newest matching protocol when several match | It guesses where a dose goes. |
| Keep the parts in separate transactions and make them repeatable | A failure would still show a half-accepted suggestion. |

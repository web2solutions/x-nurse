# 0016: Accepting an invitation serializes and the emptied group is removed

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Eduardo Almeida (owner, XNU-96)
- **Related specs:** 001-dominio-mvp (FR-004, AC-004.1), 009-interface-experience

## Context

Decision 0011 decided that when an account accepts an invitation, "the empty group row stays,
holding no rows." Kimi's review of the invitation implementation (PR #38, T-106, XNU-96)
found two problems with that state:

1. `accept_invitation` checked `account_has_data` without serializing against a concurrent
   insert into the accepting account's own group (an item, a protocol, or a member). A racing
   insert could land after the check and leave rows in a group that ends with no account.
2. Groups emptied by earlier accepts stayed in the database with no account, no members, and
   no invitations.

## Decision

1. `accept_invitation` takes `FOR UPDATE` on the accepting account's own `groups` row before
   the `account_has_data` check.
2. Every insert into `inventory_items`, `protocols`, or `members` fires the
   `lock_group_for_insert` trigger, which takes `FOR SHARE` on the group's row **first** and
   refuses the insert when the lock finds no row. In `READ COMMITTED` a lock that waits on a
   committing accept sees the row deleted once the wait ends, so the re-check after the lock —
   not an `EXISTS` before it — is what closes the race: a committing accept deletes the group
   before the waiting insert re-checks it (the insert fails); a committing insert is seen by
   the accept's `account_has_data` check (the accept refuses). No interleaving leaves rows in
   a group that has no account.
3. `accept_invitation` deletes the emptied `groups` row, and the migration removes group rows
   that already have no account and no rows in any group-owned table. The invariant is: no
   group row exists without an account, unless rows orphaned by the old race still reference
   it — those groups are kept, not deleted out from under their rows.

This supersedes decision 0011's sentence "The empty group row stays, holding no rows." 0011
stays otherwise in force. It is implemented in
`20261209040000-invitation-accept-serialization.cjs` (XNU-96).

## Consequences

- The group list and backoffice counts stop accumulating emptied groups.
- Sign-up keeps working: the trigger runs as its owner (like `accept_invitation`), because
  `app_auth` inserts the owner member with no `app.group_id` set and would see no group row.
- Inserts into the three group tables take one extra row lock; the lock order (groups row
  first) matches `accept_invitation`, so no new deadlock cycle is introduced.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep the empty group row and only add the locks | Leaves the emptied groups behind, which is the second half of XNU-96. |
| Lock the groups row in each store's insert path instead of a trigger | The API sets `app.group_id` per transaction, but the database is the only layer that sees every insert path, including future ones. |
| Refuse the insert only when the account no longer belongs to the group | Racy by itself; the `FOR SHARE`/`FOR UPDATE` pair is what serializes the check against the accept. |

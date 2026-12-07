# 0011: Members, the single-use invitation, and what a linked member sees

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp (FR-004, AC-004.1)

## Context

001/FR-004 gives the group members with a name, a role (owner, dependent, partner, or child),
notes, and an active flag. The owner is the member linked to the account. A dependent can receive
a single-use invitation, and a member with an account sees and changes only their own doses and
their own progress.

Before this decision, an account and its group were one thing. Sign-up created both. A cycle's
`protocols.member_id` held the account id of the person who saved the item, so a member without
an account could not own a cycle.

The spec does not say:

- what happens to the accepting account's own group;
- who may manage members and invitations;
- how long an invitation lives;
- what a linked member may read besides their doses.

## Decision

1. **Members table.** A `members` row belongs to one group: `name` (1 to 80 characters), `role`,
   `notes` (up to 500), `active`, and an optional `account_id`, unique across the table. Sign-up
   creates the owner member, linked to the new account and named after the e-mail's local part.
   The migration creates one for every existing account.
2. **A cycle belongs to a member.** `protocols.member_id` now holds a `members.id`. The migration
   rewrites each existing value from the account id to that account's owner member. The doses of
   a cycle belong to its member.
3. **Owner-only administration.** Only the owner manages the group: its settings, members,
   invitations, inventory, and protocols. The API refuses anyone else with 403 `owner_only`. A
   route is owner-only unless it names the member routes it opens.
4. **What a linked member sees.** A linked member signed in with their own account reads only the
   doses of cycles whose member they are. They confirm, reject, and undo only those doses: the
   Hoje list and the dose routes. Any other dose answers 404, so its existence does not leak.
5. **Single-use invitation.** The owner creates an invitation for an active member that has no
   account and is not the owner.
   - The invitation is a random 32-byte token. Only its SHA-256 hash is stored.
   - It expires after 7 days.
   - A new invitation for the same member revokes the earlier open one.
   - The owner copies the link `/convite/<token>` from the screen. Sending it by e-mail stays out
     of this slice.
6. **Accepting moves the account.** A signed-in account accepts the invitation once. The member
   is linked to that account, and the account moves into the inviting group.
   - The account's own group is accepted only while it holds nothing but its owner member: no
     inventory items, no protocols, and no other members. Otherwise the answer is
     `account_has_data`, so no data is orphaned.
   - The empty group's owner member is deleted. The empty group row stays, holding no rows.
   - The acceptance runs as `app_auth`, because the token belongs to another group than the
     caller's.

## Consequences

- An account belongs to exactly one group, so every existing `withGroup` query keeps its meaning.
- A person who already recorded data cannot join another group until that data is gone. Moving
  data between groups is left to a later feature, if the owner asks for it.
- The member's progress (001/FR-023) reads the same member link when T-115 lands.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| An account in several groups, with a group switcher | Every query and session would need a selected group; FR-004 does not ask for it. |
| Merge the accepting account's data into the inviting group | It silently moves inventory and history between households. |
| Invitation sent only by e-mail | It needs the member's e-mail, which FR-004 does not list; a copied link works for every member. |

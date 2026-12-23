# 0037: A consenting client keeps their own records

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** Eduardo Almeida
- **Related specs:** 025-personal-prescription, 001-mvp-domain, decision 0011

## Context

Decision 0011 puts an account in exactly one household group. An account that already
holds inventory, protocols, or other members cannot join another group. The owner now
wants a Coach to add clients who already follow that Coach, with the client's consent,
and those clients already have their own records.

## Decision

The Coach supervision group is a separate link between the Coach account and the
client account. The client consents before the link is in force. The client's
household group, inventory, protocols, diary, and training stay on the client's
account. Nothing is merged into the Coach's household stock.

Decision 0011 stays accepted for household members. Its one-group rule and its refusal
of an account that already holds data are superseded only for this Coach link.

## Consequences

- A client with existing records can consent to a Coach without deleting those records.
- The Coach reads the supervision records of a consenting client and does not take
  ownership of the client's household group.
- Ending consent stops new suggestions and new supervision reads.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Move the client account into the Coach household group | Decision 0011 would refuse a client who already recorded data, and moving the account would mix households. |
| Merge the client's inventory into the Coach group | The client keeps their own records. |
| Let the Coach add a client without consent | The owner required consent. |

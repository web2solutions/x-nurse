# 0012: The profile belongs to the member, and its health fields are sealed

- **Status:** Accepted
- **Date:** 2026-12-07 (revised 2026-12-08 after the review of PR #49)
- **Deciders:** Eduardo Almeida (owner), Claude Code
- **Related specs:** 001-dominio-mvp (FR-002, AC-002.1, NFR-001, NFR-005), 002-backend-plataforma (T-114), 004-modelo-dados (Profile), 008-nutricao (FR-005, FR-006, FR-015, T-101)

## Context

001/FR-002 lists the profile's fields. 004's `profile.schema.json` notes a gap: spec 001 does not
say which record owns the profile. 001/NFR-001 requires the health profile fields to be encrypted
at rest. 002/T-114 added `HealthFieldVault`, a key ring (`HEALTH_FIELD_KEYS`) that seals a value
with its own data key under a named master key, so a rotation adds a key while old values still
open. Spec 008 (T-101) needed sex, birth day, height, and activity before this slice existed and
stored them in plain columns of `member_profiles`, one row per account, noting that the profile
work would extend or replace that table. Decision 0011 lets an invitation move an account into
another group, so whatever owns the profile must survive that move.

## Decision

- **Owner.** A profile belongs to a member (`profiles.member_id`, one row per member). The
  display name is the member's name, so the group's member list and the profile never disagree.
  In this slice a person reads and edits only their own profile, through `GET` and
  `PUT /v1/app/profile`. That is open to any signed-in member, owner or linked.
- **Sealed at rest.** Weight, height, biological sex, date of birth, goals, and health notes are
  sealed together as one value with `HealthFieldVault` under `HEALTH_FIELD_KEYS`, the same key
  ring that seals dose notes. There is one secret for all health data, not one per feature.
  Contact e-mail, mobile phone, activity level, and training type are stored in plain columns.
- **Private to the account.** The row policy needs the group and an account that owns the
  member. Another member of the same group reads no row, not even ciphertext, as with the
  nutrition tables (008/FR-015).
- **One store of truth.** Nutrition reads and writes sex, birth day, height, and activity through
  this profile; a save from the nutrition screen changes only those four and keeps the rest.
  `member_profiles` is dropped. Its rows were pre-launch development data in plaintext, and SQL
  cannot seal them because the keys never reach the database, so the cutover drops them instead of
  carrying plaintext health data along (the same choice as 002/T-114 for dose notes).
- **Limits** (001/AC-002.1, NFR-005):
  - Display name: 1 to 80 characters.
  - Goals: up to 500 characters. Health notes: up to 1000 characters.
  - Weight: above 0 and up to 700 kg. Height: above 0 and up to 300 cm.
  - Date of birth: a real day from 1900-01-01 to today in the group's time zone.
  - Contact e-mail: at most 254 characters and must look like an address. Mobile phone: at most
    30 characters.
  - The screen reads a decimal comma (`72,5`) as 72.5.
  - A field left empty is stored as no value, not as an empty string.
  - A refused save stores nothing.
- **Invitation.** When an account accepts an invitation, its profile moves with it to the member
  it becomes. `accept_invitation` re-points the profile before it deletes the old group's members.

## Consequences

- A database dump or a read with SQL access shows ciphertext for the health fields, not values.
- Losing a key of `HEALTH_FIELD_KEYS` makes the values it sealed unreadable, and a ring without
  that key fails closed. The ring has to be backed up with the other production secrets. A
  rotation adds a key at the end of the ring; the next save of a profile seals it with that key.
- The nutrition inputs are sealed now as well, so 001/NFR-001 holds for every copy of the health
  fields. Account deletion removes the profile through the nutrition data purge.
- An owner editing a dependent's profile is not in this slice. When it is added, it reuses the
  same table and the owner-only gate.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Profile on the account | A dependent without an account could never have weight or notes, and progress (T-115) is per member |
| Plain columns, encrypt later | 001/NFR-001 requires encryption at rest now, and the key ring already exists |
| A separate `HEALTH_DATA_KEY` for the profile | Two secrets for the same class of data, and the profile would have no rotation |
| Keep `member_profiles` for nutrition | Two stores of the same health fields, one of them plaintext |
| Group-wide row policy | Any member of the group could read another member's contact data and ciphertext |
| Postgres `pgcrypto` with the key in the session | The key would travel to the database in SQL and could end up in its logs |

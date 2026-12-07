# 0012: The profile belongs to the member, and its health fields are sealed

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Eduardo Almeida (owner), Claude Code
- **Related specs:** 001-dominio-mvp (FR-002, AC-002.1, NFR-001, NFR-005), 004-modelo-dados (Profile)

## Context

001/FR-002 lists the profile's fields. 004's `profile.schema.json` notes a gap: spec 001 does not
say which record owns the profile. 001/NFR-001 requires the health profile fields to be encrypted
at rest. The adapters already have an envelope (`sealHealth`, `openHealth`, AES-256-GCM with a
data key wrapped by a master key) that nothing used. Decision 0011 lets an invitation move an
account into another group, so whatever owns the profile must survive that move.

## Decision

- **Owner.** A profile belongs to a member (`profiles.member_id`, one row per member). The
  display name is the member's name, so the group's member list and the profile never disagree.
  In this slice a person reads and edits only their own profile, through `GET` and
  `PUT /v1/app/profile`. That is open to any signed-in member, owner or linked.
- **Sealed at rest.** Weight, height, biological sex, date of birth, goals, and health notes are
  sealed with the envelope. Each profile has its own data key, which is wrapped by the
  `HEALTH_DATA_KEY` master key (32 random bytes, base64, required at start-up like
  `OPERATOR_SECRET_KEY`). Contact e-mail, mobile phone, activity level, and training type are
  stored in plain columns.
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
- Losing `HEALTH_DATA_KEY` makes the sealed fields unreadable. The key has to be backed up with
  the other production secrets. Rotating it means re-wrapping each profile's data key; that is
  out of scope here.
- Other checkouts need `HEALTH_DATA_KEY` in their `.env`. `pnpm dev` appends a generated key when
  it is missing, and the API refuses to start without one and names the variable.
- An owner editing a dependent's profile is not in this slice. When it is added, it reuses the
  same table and the owner-only gate.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Profile on the account | A dependent without an account could never have weight or notes, and progress (T-115) is per member |
| Plain columns, encrypt later | 001/NFR-001 requires encryption at rest now, and the envelope already exists |
| Postgres `pgcrypto` with the key in the session | The key would travel to the database in SQL and could end up in its logs |

# Decision 0025: Customer files in Postgres, sealed, behind signed grants

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** Eduardo Almeida (direct order of 2026-12-13), recorded by Kimi
- **Related:** spec 012, decision 0005, decision 0012, 001/NFR-001

## Context

Spec 012 adds customer uploads: progress photos and lab result files (photos and PDFs, up to
5 MB). They are health data and must be encrypted at rest (001/NFR-001, decision 0012). The
product has no object-storage service today; the API speaks JSON only and caps request bodies
at 1 MiB.

## Decision

- Files live in a `group_files` Postgres table behind the group's row-level security. The byte
  content is base64-encoded and sealed with the health-field key ring (decision 0012), so the
  stored column holds only the envelope.
- Uploads travel as base64 inside the JSON body. The API body cap rises from 1 MiB to 8 MiB so
  a 5 MB file fits; anything larger still gets 413 (ASVS 4.2.2). The 5 MB file cap is enforced
  again in the schema and the store.
- Downloads go through `GET /v1/app/files/:id?grant=…`. The grant is the HMAC token of
  `file-grant.ts`, signed with the access-token secret, bound to the group and the file, and
  valid for one hour. Authenticated reads issue grants; the file route only validates them.

## Alternatives considered

- **Object storage (S3-style) with presigned URLs:** the classic shape, rejected for now —
  a new external service, credentials, and lifecycle rules for one 5 MB class of files is not
  the smallest design (constitution VII). The grant abstraction leaves the door open: a future
  decision can move the bytes without changing the routes.
- **Multipart uploads:** rejected — the API is JSON-only by design, and a second body parser
  adds surface without need at these sizes.

## Consequences

- Rows stay under ~7 MB of sealed text; backups and deletion inherit the database rules, and
  account deletion removes the files with the group cascade (001/NFR-002).
- The grant secret is the access-token secret; rotating it invalidates outstanding grants,
  which expire in one hour anyway.

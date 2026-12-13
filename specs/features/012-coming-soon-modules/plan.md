# Plan 012: Customer area coming-soon modules

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Kimi for Eduardo Almeida
- **Last updated:** 2026-12-13

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 012 approved by the owner's direct order of 2026-12-13 |
| II. Spec is source of truth | Pass | Plan, tasks, and code trace 012/FR-xxx |
| III. Testable requirements | Pass | Every FR has ACs with automated tests |
| IV. Traceability | Pass | IDs flow spec → plan → tasks → tests → commits |
| V. Explicit uncertainty | Pass | No open markers; scope cuts are written as non-goals |
| VI. Health data is sensitive | Pass | §9 of the spec; sealing and RLS below |
| VII. Simplicity | Pass | Files live in Postgres sealed (decision 0025); no new service |
| VIII. Decisions are recorded | Pass | Decision 0025 records file storage and grants |
| IX. Public artifacts stay neutral | Pass | No external product named |

## 2. Approach

Five vertical slices share one migration, one file store, and one controller family. The domain
rules that already exist in `packages/domain` (spending totals, protocol lifecycle, protocol
calendar) are reused; new business rules live in new classes, never in exported free functions
(architecture test).

- **Database:** one migration `20261213100000-coming-soon-modules.cjs` adds the protocol detail
  columns, `dose_adjustments`, `weight_records.note`, `progress_photos`, `lab_results`,
  `lab_result_values`, `orders`, `order_items`, `protocol_links`, `calendar_tokens`,
  `group_files`, and `inventory_items.cost_usd`. Group tables get the standard group RLS
  policy; `protocol_links` and `calendar_tokens` additionally get a public SELECT policy for
  `app_public` restricted to active rows, so the public routes never run as a customer.
- **Application:** new use-case classes `ProtocolDesk` (detail fields, adherence, adjustments),
  `ProgressBook` (weight records and photos), `LabBook` (results and files), `OrderDesk`
  (orders, receiving, spending, rate), and `SharingDesk` (links and tokens). Ports are
  interfaces; Postgres adapters implement them, sealing health fields through the existing
  `HealthFieldVault`.
- **API:** one controller per slice in `apps/api`, wired in `container.ts`; contracts in
  `packages/contracts` with zod schemas, paths, and `ApiClient` methods. Files are uploaded as
  base64 JSON (the API is JSON-only) and downloaded through `GET /v1/app/files/:id?grant=…`
  with the HMAC grant of `file-grant.ts`, signed with the access-token secret, expiring in one
  hour. The JSON body cap rises from 1 MiB to 8 MiB so a 5 MB file fits (decision 0025).
- **Web:** five new pages replace the placeholders; two public pages (`/p/protocolo/:token`,
  `/p/agenda/:token`) sit outside the session gate. The `poc` badges leave `shell.tsx`. All
  numbers and dates use `Intl.NumberFormat`/`Intl.DateTimeFormat` pt-BR.
- **Seed:** a new `modules-demo.ts` in `tools/seed`, called from the existing entrypoint after
  `UsageDemo`, fills the five `cliente*@x-nurse.test` accounts idempotently.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `protocols` columns + `ProtocolDesk.updateDetail` + `PATCH /v1/app/protocols/:id` | PGlite flow test; e2e |
| FR-002 | `protocols.tsx` page over the existing schedule routes | e2e |
| FR-003 | `ProtocolDesk.adherence` + `GET /v1/app/protocols/:id/adherence` | PGlite flow test (AC-003.1) |
| FR-004 | `dose_adjustments` + `DoseSchedule.edit` hook + `GET …/adjustments` | PGlite flow test (AC-004.1) |
| FR-010 | `weight_records.note` + `ProgressBook` + routes | PGlite flow test (AC-010.x) |
| FR-011 | `group_files` + `progress_photos` + grant route | PGlite flow test (AC-011.1) |
| FR-012 | `progresso.tsx` compare mode | e2e (AC-012.1) |
| FR-013 | `progresso.tsx` + member scoping in `ProgressBook` | e2e + flow test (AC-013.1) |
| FR-020 | `lab_results` + `LabBook` validation | PGlite flow test (AC-020.x) |
| FR-021 | `exames.tsx` + file grant download | e2e (AC-021.1) |
| FR-030 | `orders` + `OrderDesk` state machine | PGlite flow test (AC-030.2) |
| FR-031 | `OrderDesk.receive` → arriving items | PGlite flow test (AC-030.1) |
| FR-032 | `OrderDesk.spending` + `inventory_items.cost_usd` | PGlite flow test (AC-032.1) |
| FR-033 | `GET /v1/app/exchange-rate` + pt-BR rendering | flow test + e2e (AC-033.1) |
| FR-040 | `protocol_links` + public route and page | flow test + e2e (AC-040.1) |
| FR-041 | `calendar_tokens` + public feed route and page | flow test + e2e (AC-041.1) |
| FR-042 | `compartilhar.tsx` + owner-only guards | e2e (AC-042.1) |
| NFR-001 | vault sealing + RLS policies | direct-read assertions in flow tests |
| NFR-002 | controller guards + scoped stores | flow tests per route |
| NFR-003 | labels, roles, focus | e2e markup checks |
| NFR-004 | Intl pt-BR | e2e text assertions |
| NFR-005 | zod + size and type checks | validation tests |

## 4. Data model

Migration `20261213100000-coming-soon-modules.cjs`:

- `protocols`: `+ description text (≤500)`, `+ notes text (sealed envelope, ≤1000 plain)`,
  `+ planned_end date`.
- `dose_adjustments(id, group_id, protocol_id → protocols ON DELETE CASCADE,
  previous_dose_mg, new_dose_mg, previous_frequency, new_frequency, reason CHECK, note text
  sealed, effective_on date, created_at)`.
- `weight_records`: `+ note text (sealed)`.
- `progress_photos(id, group_id, member_id, local_day, angle CHECK front/side/back,
  file_id → group_files, note text sealed, created_at)`; one row per member+day+angle
  (replacing keeps history simple: the old photo's file is deleted).
- `lab_results(id, group_id, member_id, collected_on date, source CHECK photo/pdf/typed,
  file_id → group_files NULL, created_at)`.
- `lab_result_values(id, result_id ON DELETE CASCADE, analyte text ≤80, value text sealed,
  unit text ≤20, position int)`.
- `orders(id, group_id, ordered_on date, state CHECK open/in_transit/received/cancelled
  DEFAULT 'open', notes text ≤500, created_at)`; `order_items(id, order_id ON DELETE CASCADE,
  product_id → products, product_name text, quantity numeric >0 ≤10000, content_mg numeric ≥0,
  cost_usd numeric ≥0 ≤1000000, inventory_item_id → inventory_items NULL, position int)`.
- `inventory_items`: `+ cost_usd numeric ≥0 NULL`, `+ order_item_id uuid NULL`.
- `protocol_links(id, group_id, protocol_id ON DELETE CASCADE, token text UNIQUE, active
  boolean DEFAULT true, created_at)`; partial unique index one active per protocol.
- `calendar_tokens(id, group_id, token text UNIQUE, active boolean DEFAULT true, created_at)`;
  partial unique index one active per group.
- `group_files(id, group_id, kind CHECK lab_result/progress_photo, content_type text,
  size_bytes int ≤ 5242880, sealed text, created_at)` — `sealed` is the vault envelope of the
  base64 bytes.

RLS: the group policy of `20261208020000` on every group table; `protocol_links` and
`calendar_tokens` get `…_public` SELECT policies `USING (active)` for `app_public`; the public
feed queries run as `app_public` and join only the released columns.

## 5. Interfaces and contracts

New contract modules `progress.ts`, `labs.ts`, `orders.ts`, `sharing.ts`, and additions to
`schedule.ts`, each with zod input/output schemas, paths, and `ApiClient` methods:

- `GET/PATCH /v1/app/protocols/:id` (detail fields), `GET /v1/app/protocols/:id/adherence`,
  `GET /v1/app/protocols/:id/adjustments`.
- `GET /v1/app/progress?memberId=`, `PUT /v1/app/progress/:day`, `DELETE /v1/app/progress/:day`,
  `POST /v1/app/progress/:day/photos`, `DELETE /v1/app/progress/photos/:id`.
- `GET /v1/app/exams?memberId=`, `POST /v1/app/exams`, `PUT /v1/app/exams/:id`,
  `DELETE /v1/app/exams/:id`, `GET /v1/app/exams/:id`.
- `GET /v1/app/orders`, `POST /v1/app/orders`, `POST /v1/app/orders/:id/ship|receive|cancel`,
  `GET /v1/app/spending`, `GET /v1/app/exchange-rate`.
- `GET /v1/app/sharing`, `POST /v1/app/protocols/:id/share`,
  `POST /v1/app/sharing/links/:id/revoke`, `POST /v1/app/sharing/calendar`,
  `POST /v1/app/sharing/calendar/revoke`.
- `GET /v1/app/files/:id?grant=` (bytes with content-type).
- `GET /v1/public/protocol-links/:token`, `GET /v1/public/calendar/:token` (no session).

Errors follow the house shape `{ code, fields }`: `validation_failed`, `not_found`,
`owner_only`, `state_unchanged`, `not_editable`, `unit_not_allowed`, `file_too_large`,
`file_type`, `weight_missing`, `photo_count`, `payload_too_large`.

## 6. Security and privacy

- Every store runs inside `withGroup` (RLS) with the caller's group; public reads run as
  `app_public` against active-only policies.
- Sealed at rest through `HealthFieldVault`: protocol notes, adjustment notes, weight notes,
  lab values, and file bytes (base64 inside the envelope).
- File downloads need a one-hour HMAC grant bound to the group and path (`file-grant.ts`);
  grants are issued on authenticated reads only.
- Owner-only mutations return `owner_only`; a linked member's `memberId` is forced to their own
  member on progress and exam reads and writes.
- Uploads: MIME allow-list and 5 MB cap in the schema and in the store; the 8 MiB body cap
  keeps 413 for anything larger (ASVS 4.2/13.2).
- No course-of-action text anywhere in the exams module (constitution VI).

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| 8 MiB body cap weakens DoS bounds | Still bounded; per-route work unchanged; ASVS 4.2.2 documented in decision 0025 |
| Receiving an order creates cycles by accident | Arriving items are inserted by a dedicated store method that never touches protocols |
| Sealed base64 photos bloat rows | 5 MB cap; files table separate from the record tables |
| PR #133 lands mid-work and conflicts | Rebase on origin/main; switch pages to `format.ts` when it exists |

## 8. Decisions

- [0025 Customer files in Postgres, sealed, behind signed grants](../../decisions/0025-customer-files-sealed-postgres.md)

## 9. Rollout

One migration, applied by `bun run db:migrate`; no backfill (new columns are nullable). The
seed gains demo data for the five modules; running it again is a no-op. Rollback: revert the
deploy and run the migration `down`.

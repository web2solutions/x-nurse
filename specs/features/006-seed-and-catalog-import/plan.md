# Plan 006: Seed and catalog import

- **Spec:** [spec.md](spec.md) (Implementing; approved on 2026-12-06)
- **Status:** Approved
- **Author:** Claude for Eduardo Almeida
- **Last updated:** 2026-12-28 (XNU-231 evidence reconciliation)

## Current implementation boundary

This remains the approved design, not a claim that every component below exists.
The current command is `bun run seed`, using the pinned Bun runtime of spec 010;
the `pnpm` and Node 22 examples below describe the original 2026-12-06 plan and
are not current setup commands. Use the root scripts and `.bun-version` for execution.

The approved 006/FR-021 and 006/FR-022 amendment permits the compound and food files;
006/FR-024 adds the SARM, supply and stack files. The compound and food stages commit
separately and recover by an idempotent re-run under 006/FR-021. That exception does
not prove whole-run atomicity for every other step or retire the remaining source,
image, checklist, force, password and preflight requirements. Their concrete closing
work and evidence remain in tasks.md under XNU-231.

The original production refusal is subject to the later explicit own-server demo
exception in 006/FR-023 and 035/FR-004. Production without `DEMO_PASSWORD` omits
demo accounts; that separate server password must never be the fixed local password.
No production invocation or runtime change is part of this documentation audit.

The current glossary CLI imports Portuguese definitions and leaves English names
empty. It is partial evidence for glossary persistence, not the complete bilingual
vocabulary seeder of 006/FR-019. The current import-run test proves status/counts and
an audit record; equal start/end timestamps do not measure elapsed duration. Keep
006/T-019, 006/T-020 and 006/T-025–T-027 open until their stated verification passes.

This plan describes how the approved seed and catalog import spec is built. It adds no behavior the spec does not ask for. Code follows decision 0005: object-oriented classes outside React, SOLID, interfaces only at hexagonal ports, OWASP ASVS level 2.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 006 is Approved. |
| II. Spec is source of truth | Pass | Every design element below cites its requirement. |
| III. Testable requirements | Pass | Each requirement maps to a unit, integration, or CLI test. |
| IV. Traceability | Pass | Tasks cite FR, NFR, and AC ids. |
| V. Explicit uncertainty | Pass | Spec 006 has no open question. Cross-spec dependencies are listed in §7. |
| VI. Health data is sensitive | Pass | Catalog data is not personal. The test customer's data is fictitious and created only outside production. |
| VII. Simplicity | Pass | One CLI, one transaction per run, no sync service, no queue. Interfaces only where a fake replaces a real system in tests. |
| VIII. Decisions are recorded | Pass | Decision 0005 covers the catalog source and the seed. |
| IX. Public artifacts stay neutral | Pass | The deny list and the checklist stay outside the repository; no confidential term appears in code, tests, or fixtures. |
| X. Linear is the task source | Pass | Work is tracked under XNU-32 and the M2 issues. |
| XI. Code standard and security | Pass | Classes with constructor injection; ASVS controls in §6. |

## 2. Approach

A new workspace package `tools/seed` holds a command-line program, `pnpm seed`. Before any write, it runs a `PreflightCheck` that also exists alone as `pnpm seed --check`. The check passes only when all of these hold:

- x-synth is reachable;
- every expected table and field exists, including the supplement table;
- the deny list and the checklist are readable and not empty;
- the database is at the latest migration;
- the environment is valid.

If any check fails, the program lists every failure and writes nothing. Its composition root builds one `SeedRunner` and gives it the environment, the ports, and the options (`--with-accounts`, `--force`).

`SeedRunner.execute()` runs these steps in order inside one database transaction (NFR-001):

1. `EnvironmentGuard` reads `APP_ENV` (`local`, `test`, `production`). It refuses account seeding in production (FR-014).
2. `XSynthCatalogSource` reads every needed x-synth table through a read-only API key (NFR-004): `Product Catalog`, the supplement table, `Product Categories`, blend links, `Molecule Descriptions`, and image references. If x-synth is unreachable or the supplement table is missing, the run stops before any write (spec §10, FR-006).
3. `CatalogImporter` turns each source record into an import candidate:
   - `ProductMapper` keeps only the fields of spec §8 (FR-004, FR-005). It sets the type from the source table (FR-006) and records the content origin and import time (FR-007).
   - `RichTextSanitizer` cleans every rich text against an allowlist (FR-008).
   - `DenyListGuard` rejects a record whose stored text contains a confidential term (FR-009).
4. The importer then compares each candidate with the database by slug and former slugs (FR-002). The result is one of five outcomes:
   - created;
   - updated;
   - unchanged, when the stored source hash is equal;
   - skipped, when an operator edited the product after its last import and `--force` is absent (FR-010);
   - rejected.
5. `ImageImporter` fetches each image and checks it. It then stores the image under a content-addressed key, so a re-run creates no copy (FR-018).
6. `GlossarySeeder` creates draft terms from the catalog vocabulary (FR-019).
7. `ChecklistVerifier` compares the result with the private checklist. If any slug is missing, the transaction is rolled back (FR-011).
8. With `--with-accounts` outside production, `AccountSeeder` creates the test super admin and the test customer (FR-012, FR-013, FR-015, FR-020).
9. `ImportRunRecorder` writes the import run to the audit log (FR-017). The CLI prints the `ImportReport` (FR-001).

Every class receives its collaborators through the constructor. Ports have a real adapter and a test fake: catalog source, image source, file storage, repositories, audit log, deny list, checklist, clock, and password generator. Everything else is a concrete class.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `SeedRunner`, `ImportReport` with created, updated, unchanged, skipped, and rejected counts and reasons | CLI integration test on an empty database |
| FR-002 | Match by `slug` and `product_former_slug`; `source_hash` comparison | Integration: second run reports only unchanged; former slug keeps the id |
| FR-003 | `XSynthCatalogSource`; x-synth published state maps to published or draft | Unit with a source fake; adapter contract test against recorded x-synth responses |
| FR-004 | `ProductMapper` to the spec §8 model; reconstitution table and protocol tiers as validated JSON | Unit: rows equal the source rows |
| FR-005 | Mapper allowlist of fields. Variant identity, stock, markup, supplier, organization, raw cycle-cost text, memo, and source map never become a candidate. The computed cycle estimate is stored and labeled an estimate | Unit plus a database scan for planted values, and a scan that the estimate has no variant code |
| FR-006 | Source table sets the type; supplement table required | Unit; missing table fails the run |
| FR-007 | `content_origin` and `imported_at` on product | Unit |
| FR-008 | `RichTextSanitizer` (allowlist on top of `sanitize-html`) | Unit with hostile markup |
| FR-009 | `DenyListGuard` reading a file outside the repository (`SEED_DENY_LIST_PATH`); report names the field only | Unit with a test-only deny list |
| FR-010 | `last_operator_edit_at` versus `imported_at`; `--force` overwrites and audits the previous version | Integration of both paths |
| FR-011 | `ChecklistVerifier` reading `SEED_CHECKLIST_PATH`; failure rolls back | Integration: database unchanged after a failure |
| FR-012 | `AccountSeeder` creates the operator, account, group, member, sample inventory, and protocol through the use cases of specs 001 and 003 | Integration |
| FR-013 | Passwords from `SEED_ADMIN_PASSWORD` and `SEED_CUSTOMER_PASSWORD`, else generated with 24 random bytes and printed once to standard output, never to the logger | Unit plus a log capture test |
| FR-014 | `EnvironmentGuard` | Unit: production with `--with-accounts` refuses |
| FR-015 | Test super admin created with `second_factor_required = true` | Integration with spec 003 sign-in |
| FR-016 | Category names in English and Portuguese | Unit |
| FR-017 | `ImportRunRecorder` writes the actor, time, source, and counts to the audit log | Integration |
| FR-018 | `ImageImporter`: magic-byte check (JPEG, PNG, WebP), 5 MB limit, re-encode to strip metadata, content-addressed key | Unit with bad, large, and good images |
| FR-019 | `GlossarySeeder` from categories, guide categories, classes, routes, regulatory statuses, and grades; match by slug; never overwrite a definition | Integration of AC-019.1 |
| FR-020 | Fixed test addresses in `AccountSeeder` | Unit |
| NFR-001 | One transaction per run; images are written content-addressed before commit and are harmless if unused | Integration with an injected failure mid-run |
| NFR-002 | Duration in the report | Unit |
| NFR-003 | Secrets only from the environment; the logger redacts them; the secret scan runs in CI | Log scan test and `pnpm secrets` |
| NFR-004 | Read-only x-synth key | Review of the key scope, recorded in the security checklist |

## 4. Data model

New or changed tables, one migration per aggregate (M1 conventions). The catalog tables are global, not group-scoped. Writes go through the `app_jobs` role.

- `product_category`: `id`, `slug` (unique), `name_en`, `name_pt`, `color`.
- `product`:
  - identity: `id`, `slug` (unique), `type` (`peptide` or `supplement`), `category_id`, `lifecycle` (`draft`, `published`, `archived`);
  - chemistry and classification: the spec §8 identity, chemistry, classification, and usage-fact columns;
  - tables: `reconstitution_table` (JSONB), `protocol_tiers` (JSONB), `literature_references` (JSONB; `references` is a reserved SQL word);
  - provenance: `content_origin`, `imported_at`, `source_hash`, `last_operator_edit_at`.
- `product_former_slug`: `product_id`, `slug` (unique).
- `product_text`: `product_id`, `locale` (`en` or `pt`), `field` (one of the guide texts of spec §8), `body` (sanitized). Primary key: `product_id`, `locale`, `field`.
- `product_blend_component`: `blend_id`, `component_id`, `amount`.
- `molecule_description`: `product_id`, `locale`, `structure_version`, `key`, `body`.
- `product_image`: `product_id`, `position`, `storage_key`, `content_type`, `width`, `height`.
- `glossary_term`: `id`, `slug` (unique), `name_en`, `name_pt`, `definition_en`, `definition_pt`, `lifecycle`, `source` (`catalog-vocabulary` or `operator`).
- Import runs are rows of the existing audit log (`audit_events`), action `catalog.import`. No new table.

`schemas/entities/` gains or updates `product`, `product-category`, `product-text`, `product-image`, and `glossary-term` (XNU-35).

## 5. Interfaces and contracts

Command:

```
pnpm seed [--check] [--with-accounts] [--force] [--json]
```

Environment variables:

- `APP_ENV`, `DATABASE_URL`;
- `XSYNTH_API_KEY`, `XSYNTH_BASE_ID`;
- `SEED_DENY_LIST_PATH`, `SEED_CHECKLIST_PATH`;
- optional `SEED_ADMIN_PASSWORD` and `SEED_CUSTOMER_PASSWORD`.

The deny list and the checklist are UTF-8 files with one entry per line. They are kept in the owner's private folder, never in the repository.

Report, printed as text and also as JSON with `--json`:

```
created: 12  updated: 3  unchanged: 88  skipped: 1  rejected: 2  duration: 41s
rejected  <slug>  field <name> matched the deny list
rejected  <slug>  duplicate slug in source
skipped   <slug>  edited by an operator after the last import
image     <slug>  #2 skipped: not an allowed image format
```

Exit codes:

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | Failure, rolled back |
| 2 | Refused by the environment guard |
| 3 | Preflight failed; nothing written |

Ports, in `packages/application`:

- `CatalogSource`
- `ImageSource`
- `FileStorage`
- `ProductRepository`
- `CategoryRepository`
- `GlossaryRepository`
- `AuditLog`
- `DenyList`
- `CatalogChecklist`
- `Clock`
- `PasswordGenerator`

## 6. Security and privacy

- **ASVS V5 (input handling):**
  - x-synth data is treated as untrusted;
  - rich text is sanitized against an allowlist;
  - JSON tables are validated with Zod before storage;
  - images are checked by magic bytes and size, then re-encoded;
  - the image download is protected against server-side request forgery. It uses HTTPS only, to an allowlist of x-synth storage hosts (`XSYNTH_IMAGE_HOSTS`), and refuses redirects to other hosts and private or loopback addresses. Each download has a 10-second timeout and stops at the size limit while streaming;
  - the image decoder has a pixel limit (`limitInputPixels`), so a decompression bomb is rejected;
  - a record that fails Zod validation is rejected with the field name. An x-synth field that changes shape never reaches the database.
- **ASVS V6 and V8 (secrets and data protection):**
  - keys and passwords come only from the environment;
  - the logger redacts known secret names;
  - generated passwords go to standard output once, never to the logger or the report file;
  - a password is generated only when standard output is an interactive terminal. In a non-interactive run, such as CI, the password settings are required and the seed refuses to start without them. Printing a password into a CI log would break FR-013 (no password in logs).
- **ASVS V1 and V4 (access control):**
  - the x-synth key is read-only where Zite allows it;
  - the HTTP client of `XSynthCatalogSource` sends GET requests only. Any other method throws before the request leaves, and a unit test proves it. So x-nurse cannot change x-synth even with a broader key;
  - the seed writes through the `app_jobs` database role;
  - test accounts are refused in production by `EnvironmentGuard`, independently of the flag.
- **Audit:** every run and every forced overwrite is audited (FR-010, FR-017).
- **Fail-closed:** a missing or empty deny list or checklist stops the run in preflight. The seed never imports without the guard.
- **Confidentiality:** the deny list guard protects stored content. The CI grep for the confidential name protects the repository. Tests use a test-only term.

## 7. Risks and mitigations

Every risk has a mitigation inside this plan. None is left for later.

| Risk | Mitigation |
| --- | --- |
| The x-synth supplement table is missing or empty at the first import. | T-001 is a Linear issue assigned to the owner that blocks T-028. `pnpm seed --check` reports the missing table before any write (exit 3), and the seed fails cleanly (AC-006.2). |
| The x-synth API key has more than read access. | The HTTP client allows GET only (§6), so x-nurse cannot write to x-synth with any key. The key is dedicated to the seed, lives only in host secrets, and is rotated after each production import. |
| x-synth changes a field name or shape. | `PreflightCheck` compares the expected tables and fields with the x-synth schema and fails with the differences. The mapper validates every record with Zod. Contract tests use recorded responses. |
| x-synth rate limits or has transient errors. | Paged reads. Up to three retries with exponential backoff on 429 and 5xx, honouring `Retry-After`. After that the run fails and rolls back. |
| Image URLs point to an internal address (server-side request forgery). | Host allowlist, HTTPS only, no cross-host redirects, private and loopback addresses blocked, timeout, streaming size limit (§6). |
| A malicious or huge image. | Magic-byte check, 5 MB limit, decoder pixel limit, re-encode. |
| A generated password leaks into CI logs. | Generation only on an interactive terminal; CI must pass the password settings (§6). The log scan test (T-027) checks both outputs. |
| FR-015 requires a second factor for the seeded super admin, while spec 003 FR-002 still makes it optional. | Approved spec 006 already requires it for super admins, so the XNU-33 amendment of spec 003 makes the second factor mandatory for the super admin role. XNU-68 stays open only for the support role. T-024 enforces it on the seeded account in any case. |
| Re-encoded images change bytes on every run. | The storage key comes from the source bytes, so a re-run is unchanged. |
| Readers are blocked during a long import transaction. | Upserts take row locks only, and PostgreSQL readers never wait for writers. The transaction sets `lock_timeout` and `statement_timeout`, so a conflicting lock fails fast and rolls back instead of hanging. |
| An image is stored but the transaction rolls back. | Keys are content-addressed. The next successful run reuses the same object, and an unreferenced object is never served. |
| `sharp` needs a native binary that CI or the host lacks. | `sharp` is pinned. The seed runs in Node 22 on CI and on the operator's machine, never in an edge function. CI installs the prebuilt binary, and T-002 adds a smoke test that loads it. |
| A vulnerability in `sanitize-html`, `file-type`, or `sharp`. | Pinned versions, a dependency audit in CI (XNU-11), and Dependabot alerts triaged before each milestone gate. |
| Imported texts carry medical-content and provenance risk. | Content origin on every product (FR-007). The informational notice is on every page (005/FR-021). Publishing needs both languages and operator review (005/FR-023). |
| The deny list or the checklist file is lost. | Both live in the owner's private folder with its own backup. Preflight fails if either is missing, so a lost file stops the import instead of weakening it. |

## 8. Decisions

- Decision 0005: catalog source, seed, and code standard.
- New dependencies, all pinned:
  - `sanitize-html` for the allowlist sanitizer;
  - `file-type` for the magic-byte check;
  - `sharp` for re-encoding images.

  No decision record is needed: these are implementation libraries inside one adapter.

## 9. Rollout

1. Build after M1 delivers the persistence base (XNU-21), the operator and account use cases (specs 001 and 003), and file storage.
2. Run in `local`, then `test` with `--with-accounts`. Production runs without accounts.
3. Rollback: a failed run changes nothing. A bad successful import is corrected by fixing x-synth and re-running, with `--force` where operators had edited.

## Shared slugs (XNU-303, FR-004, FR-005, FR-022, FR-024)

The compound snapshot owns the supplement type for Lipo-C. The supply snapshot
owns the supply type for hCG and hMG. A guide contributes its document to that
same product. With only the guide present the initial type is peptide. After
both imports, the snapshot type wins in either order, keeping the original ID
and references. Ordinary re-imports must respect operator edits.

Keep the dedicated guide-only count test isolated. Its 98 published peptides
include these three. The full seed has 95 of those guides in the peptide
listing plus the standalone tb-500 product. Verify membership by slug, type
and document rather than imposing one count on both input sets.

### XNU-43 and XNU-228 • AC-023.3

Test both production builds with the preview login flag set by mistake. Give Vite's
production flag precedence over the demo shortcut. Preserve development sign-in
and inspect both built forms in fresh Chromium contexts without submitting credentials.

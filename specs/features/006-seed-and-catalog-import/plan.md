# Plan 006: Seed and catalog import

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Draft
- **Author:** Claude for Eduardo Almeida
- **Last updated:** 2026-12-06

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

A new workspace package `tools/seed` holds a command-line program, `pnpm seed`. Its composition root builds one `SeedRunner` and gives it the environment, the ports, and the options (`--with-accounts`, `--force`).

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
| FR-005 | Mapper allowlist of fields; commercial and internal fields never read into a candidate | Unit plus a database scan for planted values |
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
pnpm seed [--with-accounts] [--force]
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
  - images are checked by magic bytes and size, then re-encoded.
- **ASVS V6 and V8 (secrets and data protection):**
  - keys and passwords come only from the environment;
  - the logger redacts known secret names;
  - generated passwords go to standard output once, never to the logger or the report file.
- **ASVS V1 and V4 (access control):**
  - the x-synth key is read-only;
  - the seed writes through the `app_jobs` database role;
  - test accounts are refused in production by `EnvironmentGuard`, independently of the flag.
- **Audit:** every run and every forced overwrite is audited (FR-010, FR-017).
- **Confidentiality:** the deny list guard protects stored content. The CI grep for the confidential name protects the repository. Tests use a test-only term.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The x-synth supplement table does not exist yet. | Prerequisite task outside the repository: the owner creates the table and stages the supplements before the first import. The seed fails clearly without it (AC-006.2). |
| The x-synth API key cannot be limited to read access. | Check the Zite key options in T-001. If read-only scope is missing, record the risk in `specs/security/asvs-l2.md` and use a dedicated key that is rotated after each import. |
| FR-015 requires a second factor for the test super admin, while spec 003 FR-002 makes it optional today. | XNU-33 amends spec 003 and XNU-68 decides mandatory TOTP for super admins. Until then, T-016 enforces the second factor for the seeded super admin only. |
| Re-encoding images changes their bytes on every run. | The storage key is taken from the source bytes, not from the re-encoded output, so a re-run is unchanged. |
| A long transaction locks catalog tables. | Catalog tables are read by the site only through cached pages. The seed runs outside traffic peaks. |
| Spec 005 is not approved yet (FR-019 publish delay). | The seed does not depend on it. Revalidation hooks belong to spec 005. |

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

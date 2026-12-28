# Tasks 006: Seed and catalog import

- **Spec:** [spec.md](spec.md) (Implementing; approved on 2026-12-06)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-28 (XNU-231 evidence reconciliation)

Start after M1 delivers persistence (XNU-21), the operator and account use cases of specs 001 and 003, and file storage. Linear tracks the work (milestone M2, label "006 Seed and import"). This file only traces the requirements to tests.

Write each test before the code that makes it pass, and check a box only when its verification passes. Every task keeps the 99% line coverage of 001/NFR-006.

**Definition of done (AGENTS.md section 9).** A box is checked only when its verification passes against the real stack: Playwright drives the real customer app, backoffice, and site after a real seed run, through the real API, against real Postgres. A unit or contract test is a step, not a delivery. No runtime path may read fixtures, use a mocked API, or return hardcoded data.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Prerequisite, XNU-73 assigned to the owner, outside the repository: create the x-synth supplement table, stage the supplements, write the deny list and the checklist in the private folder, and issue a read-only x-synth key | FR-006, FR-009, FR-011, NFR-004 | — | Table exists; key scope reviewed and noted in the security checklist |
| T-002 | Scaffold `tools/seed`: CLI entry, composition root, `APP_ENV` parsing, exit codes, `bun run seed` script, smoke test that loads `sharp` | FR-001 | M1 | CLI runs with `--help`; architecture test and `sharp` smoke test pass in CI |
| T-003 | Migrations and repositories: category, product, former slug, text, blend component, molecule description, image, glossary term | FR-002, FR-004, FR-016, FR-018, FR-019 | M1 | Integration tests on PGlite; migration undo works |
| T-004 | Update `schemas/entities/` for the new catalog model | FR-004 | T-003 | Model canvas renders the new entities |
| T-005 | Tests for `EnvironmentGuard` (AC-014.1) | FR-014 | T-002 | Test fails without the guard |
| T-006 | `EnvironmentGuard` | FR-014 | T-005 | T-005 passes |
| T-007 | Contract tests for `XSynthCatalogSource` from recorded responses: peptides, supplements, categories, blends, molecule descriptions, image references; unreachable source; missing supplement table (AC-006.2); any non-GET request throws before leaving; retries with backoff on 429 and 5xx, then failure | FR-003, FR-006 | T-001, T-002 | Tests fail without the adapter |
| T-008 | `XSynthCatalogSource` with the read-only key | FR-003, FR-006, NFR-004 | T-007 | T-007 passes |
| T-009 | Tests for `ProductMapper`: spec §8 fields, type from the source table (AC-006.1), provenance, reconstitution table and protocol tiers (AC-004.1), shelf life days and half-life hours from text (AC-004.2), planted variant, raw cycle-cost text, memo, and source map absent, computed cycle estimate labeled an estimate and free of variant code (AC-005.1), published or draft (AC-003.1), one-language product imported as a draft | FR-003, FR-004, FR-005, FR-006, FR-007, FR-016 | T-002 | Tests fail without the mapper |
| T-010 | `ProductMapper` with Zod validation of the JSON tables | FR-004, FR-005, FR-006, FR-007, FR-016 | T-009 | T-009 passes |
| T-011 | Tests for `RichTextSanitizer` with hostile markup (AC-008.1) | FR-008 | T-002 | Tests fail without the sanitizer |
| T-012 | `RichTextSanitizer` on an allowlist | FR-008 | T-011 | T-011 passes |
| T-013 | Tests for `DenyListGuard` using a test-only term; the report names the field, never the term (AC-009.1) | FR-009 | T-002 | Tests fail without the guard |
| T-014 | `DenyListGuard` reading `SEED_DENY_LIST_PATH` | FR-009 | T-013 | T-013 passes |
| T-015 | Tests for `CatalogImporter`: create, update, unchanged on re-run (AC-002.1), former slug keeps the id (AC-002.2), operator edit skipped (AC-010.1), forced overwrite audited with the previous version (AC-010.2), duplicate source slug rejected, missing category rejected, blend with a missing component stays a draft | FR-002, FR-010 | T-003, T-010, T-012, T-014 | Tests fail without the importer |
| T-016 | `CatalogImporter` and `ImportReport` | FR-001, FR-002, FR-010 | T-015 | T-015 passes |
| T-017 | Tests for `ImageImporter`: bad format skipped and reported (AC-018.1), oversize skipped while streaming, metadata stripped, re-run creates no copy, host outside the allowlist refused, redirect to another host refused, private and loopback addresses refused, timeout, decompression bomb refused | FR-018 | T-003 | Tests fail without the importer |
| T-018 | `ImageImporter` with content-addressed storage keys, host allowlist, and pixel limit | FR-018 | T-017 | T-017 passes |
| T-019 | Tests for `GlossarySeeder`: terms from the catalog vocabulary as drafts, no duplicates, operator definitions kept (AC-019.1) | FR-019 | T-003 | Tests fail without the seeder |
| T-020 | `GlossarySeeder` | FR-019 | T-019 | T-019 passes |
| T-021 | Tests for `ChecklistVerifier`: missing slug fails, reports it, database unchanged (AC-011.1) | FR-011 | T-016 | Tests fail without the verifier |
| T-022 | `ChecklistVerifier` reading `SEED_CHECKLIST_PATH` | FR-011 | T-021 | T-021 passes |
| T-023 | Tests for `AccountSeeder`: both accounts with the fixed addresses (AC-001.1), group, member, sample inventory and protocol, generated passwords printed once and absent from logs (AC-013.1), super admin must enroll a second factor (AC-015.1), non-interactive run without password settings refused | FR-012, FR-013, FR-015, FR-020 | T-006, M1 | Tests fail without the seeder |
| T-024 | `AccountSeeder` through the use cases of specs 001 and 003 | FR-012, FR-013, FR-015, FR-020 | T-023 | T-023 passes |
| T-025 | Tests for `SeedRunner`: full run on an empty database (AC-001.1), audit record with counts (FR-017), injected failure mid-run leaves the database unchanged (NFR-001), duration in the report | FR-001, FR-017, NFR-001, NFR-002 | T-016, T-018, T-020, T-022, T-024 | Tests fail without the runner |
| T-026 | `SeedRunner` in one transaction and `ImportRunRecorder` | FR-001, FR-017, NFR-001, NFR-002 | T-025 | T-025 passes |
| T-027 | Log scan test: no secret or generated password in logs or reports; secret scan in CI | NFR-003 | T-026 | Test passes; `bun run secrets` is clean |
| T-029 | Tests for `PreflightCheck`: missing table or field, unreadable or empty deny list or checklist, pending migration, invalid environment; every failure listed; exit 3; nothing written | FR-006, FR-009, FR-011, NFR-001 | T-008, T-014, T-022 | Tests fail without the check |
| T-030 | `PreflightCheck` and `bun run seed --check`, run before every seed | FR-006, FR-009, FR-011, NFR-001 | T-029 | T-029 passes |
| T-028 | Run `bun run seed --check`, then the seed, in `local` and `test` against x-synth; record the report in Linear | FR-001, FR-011 | T-001, T-026, T-030 | Report shows every checklist slug; both test accounts sign in |
| T-031 | Tests, then wiring, for the food snapshot step of the seed: the nutrition food importer runs after the catalog import, with the separate stage transactions and re-run recovery approved in FR-021, upserts by food row id, makes no network or model call during the food stage, and a missing food file fails before any write | FR-021, AC-021.1, 008/FR-011, 008/FR-018 | T-026, 008/T-034 | Integration test on PGlite and the seed e2e on Postgres; the network log of the food stage is empty, while the catalog stage may read its recorded source |
| T-032 | CI e2e job step: migrate, then `bun run seed` in `test` from the committed catalog and food snapshot files, on the CI Postgres service | FR-001, FR-021, NFR-005 | T-026, T-031, S0 CI e2e job | The CI e2e job runs `bun run seed` before Playwright and fails when it exits non-zero; report attached to the job |
| T-033 | Playwright tests after T-032: both test accounts sign in through the customer app and the backoffice, the super admin is asked to enroll a second factor (AC-001.1, AC-015.1); a published imported product shows on the site and a draft does not (AC-003.1); an imported food is searchable in the customer app (AC-021.1) | FR-001, FR-003, FR-015, FR-021, NFR-005 | T-032, S1, S2, 008/T-104 food search | `e2e/seed.spec.ts`, tests titled `AC-001.1 …`, `AC-003.1 …`, `AC-015.1 …`, and `AC-021.1 …`, green in the CI e2e job; box unchecked until then |
| T-034 | Seed the committed steroid and supplement snapshot and the x-synth food snapshot. Extend the product with the import profile. Publish them on separate site catalogs. Public text is generated and does not copy source prose | FR-021, FR-022, AC-022.1, AC-022.2, AC-022.3, 005/FR-002 | — | `bun run seed` writes both files; `e2e/catalog-seed.spec.ts` shows a steroid, a supplement, and a searchable food |
| T-035 | Seed twelve confirmed local customers and, when the migration URL is set, the operator. Each customer stocks three peptides, two steroids, and three supplements, and has a meal day, a training plan, confirmed doses, one pending dose, a finished session, measurements, and fourteen weight days. Development sign-in forms open filled with that account | FR-023, AC-023.1, AC-023.2, AC-023.3 | T-034 | `tools/seed/src/usage-demo.test.ts` on PGlite; the sign-in modules contain the demo account |
| T-036 | Playwright proof of the SARM, supply, and stack seed: each SARM is a published product of type SARM and each supply of type supply; the public stack read keeps a stated dose range a minimum and a maximum; a member links to its product only when that product is published; a second run with the same files changes nothing | FR-024, AC-024.1, 005/FR-002 | T-034 | `e2e/stacks.spec.ts`, test titled `AC-024.1 …`, green in the CI e2e job on Postgres |
| T-037 | Verify the three shared slugs through both import orders and re-import, retaining identity, links, guide and operator edits (XNU-303) | FR-004, FR-005, FR-022, FR-024, NFR-005 | T-036 | Playwright, public API and Postgres in `e2e/catalog-guide-order.spec.ts` |

## Evidence reconciliation of 2026-12-28 (XNU-231)

This is a documentation audit, not a change to the approved seed behavior. The
2026-12-09 amendment permits the committed compound and food snapshots; FR-024
adds SARM, supply and stack files. It does not retire the peptide-source,
image-import, checklist, force-overwrite, generated-password or preflight
requirements by implication. Their unimplemented or unproved parts remain open
under XNU-231. Do not call them superseded without an approved requirement change.

The current command is `bun run seed` (spec 010). `tools/seed/src/seed-cli.ts`
applies the catalog and food files; guide and glossary CLIs run from the root
script afterwards. `tools/e2e/guide-seed.mjs` runs the core seed CLI and then
`seed:guides` before Playwright. That is narrower evidence than running every
root-script check, and the browser suite does not establish the entire account
or seed acceptance matrix.

FR-023 and 035/FR-004 already allow the explicit own-server production demo with
its separate `DEMO_PASSWORD`. Production without that setting still omits demos.
The production-default test is not proof that every production invocation refuses
accounts. Local integration tests use PGlite; real-Postgres browser verification
remains the CI gate. A unit, source inspection or aggregate count below is partial
evidence, not a substitute for the real-stack definition of done above.

## Progress

- [ ] T-001 — Partial prerequisite (XNU-73): deny-list support exists. No read-only source-key or private-checklist verification is attached here. Keep the remaining prerequisite open; snapshot permission alone does not retire it.
- [ ] T-002 — Partial: `tools/seed/src/seed-cli.ts`, `seed-cli.test.ts` and the package script exist. Missing `DATABASE_URL` and bad-file exits are tested. The advertised `--help` and `sharp` smoke verification are not established; retain them until implemented or explicitly amended.
- [ ] T-003 — Partial: catalog migrations, schema artifacts and snapshot persistence exist (XNU-80, XNU-170). `catalog_identity_pairs` records identity pairs; this is not by itself proof of the original former-slug contract. Complete the per-table persistence, migration-undo and RLS matrix before checking this task.
- [ ] T-004 — Partial: the catalog entities exist in `schemas/entities/`. The required canvas-render verification is not attached; retain that proof as the closing step.
- [ ] T-005 — Partial: `tools/seed/src/usage-demo.test.ts`, `does nothing in production and refuses a breached password before any write`, covers production without `DEMO_PASSWORD`, a short override and the refused local password. This is a guard test, not the full seeded-screen proof. Read the production exception in 006/FR-023 and 035/FR-004 alongside the older refusal wording.
- [ ] T-006 — Partial: `UsageDemo.apply` delegates password/environment selection to the demo password guard and skips when no permitted password exists. The same test supports T-005. Keep the approved explicit-demo condition and require the real-stack account acceptance before completion.
- [ ] T-007 — Open: no `XSynthCatalogSource` contract suite is present. Committed compound/food snapshots cover the approved file paths, not every original source condition in 006/FR-003 and 006/AC-006.2. Implement the remaining approved contract or obtain an explicit amendment before removing it.
- [ ] T-008 — Open: no live-source adapter exists. The food-stage network prohibition is 008/FR-018; it does not prove the complete peptide-source contract. Resolve the same remaining requirement as T-007 before closing.
- [x] T-009 (XNU-49: tests for `ProductMapper`, proven failing without the mapper; §8 fields, AC-003.1, AC-004.1, AC-004.2, AC-005.1, AC-006.1, FR-007 provenance)
- [x] T-010 (XNU-49: `ProductMapper` with Zod validation of the record and the JSON tables, FR-004 to FR-007, FR-016; rejections name the field; wiring into the import pipeline arrives with T-015/T-016)
- [x] T-011 (XNU-49: hostile-markup tests for `RichTextSanitizer`; proven failing without the module)
- [x] T-012 (XNU-49: `RichTextSanitizer` on a fixed allowlist over `sanitize-html`, FR-008/AC-008.1; wiring into the import pipeline arrives with T-015/T-016)
- [x] T-013 (XNU-49: deny-list tests with a test-only term, proven failing without the guard; report names the field, never the term, AC-009.1)
- [x] T-014 (XNU-49: `DenyListGuard` reading `SEED_DENY_LIST_PATH`, fail-closed on missing/unreadable/empty list; wiring into the import pipeline arrives with T-015/T-016)
- [ ] T-015 — Partial: `packages/adapters/src/postgres-catalog-snapshot-store.test.ts` covers idempotency and operator-edit preservation; `e2e/blend-components.spec.ts` covers unresolved blend links; `e2e/catalog-guide-order.spec.ts` covers shared-slug import orders. These do not prove every original former-slug, duplicate/category, force-overwrite and previous-version audit case. Complete that matrix, including 006/AC-010.2, before closing.
- [ ] T-016 — Partial: `PostgresCatalogSnapshotStore.apply` and the JSON summaries in `seed-cli.ts` provide snapshot counts and idempotency (`tools/seed/src/seed-cli.test.ts`, `loads the compound snapshot and the food snapshot, then changes nothing the second time`). The summary reports the number of rejected rows and missing components, not each rejection reason; T-015 is incomplete. Retain the complete 006/FR-001 and 006/FR-010 importer/report acceptance as the closing work.
- [ ] T-017 — Open: no seed image-import stage or `sharp` inspection is present. Image refusal, metadata removal and storage acceptance of 006/FR-018 and 006/AC-018.1 remain required; add the implementation and proof or obtain an explicit amendment before removing them.
- [ ] T-018 — Open: no `ImageImporter` provides the required content-addressed, allowlisted, size-limited path. A product-image schema alone does not satisfy T-017 or 006/FR-018.
- [ ] T-019 — Partial: `packages/adapters/src/import-glossary-cli.test.ts` proves imported Portuguese definitions remain draft and a second run keeps the terms. It writes definitions and leaves English names empty. It does not prove vocabulary-derived bilingual names without definitions or preservation of an operator-edited definition under 006/FR-019 and 006/AC-019.1. Add those exact cases before closing.
- [ ] T-020 — Partial: the root command invokes the glossary CLI; it is a committed glossary importer, not the complete `GlossarySeeder` of 006/FR-019. Complete T-019 and the real-stack glossary acceptance before checking this task.
- [ ] T-021 — Open: no `ChecklistVerifier` proves missing-slug rollback under 006/FR-011 and 006/AC-011.1. Catalog count checks do not replace the approved private-checklist requirement. Implement the verifier or obtain an explicit amendment before retiring it.
- [ ] T-022 — Open: no current seed path reads `SEED_CHECKLIST_PATH`; same closing requirement as T-021.
- [ ] T-023 — Partial: `UsageDemo` and its integration suite cover the later fixed local accounts and default production skip. The generated-password, print-once, no-log and non-interactive matrix of 006/FR-013 and 006/AC-013.1 is not proved. The fixed local password of 006/FR-023 does not close that original matrix by implication.
- [ ] T-024 — Partial: `tools/seed/src/usage-demo.test.ts` exercises the application services on PGlite; `tools/seed/src/seed-cli.test.ts` exercises the committed seed and default production skip. These are integration tests, not all the seeded-account browser and second-factor-enrollment acceptance of T-023/T-033. Preserve that distinction and finish the named acceptance before closing.
- [ ] T-025 — Partial: per-stage persistence exists, but the complete injected-failure matrix and duration report are not proved. The separate compound/food transactions are explicitly approved by 006/FR-021; do not claim whole-run rollback from that exception. Complete remaining 006/NFR-001 and 006/NFR-002 proof before closing.
- [ ] T-026 — Partial: `packages/adapters/src/postgres-catalog-snapshot-store.test.ts`, `records an import run and keeps a confirmed field on the next import`, checks the run status/count and the audit event. `#recordImportRun` writes the same `at` value to `started_at` and `finished_at`; `seed-cli.ts` prints no duration. Neither elapsed duration nor the complete T-025 runner contract is established. Measure and report the duration required by 006/NFR-002 and finish T-025 before closing.
- [ ] T-027 — Partial: `bun run secrets` and `packages/adapters/src/secret-scan.ts` provide repository scanning in CI. They are not the runtime log/report capture required for generated passwords and other seed secrets. Add that capture and assertions under 006/NFR-003 before checking the task.
- [ ] T-028 — Open: the original source/checklist rehearsal and recorded report are absent. The committed-file browser suites support their approved snapshot paths only. Complete the remaining approved rehearsal or record an explicit scope amendment; do not infer its removal from file-based seeding.
- [ ] T-029 — Partial: `tools/seed/src/seed-cli.test.ts` refuses missing, unreadable, malformed or non-list files and missing `DATABASE_URL` before opening the database, with exit 2. It does not prove the complete environment/schema/migration/private-file preflight matrix or its planned exit 3. Complete those cases before closing.
- [ ] T-030 — Open: no standalone `seed --check` subcommand implements the planned preflight. File validation on ordinary invocation is only part of T-029; retain the remaining contract.
- [ ] T-031 — Partial: `packages/application/src/import-foods-from-file.test.ts`, `AC-018.1: the whole module graph has no network client and no model SDK`, supports **008/FR-018**, not the image criterion 006/AC-018.1. `seed-cli.test.ts` supports file refusal, food import and idempotency. The approved transaction boundary is 006/FR-021. Retain the required seeded-screen/food acceptance and stage-isolation evidence before closing this entire task.
- [x] T-032 — Harness evidence: `tools/e2e/guide-seed.mjs` runs the core seed CLI, checks its exit, then runs `seed:guides` before Playwright on the isolated migrated database. `e2e/guide-seed/guide-import.spec.ts` includes API, site and database assertions. This supports the CI seed-before-browser step, not the full root script or every T-033 account criterion.
- [ ] T-033 — Open: `e2e/seed.spec.ts` with the four required titled tests is absent. `e2e/catalog-seed.spec.ts`, `e2e/site-publish.spec.ts`, `e2e/operators.spec.ts` and the nutrition suites provide related cases with their own setup; their existence is not proof of all acceptance after the actual seed. Add the stated suite, or an explicit approved acceptance-map update, before checking this task.
- [x] T-034
- [ ] T-035 — Partial: PGlite counts and idempotency are in `tools/seed/src/usage-demo.test.ts`; committed-file seeding is in `tools/seed/src/seed-cli.test.ts`; sign-in helpers have their own tests. Keep the per-customer seeded-screen acceptance and the explicit production-demo condition of 006/FR-023 and 035/FR-004 distinct; no blanket production-refusal or complete browser claim is made here.
- [x] T-036 (XNU-72 slice 2: `e2e/stacks.spec.ts` proves AC-024.1 in the main CI e2e suite against real Postgres)
- [x] T-037 (XNU-303, PostgreSQL 16, Chromium, both orders and re-import)

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test, and the seed result is proven by T-033 through the real screens, API, and Postgres (NFR-005)
- [ ] No runtime path reads fixtures or recorded responses
- [ ] Spec status set to `Done` and `specs/README.md` index updated

### T-035 regression • XNU-43 and XNU-228

- [x] AC-023.3 — Exercise both helpers with production and preview flags set together.
- [x] AC-023.3 — Verify blank email and password on both built sign-in screens.

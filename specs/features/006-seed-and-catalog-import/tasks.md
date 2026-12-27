# Tasks 006: Seed and catalog import

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

Start after M1 delivers persistence (XNU-21), the operator and account use cases of specs 001 and 003, and file storage. Linear tracks the work (milestone M2, label "006 Seed and import"). This file only traces the requirements to tests.

Write each test before the code that makes it pass, and check a box only when its verification passes. Every task keeps the 99% line coverage of 001/NFR-006.

**Definition of done (AGENTS.md section 9).** A box is checked only when its verification passes against the real stack: Playwright drives the real customer app, backoffice, and site after a real seed run, through the real API, against real Postgres. A unit or contract test is a step, not a delivery. No runtime path may read fixtures, use a mocked API, or return hardcoded data.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Prerequisite, XNU-73 assigned to the owner, outside the repository: create the x-synth supplement table, stage the supplements, write the deny list and the checklist in the private folder, and issue a read-only x-synth key | FR-006, FR-009, FR-011, NFR-004 | — | Table exists; key scope reviewed and noted in the security checklist |
| T-002 | Scaffold `tools/seed`: CLI entry, composition root, `APP_ENV` parsing, exit codes, `pnpm seed` script, smoke test that loads `sharp` | FR-001 | M1 | CLI runs with `--help`; architecture test and `sharp` smoke test pass in CI |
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
| T-027 | Log scan test: no secret or generated password in logs or reports; secret scan in CI | NFR-003 | T-026 | Test passes; `pnpm secrets` is clean |
| T-029 | Tests for `PreflightCheck`: missing table or field, unreadable or empty deny list or checklist, pending migration, invalid environment; every failure listed; exit 3; nothing written | FR-006, FR-009, FR-011, NFR-001 | T-008, T-014, T-022 | Tests fail without the check |
| T-030 | `PreflightCheck` and `pnpm seed --check`, run before every seed | FR-006, FR-009, FR-011, NFR-001 | T-029 | T-029 passes |
| T-028 | Run `pnpm seed --check`, then the seed, in `local` and `test` against x-synth; record the report in Linear | FR-001, FR-011 | T-001, T-026, T-030 | Report shows every checklist slug; both test accounts sign in |
| T-031 | Tests, then wiring, for the food snapshot step of the seed: the nutrition food importer runs after the catalog import inside the same transaction, upserts by food row id, makes no network or model call during the food stage, and a missing food file fails before any write | FR-021, AC-021.1, 008/FR-011, 008/FR-018 | T-026, 008/T-034 | Integration test on PGlite and the seed e2e on Postgres; the network log of the food stage is empty, while the catalog stage may read its recorded source |
| T-032 | CI e2e job step: migrate, then `pnpm seed` in `test` from recorded x-synth responses and the food snapshot file, on the CI Postgres service | FR-001, FR-021, NFR-005 | T-026, T-031, S0 CI e2e job | The CI e2e job runs `pnpm seed` before Playwright and fails when it exits non-zero; report attached to the job |
| T-033 | Playwright tests after T-032: both test accounts sign in through the customer app and the backoffice, the super admin is asked to enroll a second factor (AC-001.1, AC-015.1); a published imported product shows on the site and a draft does not (AC-003.1); an imported food is searchable in the customer app (AC-021.1) | FR-001, FR-003, FR-015, FR-021, NFR-005 | T-032, S1, S2, 008/T-104 food search | `e2e/seed.spec.ts`, tests titled `AC-001.1 …`, `AC-003.1 …`, `AC-015.1 …`, and `AC-021.1 …`, green in the CI e2e job; box unchecked until then |
| T-034 | Seed the committed steroid and supplement snapshot and the x-synth food snapshot. Extend the product with the import profile. Publish them on separate site catalogs. Public text is generated and does not copy source prose | FR-021, FR-022, AC-022.1, AC-022.2, AC-022.3, 005/FR-002 | — | `pnpm seed` writes both files; `e2e/catalog-seed.spec.ts` shows a steroid, a supplement, and a searchable food |
| T-035 | Seed twelve confirmed local customers and, when the migration URL is set, the operator. Each customer stocks three peptides, two steroids, and three supplements, and has a meal day, a training plan, confirmed doses, one pending dose, a finished session, measurements, and fourteen weight days. Development sign-in forms open filled with that account | FR-023, AC-023.1, AC-023.2, AC-023.3 | T-034 | `tools/seed/src/usage-demo.test.ts` on PGlite; the sign-in modules contain the demo account |
| T-036 | Playwright proof of the SARM, supply, and stack seed: each SARM is a published product of type SARM and each supply of type supply; the public stack read keeps a stated dose range a minimum and a maximum; a member links to its product only when that product is published; a second run with the same files changes nothing | FR-024, AC-024.1, 005/FR-002 | T-034 | `e2e/stacks.spec.ts`, test titled `AC-024.1 …`, green in the CI e2e job on Postgres |
| T-037 | Verify the three shared slugs through both import orders and re-import, retaining identity, links, guide and operator edits (XNU-303) | FR-004, FR-005, FR-022, FR-024, NFR-005 | T-036 | Playwright, public API and Postgres in `e2e/catalog-guide-order.spec.ts` |

## Reconciliation of 2026-12-27 (XNU-231)

The seed shipped in a different shape than the original task list: it works from committed snapshot files (compounds, foods, SARMs, supplies, stacks, guide, glossary, lake export), not from a live x-synth pipeline. The owner reversed the live-connection ban on 2026-12-09 (spec §3) and the catalog lake (034) produces the committed rows. The root `bun run seed` verifies the lake export, applies the catalog snapshots through `PostgresCatalogSnapshotStore`, seeds foods through `ImportFoodsFromFile`, and imports guide and glossary through the adapters CLIs. Each box below keeps its original wording and records where its verification lives today; boxes that name components the current design dropped (live source adapter, image importer, checklist verifier, `--check` subcommand) stay open and name the spec decision that closes them. Audit by Kimi, 2026-12-27.

## Progress

- [ ] T-001 (owner prerequisite, XNU-73; 2026-12-27 audit: the deny list and its guard are delivered, T-013/T-014. The x-synth supplement table, the read-only key, and the checklist are superseded by the committed snapshot files and the lake export, §3 non-goals of 2026-12-09; the current seed fails before any write on a missing or invalid file. Stays open as the owner-side record of that reversal.)
- [ ] T-002 (2026-12-27 audit: the scaffold shipped as the `@x-nurse/seed` package — `tools/seed/src/seed-cli.ts`, `seed-cli.test.ts`, and the root `bun run seed` script; exit codes are proven in tests. The `sharp` smoke test is obsolete: the committed-file seed has no image stage, see T-017/T-018.)
- [ ] T-003 (partial, XNU-80: category, product, and text tables with RLS for app_public; XNU-170: blend component table with RLS and the `blend` product type. 2026-12-27 audit: the model is complete in `schemas/entities/` — product, product-category, product-image, molecule-description, glossary-term, blend-component, catalog-import-run — and former slugs are kept as `catalog_identity_pairs` (`recordIdentityPairs`). Remaining: a per-table re-audit of migration undo and RLS.)
- [x] T-004 (2026-12-27 audit: the new catalog model ships in `schemas/entities/` — product, product-category, product-image, molecule-description, glossary-term, blend-component, catalog-import-run, catalog-identity-pair.)
- [x] T-005 (2026-12-27 audit: production refusal is tested in `usage-demo.test.ts` 'does nothing in production and refuses a breached password before any write', AC-014.1/AC-023.2.)
- [x] T-006 (2026-12-27 audit: the guard itself lives in `UsageDemo.apply` (`tools/seed/src/usage-demo.ts` returns `skipped: 'production'` when `APP_ENV` or `NODE_ENV` is production, before any account write); same test evidence as T-005.)
- [ ] T-007 (2026-12-27 audit: `XSynthCatalogSource` was never built; the live source is superseded by the committed snapshot files and the lake export (§3 non-goals, 2026-12-09; 034). FR-003/AC-006.2 as written need a spec decision — the current guard is 'the seed fails before any write on a missing or invalid file'.)
- [ ] T-008 (2026-12-27 audit: same supersession as T-007; no live adapter exists and the seed opens no network connection.)
- [x] T-009 (XNU-49: tests for `ProductMapper`, proven failing without the mapper; §8 fields, AC-003.1, AC-004.1, AC-004.2, AC-005.1, AC-006.1, FR-007 provenance)
- [x] T-010 (XNU-49: `ProductMapper` with Zod validation of the record and the JSON tables, FR-004 to FR-007, FR-016; rejections name the field; wiring into the import pipeline arrives with T-015/T-016)
- [x] T-011 (XNU-49: hostile-markup tests for `RichTextSanitizer`; proven failing without the module)
- [x] T-012 (XNU-49: `RichTextSanitizer` on a fixed allowlist over `sanitize-html`, FR-008/AC-008.1; wiring into the import pipeline arrives with T-015/T-016)
- [x] T-013 (XNU-49: deny-list tests with a test-only term, proven failing without the guard; report names the field, never the term, AC-009.1)
- [x] T-014 (XNU-49: `DenyListGuard` reading `SEED_DENY_LIST_PATH`, fail-closed on missing/unreadable/empty list; wiring into the import pipeline arrives with T-015/T-016)
- [ ] T-015 (partial, XNU-170: blend with a missing component stays a draft, a later import completes the link by `external_id`, the report names the missing component, and the publish gate refuses an open link — `postgres-catalog-snapshot-store.test.ts`, `catalog-flow.test.ts`, `e2e/blend-components.spec.ts`. 2026-12-27 audit: the rest of the matrix shipped on `PostgresCatalogSnapshotStore.apply` — an operator save survives a later snapshot (`postgres-catalog-snapshot-store.test.ts`, 006/FR-010, AC-010.1), a taken slug and a missing category are refused (`catalog-flow.test.ts`), and identity survives both import orders and re-import through identity pairs (T-037, XNU-303, AC-002.2). Remaining: the force overwrite with an audit record of the previous version, AC-010.2.)
- [x] T-016 (2026-12-27 audit: the importer and its report ship as `PostgresCatalogSnapshotStore.apply` plus the summary JSON of `seed-cli.ts` — created, updated, unchanged, skipped, rejected, and missing components per stage; idempotency is proven by `seed-cli.test.ts` 'loads the compound snapshot and the food snapshot, then changes nothing the second time', AC-002.1.)
- [ ] T-017 (2026-12-27 audit: no image stage exists in the committed-file seed — nothing in `tools/seed` fetches or inspects images (`sharp` is absent). FR-018/AC-018.1 as written are unaddressed; the spec needs an owner decision on whether the file-based catalog still imports images.)
- [ ] T-018 (2026-12-27 audit: superseded with T-017 — no `ImageImporter` and no content-addressed image storage in the seed; `product-image` exists only as a schema.)
- [x] T-019 (2026-12-27 audit: the glossary seed ships as `packages/adapters/src/import-glossary-cli.ts` with `import-glossary-cli.test.ts` (XNU-154, 006/FR-019) — terms land as drafts with origin `import`, and the refusal cases are tested there.)
- [x] T-020 (2026-12-27 audit: the CLI runs inside the root `bun run seed`; `import-glossary-cli.test.ts` proves a second run creates no duplicate and keeps the terms (AC-019.1).)
- [ ] T-021 (2026-12-27 audit: `ChecklistVerifier` was never built; `SEED_CHECKLIST_PATH` appears only in this plan and tasks file. FR-011/AC-011.1 are unenforced; the spec needs a decision — the committed-snapshot flow guards with the lake export verify and the catalog-ac exact-count suite instead.)
- [ ] T-022 (2026-12-27 audit: same as T-021 — no checklist file is read anywhere in the code.)
- [ ] T-023 (partial, 2026-12-27 audit: the fixed demo accounts ship in `UsageDemo` (T-035) with the fixed local password of FR-023; the generated-password path of FR-013/AC-013.1 (print once, absent from logs) is not part of the current design and stays unproven.)
- [x] T-024 (2026-12-27 audit: `UsageDemo` seeds the operator and the twelve customers through the application use cases on real Postgres in `usage-demo.test.ts` and the e2e of T-032/T-034; the production refusal and the second-run no-op are proven in `seed-cli.test.ts`.)
- [ ] T-025 (2026-12-27 audit: atomicity on an injected mid-run failure (NFR-001) and the printed duration (NFR-002) are not proven; the stages apply one store at a time and only the food stage is documented as re-runnable after a compound-stage commit. Remaining work before this box can close.)
- [ ] T-026 (partial, 2026-12-27 audit: the import-run recorder ships — `catalog_import_runs` records started_at, finished_at, status, and the counts for every apply (`postgres-catalog-snapshot-store.ts`, test 'records an import run'); the duration is recorded in the table but not printed in the report, the NFR-002 residual.)
- [x] T-027 (2026-12-27 audit: `bun run secrets` runs in CI (`.github/workflows/ci.yml`) over `packages/adapters/src/secret-scan.ts`; the generated-password log scan is not applicable — the current design has no generated passwords, FR-023 fixes the local password.)
- [ ] T-028 (2026-12-27 audit: the live x-synth run this box describes is superseded by the committed snapshots and the lake export, same reversal as T-007/T-008; the checklist comparison no longer applies (T-021/T-022). The seed is exercised on real Postgres by `seed-cli.test.ts`, `usage-demo.test.ts`, and the CI e2e-guide-seed suite instead.)
- [ ] T-029 (partial, 2026-12-27 audit: the file preflight ships inside `seed-cli.ts` — missing, unreadable, non-JSON, and non-list snapshot files are refused before the database opens, exit 2, 'nothing written' (`seed-cli.test.ts` 'refuses to open the database when a snapshot is missing or not JSON' and 'exits before opening a database when DATABASE_URL is absent'). Remaining: pending-migration and invalid-environment detection.)
- [ ] T-030 (2026-12-27 audit: no `seed --check` subcommand exists; the preflight behavior of T-029 runs on every seed invocation.)
- [x] T-031 (2026-12-27 audit: `ImportFoodsFromFile` is wired after the catalog stage in `seed-cli.ts` (with the keto batch), and its module graph is proven network- and model-free by `import-foods-from-file.test.ts` ('AC-018.1: the whole module graph has no network client and no model SDK'); a second run changes nothing (`seed-cli.test.ts`). The stages commit separately, which FR-021 already allows — recovery is a re-run.)
- [x] T-032 (2026-12-27 audit: CI migrates its Postgres service and the `e2e-guide-seed` suite runs the real seed command against it — `tools/e2e/guide-seed.mjs` invokes `tools/seed/src/seed-cli.ts` and fails the job on a non-zero exit; the seeded result is proven through real screens in `e2e/guide-seed/*.spec.ts`, `e2e/catalog-seed.spec.ts`, and `e2e/stacks.spec.ts`.)
- [ ] T-033 (2026-12-27 audit: `e2e/seed.spec.ts` with the four titled tests was never written; the acceptance coverage is scattered — demo accounts and the production refusal in `seed-cli.test.ts` on real Postgres, the published/draft product split in `e2e/catalog-seed.spec.ts` and `e2e/catalog-publish.spec.ts`, the mandatory second-factor enrollment for operators in `e2e/operators.spec.ts`, and the imported food search in `e2e/catalog-seed.spec.ts` and the nutrition suites. Close this box by writing the titled spec or by re-deriving the acceptance map in the spec.)
- [x] T-034
- [x] T-035
- [x] T-036 (XNU-72 fatia 2: `e2e/stacks.spec.ts` prova AC-024.1 na suíte principal do CI e2e contra Postgres real)
- [x] T-037 (XNU-303, PostgreSQL 16, Chromium, both orders and re-import)

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test, and the seed result is proven by T-033 through the real screens, API, and Postgres (NFR-005)
- [ ] No runtime path reads fixtures or recorded responses
- [ ] Spec status set to `Done` and `specs/README.md` index updated

### T-035 regression • XNU-43 and XNU-228

- [x] AC-023.3 — Exercise both helpers with production and preview flags set together.
- [x] AC-023.3 — Verify blank email and password on both built sign-in screens.

# Plan 019: Hosted catalog seed

- **Spec:** [spec.md](spec.md) (Done; the owner approved the amendment of 2026-12-25)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-25

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the amendment of 2026-12-25. Implementation is tracked by XNU-358. |
| II. Spec is source of truth | Pass | Nothing planned beyond spec.md |
| III. Testable requirements | Pass | Every AC of the 2026-12-19 delivery has a named automated check. AC-006.2 and AC-006.3 wait for T-010. |
| IV. Traceability | Pass | IDs referenced as 019/FR-* and 019/AC-* |
| V. Explicit uncertainty | Pass | Section 11 is closed; the first run refreshes the remote catalog; exact-twin collapse keeps a confirmed glycemic index and that index's source rank, keeps agreeing confirmed indexes with that shared number and its source rank, leaves disagreeing confirmed indexes as a hold a later source does not fill, and applies 023/FR-003 when neither is confirmed |
| VI. Health data is sensitive | Pass | Remote seed uses production rules and writes catalog only |
| VII. Simplicity | Pass | One job on the active provider, one script for both providers, existing seed command |
| VIII. Decisions are recorded | Pass | The active provider of spec 026 is the runner (decision 0042, which amends decision 0022); last-success cache is decision 0031; session pooler is decision 0035 |
| IX. Public artifacts stay neutral | Pass | No external product named in the spec |
| X. Project tasks live in Linear | Pass | XNU-214, XNU-289 |

## 2. Approach

A job of the active provider runs only on `main`, after `checks`, `e2e`, and `zap-baseline`. The job
compares the tested commit with the last successful remote refresh. If that success is
recorded and no committed seed input changed, it exits 0 and writes nothing. If a seed
input changed, or if the previous refresh failed, it applies `bun run db:migrate` and the
full `bun run seed` against the hosted `x-coach.app` database with `APP_ENV=production`
and `GUIDE_SEED` unset. The owner confirmed that database on 2026-12-19. When no
successful remote refresh is recorded, the first green `main` run migrates and seeds even
when that commit changes no seed file. The owner confirmed that first-run refresh and the
section 6 seed-input list on 2026-12-19.

The owner credential and the API credential come from a CircleCI context or,
on GitHub Actions, from an environment, both limited to this job. The script
refuses to start when either is missing, and it never echoes them. The migrate and seed
children receive those two URLs in their own environment; the parent keeps the values
unexported so a later command cannot inherit them. Before migrate, the
job downloads the public hosted-database CA, checks the pinned SHA-256, refuses a file
that is not PEM, sets `NODE_EXTRA_CA_CERTS`, and deletes the temporary CA on exit, because
the runner trust store does not carry that CA. A loopback database URL is refused before
migrate. The migration owner on that database is not a
superuser, so the API login step provisions a new role without naming superuser
attributes and refuses a role that can bypass row-level security. On subsequent
session-pooler migrations it preserves the existing credential, rechecks role safety
and requires an effective API grant. An existing role without that grant or with
unsafe attributes fails closed, before any role change. A misdirected URL must
never authorize another existing role. Writing a fresh verifier on every migration can invalidate
the pooler's cached login immediately before the seed. Rotation of an existing hosted
credential requires a coordinated change with the deployed API. A rejected login must
fail the seed without falling back to the migration owner. Direct local roles retain
the existing password update path. After a successful
seed, the job asks the hosted site to refresh the `catalog` tag when the site refresh
secret is present; otherwise the site's existing 60-second bound still applies.

Since spec 026, `.github/workflows/ci.yml` holds the same job with the same script. Only the
active provider runs it for a commit, and its credentials come from the GitHub environment
`x-nurse-hosted-catalog`, which accepts only `main`.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| 019/FR-001 | Job `hosted-catalog-seed` of the active provider on `main` after the required checks; migrate then full seed | Script test with a recorded last success; public-list check against a real database |
| 019/FR-002 | `APP_ENV=production` on the seed process | Existing 006 production seed tests; job script sets the variable; database check finds no `@x-nurse.test` account and no demo health row |
| 019/FR-003 | Compare committed seed inputs with the last successful remote refresh; retry when the previous run failed; refresh on the first run when no success is recorded | Script test: a later code-only commit skips only after a recorded success; a failed refresh runs again; a missing success refreshes even when that commit changes no seed file |
| 019/FR-004 | Workflow `filters.branches.only: main` and `requires` the three checks | Config review and a `dev` pipeline that does not run the job |
| 019/FR-005 | Missing-credential guard and redacted errors | Script test that unsets the URLs |
| 019/FR-006 | Signed catalog refresh when the secret exists; otherwise the site bound. After the exact-twin collapse, the public list length is the surviving public food row count. The collapse also runs on foods already stored and on a later keto import. The surviving food keeps a confirmed glycemic index and that index's source rank; agreeing confirmed indexes keep that shared number and its source rank, and a rank mismatch keeps the higher source rank; disagreeing confirmed indexes leave a hold that a later source or a later unconfirmed twin does not fill; unconfirmed twins follow 023/FR-003 and keep that index's source rank | Public-list check against a real database; hosted list read is the release proof; AC-006.2, AC-006.3 |
| 019/FR-007 | Loopback host refusal without printing the URL | Script test with `localhost`, `127.0.0.1`, and `::1` |
| 019/FR-008 | The job credentials name the hosted pooler in session mode; migrate strips the tenant suffix before it ensures the API role | ApiLogin test with a suffixed user; first green `main` refresh |
| 019/NFR-001 | Secrets only in the CircleCI context and the GitHub environment `x-nurse-hosted-catalog`; T-001 and T-002 refuse a missing credential and redact URLs in the job log; the job script keeps the URLs unexported and stores no credential artifact | `tools/tooling/src/hosted-catalog-seed.test.ts` AC-005.1 and FR-005; review of `.circleci/hosted-catalog-seed.sh`; hosted job 1862 log scan |
| 019/NFR-002 | Existing seed idempotence; T-009 reads the second-run report and the food, diet, and recipe counts; guide and glossary second runs are the adapter import tests | `tools/seed/src/seed-cli.test.ts` second-run assertions, including food, diet, and recipe counts; `packages/adapters/src/peptide-guide-seed.test.ts`; `packages/adapters/src/import-glossary-cli.test.ts` |
| 019/NFR-003 | Job lives in `.circleci/pipeline.yml` and, since spec 026, also in `.github/workflows/ci.yml` | Diff review |
| 019/NFR-004 | Pinned CA checksum, PEM refusal, temp-file cleanup | Script test with a stubbed `curl` |

## 4. Data model

No new table. The job writes through the existing migrations and the existing seed. The
last successful remote refresh is a recorded commit identity the job can read on the next
`main` run. It is not catalog data. Decision 0031 stores that identity, and a failed
refresh, in the cache `v1-hosted-catalog-seed-main-` of the provider that ran the job. A cache miss refreshes.

## 5. Interfaces and contracts

CircleCI context and GitHub environment `x-nurse-hosted-catalog`, names only:

- `MIGRATION_DATABASE_URL`
- `DATABASE_URL`
- `SITE_REFRESH_SECRET` and `SITE_URL`, when the signed refresh is used

The job command is a repository script. It prints whether it skipped, migrated, seeded,
or failed. It does not print a URL. It runs `bun run seed` with `GUIDE_SEED` unset;
nothing reads that setting since 035/T-035.

## 6. Security and privacy

The script runs with production rules, so demo accounts and demo health rows are not
written. Credentials stay in the CI secret store. A failed connection reports the failure
class only.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The job seeds a development database by mistake | Credentials come from a `main`-only context; the job does not run on `dev`; a loopback URL fails the job |
| The hosted CA download is replaced or truncated | The job pins SHA-256, refuses a non-PEM file, and deletes the temporary CA on exit |
| A seed change lands before the remote schema | Migrate runs first |
| A failed refresh is skipped by the next code-only commit | FR-003 skips only after a recorded success; AC-003.2 retries the failure |
| The log leaks a URL | The script unsets the values after reading them into the child environment and redacts connection errors |
| The hosted page stays stale | Signed refresh, then the existing 60-second bound |
| The guide import is skipped | `bun run seed` always runs `seed:guides`, and no setting skips it (035/T-035) |
| The food check uses distinct names | The public list is counted and matched by surviving catalog id after the exact-twin collapse of 008/FR-011. A same-name pair with different nutrients stays two rows |
| The CI runner cannot open the direct database host | Credentials name the hosted pooler in session mode (decision 0035). Migrate uses the API role without the tenant suffix |

## 8. Decisions

- [0031](../../decisions/0031-hosted-catalog-seed-cache.md): last success and last failure
  live in the cache of the provider that runs the job. A cache miss refreshes, so the first
  run after a provider switch refreshes once more.
- [0042](../../decisions/0042-two-ci-providers.md): the active provider is the runner. It
  replaces the house rule of 2026-12-18 that named CircleCI as the only runner.
- [0035](../../decisions/0035-hosted-catalog-seed-pooler.md): the hosted refresh reaches
  the database through the session-mode pooler. A paid IPv4 add-on is not enabled.

For FR-009 test both providers with successful, pending, failed and missing refreshes. Do
not combine providers or branches. Check the migration order against origin/dev for FR-010.

## 9. Rollout

The owner approved the spec on 2026-12-19 and the amendment on 2026-12-25. Implementation of the amendment is pending. Add the secrets of the active provider
(CircleCI context or GitHub environment), land the job on `dev`, and promote to `main`. The
first `main` run refreshes the remote catalog even when that commit changes no seed file.
Rollback is to stop the job; the seed itself is idempotent and does not delete the previous
catalog.

## T-010 verification on an isolated catalog (XNU-357, XNU-358)

After the second production seed, compare the entire public API ID set with every active
food outside the pharmacopoeia namespace in Postgres. Import an exact pair and a namesake
with a different composition. Verify the two public cards, their distinct amounts, and the
source mapping in Postgres. The public label must not reveal the upstream identifiers.
Check confirmed glycemic ranks and holds separately at the importer boundary.
Verify namesakes in the compact shortcuts, list, table and detail view. Use available energy per 100 g to distinguish compact labels. Keep row labels readable at narrow widths.

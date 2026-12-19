# Plan 019: Hosted catalog seed

- **Spec:** [spec.md](spec.md) (In Review — plan written in parallel; implementation waits for approval)
- **Status:** Draft
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-19

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Behavior is written here before any CI change |
| II. Spec is source of truth | Pass | Nothing planned beyond spec.md |
| III. Testable requirements | Pass | Every AC has a named check in tasks.md |
| IV. Traceability | Pass | IDs referenced as 019/FR-* and 019/AC-* |
| V. Explicit uncertainty | Pass | Open questions stay in the spec |
| VI. Health data is sensitive | Pass | Remote seed uses production rules and writes catalog only |
| VII. Simplicity | Pass | One CircleCI job, one script, existing seed command |
| VIII. Decisions are recorded | Pass | CircleCI remains the runner (decision 0022 and the 2026-12-18 house rule) |
| IX. Public artifacts stay neutral | Pass | No external product named in the spec |
| X. Project tasks live in Linear | Pass | XNU-214 |

## 2. Approach

A new CircleCI job runs only on `main`, after `checks`, `e2e`, and `zap-baseline`. The job
compares the tested commit with the previous successful remote refresh. If no committed
seed input changed, it exits 0 and writes nothing. If a seed input changed, or if this is
the first approved run, it applies `bun run db:migrate` and `bun run seed` against the
remote database with `APP_ENV=production`.

The owner credential and the API credential come from a CircleCI context. The script
refuses to start when either is missing, and it never echoes them. After a successful
seed, the job asks the hosted site to refresh the `catalog` tag when the site refresh
secret is present; otherwise the site's existing 60-second bound still applies.

No GitHub Actions workflow is added.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| 019/FR-001 | CircleCI job `hosted-catalog-seed` on `main` after the required checks; migrate then seed | Script test with a fake git history and a dry environment; first live proof on the hosted list |
| 019/FR-002 | `APP_ENV=production` on the seed process | Existing 006 production seed tests; job script sets the variable |
| 019/FR-003 | Path filter of committed seed inputs | Script test: a commit that touches only `apps/` skips the write |
| 019/FR-004 | Workflow `filters.branches.only: main` and `requires` the three checks | Config review and a `dev` pipeline that does not run the job |
| 019/FR-005 | Missing-credential guard and redacted errors | Script test that unsets the URLs |
| 019/FR-006 | Signed catalog refresh when the secret exists; otherwise the site bound | Hosted list read after the bound |
| 019/NFR-001 | Secrets only in the CircleCI context | Log scan |
| 019/NFR-002 | Existing seed idempotence | Existing seed tests |
| 019/NFR-003 | Job lives in `.circleci/config.yml` | Diff review |

## 4. Data model

No new table. The job writes through the existing migrations and the existing seed.

## 5. Interfaces and contracts

CircleCI context, names only:

- `MIGRATION_DATABASE_URL`
- `DATABASE_URL`
- `SITE_REFRESH_SECRET` and `SITE_URL`, when the signed refresh is used

The job command is a repository script. It prints whether it skipped, migrated, seeded,
or failed. It does not print a URL.

## 6. Security and privacy

The script runs with production rules, so demo health rows are not written. Credentials
stay in the CI secret store. A failed connection reports the failure class only.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The job seeds a development database by mistake | Credentials come from a `main`-only context; the job does not run on `dev` |
| A seed change lands before the remote schema | Migrate runs first |
| The log leaks a URL | The script unsets the values after reading them into the child environment and redacts connection errors |
| The hosted page stays stale | Signed refresh, then the existing 60-second bound |

## 8. Decisions

None yet. CircleCI as the only runner is already the house rule of 2026-12-18.

## 9. Rollout

After the owner approves the spec, add the CircleCI context secrets, land the job on
`dev`, promote to `main`, and let the first `main` run refresh the hosted catalog.
Rollback is to stop the job; the seed itself is idempotent and does not delete the
previous catalog.

# 0031: Hosted catalog seed records success and failure in CircleCI cache

- **Status:** Accepted
- **Date:** 2026-12-19
- **Deciders:** Eduardo Almeida (spec 019 approval); Grok Build for the cache default
- **Related specs:** 019-hosted-catalog-seed; 026-two-ci-providers
- **Amended:** 2026-12-24 by [0042](0042-two-ci-providers.md). GitHub Actions runs the same job
  and keeps the same state file in its own cache, under the same key prefix. The providers do not
  share the record, so the first run after a change of provider is a cache miss and refreshes.

## Context

Spec 019 requires the `main` pipeline to skip a remote catalog refresh only after a
recorded successful refresh whose committed seed inputs still match. A failed refresh
must retry on the next green `main`, even when that later commit changes no seed file.
The first run after approval refreshes even when no success is recorded. Plan 019
forbids a new table and says the last success is a recorded commit identity, not catalog
data. No recorder existed.

A CircleCI cache miss is possible. Treating a miss as "no recorded success" refreshes
the catalog. The seed is idempotent, so an extra refresh is safe. Skipping after a miss
would leave the hosted catalog stale.

Recording only success is not enough for 019/AC-003.2. After a recorded success, a later
refresh can fail while the seed inputs still match that success, for example after a
cache miss forced a refresh. The next code-only commit would then skip and leave the
failure unretried.

## Decision

The `hosted-catalog-seed` job stores a state file in CircleCI cache key prefix
`v1-hosted-catalog-seed-main-`. The file records either:

- `status=success`, the `main` commit whose migrate and seed both finished, and a hash
  of the committed seed inputs; or
- `status=failed` and the commit whose refresh failed.

The job saves that cache even when the refresh step fails. A skip after a recorded
success leaves the previous success record in place. A cache miss, a missing state file,
or `status=failed` causes a refresh. Seed-input comparison uses
`git diff --name-only` from the last successful commit to the tested commit against the
list in spec 019 section 6.

## Consequences

The next `main` run can skip or retry without a new database table and without a git
write key. A lost cache causes one extra idempotent refresh. A recorded failure cannot
be mistaken for a skip. The cache holds no database URL and no catalog row.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| New Postgres table on the remote database | Plan 019 keeps the last success out of catalog data and adds no table |
| Git tag written from `main` | Needs a write credential on `main`, the same class of secret as `sync-dev`, for a skip hint |
| CircleCI API lookup of the last successful job | Needs an extra API token and still loses history if the API call fails |
| Record success only, never failure | Breaks 019/AC-003.2 when a retry fails and the next commit changes no seed file |

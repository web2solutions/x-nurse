# 0054: The hosted database and applications change only when the owner asks

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida
- **Related specs:** 019-hosted-catalog-seed, 026-two-ci-providers

## Context

After the three gates passed on `main`, the job `hosted-catalog-seed` migrated the hosted
database and imported the catalog. A merge into `main` therefore changed production data. The
owner asked on 2026-12-26 to disable that automatic change, and the automatic deploy to Vercel
that follows it.

## Decision

- The refresh is off by default. Only `HOSTED_DATABASE_REFRESH` with the exact value `on` turns
  it on. GitHub Actions reads a repository variable, and CircleCI reads the context
  `x-nurse-hosted-catalog`. Only the owner sets it.
- GitHub Actions skips the job while it is off. The shared script also refuses to run, so
  CircleCI cannot write to the database either. There, the job fails on `main`.
- The deploy to Vercel is off by default too. Only the repository variable `VERCEL_DEPLOY` with
  the exact value `on` turns it on, and only the owner sets it.
- The deploy needs both repository variables, also when CircleCI ran the refresh. It compares
  them in the shell, because a GitHub expression ignores case, and again after it waited for
  another deploy.
- A run of GitHub Actions authorizes a deploy only with its own refresh, and a status of CircleCI
  only with the refresh of CircleCI. An earlier success of the other provider does not count.
- Decision 0041 stays: the hosted applications are published only after a refresh of the same
  commit. While the refresh is off, a merge into `main` publishes nothing, and the hosted code
  stays with the schema that it knows.

## Consequences

- To release: set both repository variables to `on` (and, when CircleCI verifies, the one of its
  context), run the workflow `CI` again on the tip of `main`, and
  remove both after the deploy. That run migrates, seeds, and then publishes.
- `main` may be ahead of the hosted applications.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Remove the job | The owner would need a code change to release. |
| Publish without the refresh | The new code reads columns that the hosted database does not have. |
| End the script with success while it is off | The deploy would read it as a finished refresh. |

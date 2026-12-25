# 0041: The hosted schema moves before the hosted code

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida asked for the findings to be resolved; the options below are the safe defaults Claude Code chose, reversible by the owner
- **Related specs:** 019-hosted-catalog-seed, 010-development-toolchain

## Context

The active CI provider migrates the hosted database after the required checks. GitHub Actions published the
hosted applications after the same checks. Nothing ordered the two, so new code could serve
requests against the old schema. Migration files are also named ahead of the calendar, so a
file named with the current day can sort before migrations that are already applied. The runner
would still apply it, but a new database would apply it in a different order.

## Decision

- The deploy workflow also waits for `hosted-catalog-seed`, from the same provider that passed
  the three required checks: CircleCI or GitHub Actions (decision 0042).
- A migration must work with the code that is already published, because it runs first: add
  first, remove in a later release.
- The architecture check compares the migrations with `origin/dev` and refuses a new file that
  does not sort last. The existing files keep their names, because the names are the record of
  what was applied.

## Consequences

- A failed catalog refresh stops the deploy. The next green `main` retries both.
- While names run ahead of the calendar, a new migration takes a name after the newest one.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Migrate from the deploy workflow | It would give a second system the database owner credential. |
| Rename the future-dated files | A hosted database would run them again under the new names. |

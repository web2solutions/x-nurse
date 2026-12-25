# 0049: Bun for production and verification

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Eduardo Almeida
- **Related specs:** 010, 024, 026, 027. Supersedes the production exception in 0021.

## Context

The owner selected Bun for production as well as engineering. A Node host in browser
verification would prove the wrong runtime. Push workflows on feature branches cannot
read a cache scoped to dev when the default branch is main.

## Decision

Use the repository Bun pin for first-party processes. Verify the hosted API on the
matching [Vercel Bun runtime](https://vercel.com/docs/functions/runtimes/bun) minor.
Provider-managed actions and Node-compatible built-ins are outside the application host.
Transfer only validated timing metadata from dev for scheduling. Keep all tests and gates.

## Consequences

Check native dependencies, database access and launch behavior with real application tests.
Keep the previous deployment available for rollback. Discard timing data on any mismatch.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Dual application runtimes | It would keep an untested production path. |
| Affected-only CI | It could omit regressions and invalidate coverage. |

# 0035: Hosted catalog seed reaches the database through the session pooler

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** Eduardo Almeida (finish `dev` and `main` green); Grok Build for the pooler default
- **Related specs:** 019-hosted-catalog-seed, decision 0002

## Context

Spec 019 requires the `main` pipeline to migrate and seed the hosted database that serves
`x-coach.app`. The first run that received remote credentials failed with
`connect ECONNREFUSED` on the direct database host. That host resolves only to IPv6. The
CI runner cannot open that address. The same credentials succeed through the hosted
connection pooler, which has IPv4 addresses.

Decision 0002 already places the backend on the pooler. The API runtime uses transaction
mode. Migrations need session mode, because a transaction-mode pooler does not keep one
session for the whole migrate. The pooler login name is `<role>.<project>`. The migrate
step currently treats the whole login name as the API role and refuses a dot.

A paid IPv4 add-on on the direct host would also make the current URLs reachable. The
owner did not approve a new monthly charge. The pooler is already the house path.

## Decision

The CircleCI context `x-nurse-hosted-catalog` stores `MIGRATION_DATABASE_URL` and
`DATABASE_URL` as session-mode pooler URLs. The owner login is `postgres.<project>`. The
API login is `xnurse_api.<project>`.

`ApiLogin` takes the API role as the part of the URL user before the first dot when a
tenant suffix is present. The suffix must be a lower-case project identifier. The role
itself still matches the existing lower-case role rule. Local URLs without a suffix stay
unchanged.

The job still refuses a loopback host, still pins the hosted CA, and still never prints a
URL. The laptop is still not the standing path for the remote seed.

## Consequences

The `main` refresh can open the hosted database from the CI runner. Migrate still creates
or updates `xnurse_api`, not a role whose name contains a dot. A credential that names
the unreachable direct host fails the job, which is the correct red until the context
holds the pooler URLs.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Enable the paid IPv4 add-on on the direct host | New monthly charge the owner did not approve; decision 0002 already uses the pooler |
| Keep the direct host and hope the runner gains IPv6 | The first credentialed run already failed with connection refused |
| Use transaction-mode pooler port for migrate | Session state and prepared statements are not safe across transaction-mode connections |
| Rewrite the login name only inside the job script | The migrate command still reads `DATABASE_URL` and would still refuse the dotted user |

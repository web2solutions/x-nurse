# 0055: The product runs on the owner's own server

- **Status:** Proposed
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server, 002-platform-backend, 019-hosted-catalog-seed, 026-two-ci-providers. When accepted, it replaces the hosting clauses of 0001 and 0002, the Vercel runtime clause of 0049, and decision 0035. It keeps the order of 0041.

## Context

On 2026-12-26 the owner decided to stop using Vercel and Supabase and bought a virtual
server: 2 vCPUs, 2 GB of memory, 60 GB of disk. It was delivered with a hosting control
panel on AlmaLinux 9, with no site in it. The panel's mail, name, file, and MariaDB
services listened on every address. There was no network firewall or automatic backup.
Outgoing ports 465 and 587 did not answer, so the transport of decision 0009 cannot work.
All Vercel hosts answered `402 DEPLOYMENT_DISABLED` on that day (XNU-364).

The code uses Supabase only as a PostgreSQL database: there is no use of its sign-in,
storage, or functions. The tests already run on PostgreSQL 16 and the pinned Bun.

## Decision

- **System.** Ubuntu 24.04 LTS, installed clean, without a control panel. Security updates
  install by themselves.
- **Processes.** The API and the public site run on the pinned Bun, each as a systemd
  service with its own user without privileges. They listen only on the local address.
- **Entry.** Caddy receives ports 80 and 443, renews the certificates, serves the static
  files of the customer app and the backoffice, and forwards the rest. It replaces the
  forwarding code of the backoffice. It sets the client address header, and removes any
  value the client sent, so that the sign-in limits keep working.
- **Database.** PostgreSQL 16 on the same server, listening only on the local address. The
  roles and row-level security do not change. The API connects directly, so the client made
  for the transaction pooler is removed.
- **Firewall.** The network firewall of the provider and the one of the system allow only
  22, 80, and 443. Administration uses a key. Password and root sign-in are off.
- **Release.** CI builds one package per commit, because the server is too small to build.
  A workflow started by the owner checks the gates of 026, backs up the database, migrates,
  seeds, starts the new version, and checks its health. It returns to the previous version
  when the check fails. Migrations stay additive, as 0041 requires, so the previous version
  works with the new schema. The release key can only start a release, and it lives in a
  GitHub environment that allows only `main` (XNU-346).
- **Schedule.** systemd timers call the `/v1/jobs/*` routes.
- **Backup.** The present backup script runs daily. The result is encrypted, sent outside
  the server, and kept 30 days. The provider's own automatic backup is a second layer.
- **Secrets.** One file per service, readable only by its user. `HEALTH_FIELD_KEYS`,
  `OPERATOR_SECRET_KEY`, and the signing secrets are new, and the owner keeps a copy outside
  the server.
- **Data.** The database starts from the committed migrations and `bun run seed` with
  `APP_ENV=production`. Nothing is copied from Supabase or from a local database.
- **Mail.** A separate decision replaces 0009 before the cutover.

## Consequences

- The product no longer depends on the two providers, and the cost is one fixed amount.
- The owner's team now answers for updates, backups, capacity, and incidents.
- One server is one point of failure. The daily backup and the repeatable setup limit the
  loss. They do not prevent an interruption.
- Pull request previews on the internet end. Review uses the local stack and CI.
- 2 GB is tight for the database, two Bun processes, and Caddy. A load test decides, before
  the cutover, whether the server grows.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep the control panel | It uses memory and opens more than twenty ports, and the product uses none of it. |
| Containers for every part | They add a layer and use more memory on a small server. The setup is already repeatable. |
| Node for the public site | Decision 0049 chose one runtime for production and verification. |
| Managed PostgreSQL | It keeps a second paid service, which the owner wants to leave. It stays an option if the server is not enough. |
| Build on the server | A build can use up the memory and stop the product. |
| Release on every merge | The owner asked that hosted changes happen only on request (pull request 327). |

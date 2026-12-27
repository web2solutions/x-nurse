# 0055: The product runs on the owner's own server

- **Status:** Accepted, amended by [0059](0059-elysia-pm2.md)
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida
- **Related specs:** 035-own-server, 002-platform-backend, 019-hosted-catalog-seed, 026-two-ci-providers. When accepted, it replaces the hosting clauses of 0001 and 0002, the Vercel runtime clause of 0049, and decision 0035. It keeps the order of 0041. Mail is in 0057 and protection in 0058.

## Context

On 2026-12-26 the owner decided to stop using Vercel and Supabase and bought a virtual
server at DigitalOcean: 2 vCPUs, 2 GB of memory, 60 GB of disk, x86_64. It came with a
hosting control panel on AlmaLinux 9, with no site in it and more than twenty services open
to every address. The owner chose a clean Ubuntu 24.04.

The [rebuild documentation](https://docs.digitalocean.com/products/droplets/how-to/rebuild/)
allows a rebuild only with an image of the same operating system family. AlmaLinux and Ubuntu
are of different families. All Vercel hosts answered `402 DEPLOYMENT_DISABLED` on that day
(XNU-364).

The code uses Supabase only as a PostgreSQL database. The tests already run on PostgreSQL 16
and the pinned Bun.

## Decision

- **Machine.** A new server is created with 4 GB of memory, Ubuntu 24.04 LTS, and the owner's key. The present
  one is removed only after the cutover is proven. The address changes, which costs nothing,
  because the domain does not point to the present one.
- **Processes.** The API and the public site run on the pinned Bun, each as a systemd service
  with its own user without privileges and a memory limit. They listen on the local address.
- **Entry.** nginx of the Ubuntu archive ends TLS, serves the static files of the customer app
  and the backoffice, forwards `/v1`, and limits each visitor. It replaces the forwarding code
  of the site and of the backoffice.
- **Database.** PostgreSQL 16 of the Ubuntu archive, on the local address. Roles and row-level
  security do not change. The client made for the transaction pooler is removed.
- **Release.** Verification stays as it is. A workflow that a green `main` starts replaces
  `deploy-vercel.yml`: it confirms the gates, builds one package on Linux x86_64, and publishes
  it with its checksum. It holds no key of the server. The server then looks for
  the package each minute (owner, 2026-12-27, spec 035/FR-005) and runs one command, which downloads the package, checks it, backs up, migrates, seeds, starts it,
  checks its health, and returns to the previous version on failure. Migrations stay additive
  (0041).
- **Schedule.** systemd timers call the `/v1/jobs/*` routes on the local address.
- **Backup.** A daily dump is encrypted with a public key and sent to storage of another
  company, kept 30 days under a lock. The private key stays with the owner.
- **Secrets.** Files in `/etc/xnurse`, readable only by root and handed over by systemd. They
  are new values. The owner keeps a copy outside the server.
- **Data.** Committed migrations and `bun run seed` with `APP_ENV=production`. Nothing is
  copied from Supabase or from a local database.

## Consequences

- The product no longer depends on the two providers for hosting or data.
- The owner's team answers for updates, backups, capacity, and incidents.
- One server is one point of failure. The daily backup and the repeatable setup limit the
  loss. They do not prevent an interruption.
- Two servers are paid for while both exist.
- 4 GB costs more than the present 2 GB. A load test confirms the memory limits before the
  cutover.
- The automatic backup of the server company stays off by default. It would copy secrets and
  health data in a form we do not encrypt, and the setup is already repeatable.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Rebuild the present server | The company does not allow a change of system family. |
| Keep the control panel | It uses memory and opens more than twenty ports, and the product uses none of it. |
| Containers for every part | They add a layer and use more memory on a small server. |
| Caddy instead of nginx | Limits per visitor need a custom build, which the system would not update by itself. |
| Release straight from the workflow by SSH | The administration port would be open to every runner, and a key of the server would live in a public repository's settings. |
| Build on the server | A build can use up the memory and stop the product. |
| Managed PostgreSQL | It keeps a second paid service. It stays an option if the server is not enough. |

# @x-nurse/api

The x-nurse backend: the single owner of the product's rules and data. It serves the
customer app (`apps/web`), the operator console (`apps/backoffice-web`), and the public
site (`apps/site`, server-side) through one versioned HTTP contract under `/v1`.

## Stack

- Bun runs TypeScript sources directly.
- Elysia over `Bun.serve` is the web server (decision 0059). Only `src/elysia-server.ts` imports it.
  Routing is the project's own `Router` class (`src/router.ts`), and the checks around every route
  are in `src/request-pipeline.ts`. Every handler is an object-oriented controller wired by
  constructor injection in `src/modules/` (constitution XI).
- Sequelize 6 on PostgreSQL (through `@x-nurse/adapters`); zod for input validation.
- Refresh tokens travel only in `HttpOnly`, `Secure`, `SameSite=Strict` cookies; the API
  refuses to start with a database role that bypasses row-level security.

## Run

Everything starts together with the root script:

```sh
bun run dev        # creates .env, starts Postgres (docker compose), migrates, runs api+web+backoffice+site
```

Or just the API, once `.env` exists and Postgres is migrated:

```sh
bun run db:migrate
bun run --filter @x-nurse/api dev    # Bun development host
```

Start the production host with `bun run --filter @x-nurse/api start`.

Default listen address: `http://127.0.0.1:8788` (`API_HOST`/`API_PORT`). Liveness:
`GET /v1/health`. In end-to-end runs every port moves by `E2E_PORT_OFFSET`
(see `e2e/origins.ts`). Outside CI the offset is required: a local run that
omits `E2E_PORT_OFFSET` stops before it starts a server (XNU-277). CI may omit
it and use 0.

## Layout

```
src/
├── serve.ts             # entrypoint: starts the Application, handles SIGINT/SIGTERM
├── application.ts       # life of the backend: settings, database, modules, web server
├── server.ts            # port of the web server: register, start, stop
├── elysia-server.ts     # its adapter: Elysia over Bun.serve
├── request-pipeline.ts  # checks around every route: CORS, body limit, CSRF, headers, log
├── shared-services.ts   # adapters and use cases that more than one module needs
├── modules/             # one module per area: builds its controllers, returns its routes
├── router.ts            # method+path router with :param segments; 404/405 answers
├── api-config.ts        # environment parsing and validation (all env vars below)
├── *-controller.ts      # one controller per area: auth, admin-auth, catalog, inventory,
│                        # schedule, coach, group, profile, member, audit, backoffice reads,
│                        # training, nutrition, health
└── *-routes.test.ts     # route-level tests per area
```

Route paths live in `@x-nurse/contracts` (`*-paths`), so clients and server share the
same strings; each module binds its own to its controllers.

## Workspace dependencies

- `@x-nurse/application` — use cases and domain services.
- `@x-nurse/adapters` — Postgres (Sequelize), hashing, tokens, mail, scheduled jobs,
  imports, migrations.
- `@x-nurse/contracts` — route paths, request/response schemas, and the typed API client.

## Environment

All variables are documented with examples in the root `.env.example`. The API reads:

- `DATABASE_URL` (never a BYPASSRLS role), `API_HOST`, `API_PORT`, `APP_ENV`.
- `DATABASE_POOL_MAX` (optional, from 1 to 8, default 5) — the most connections one instance opens.
- `ALLOWED_ORIGINS` — exact browser origins allowed to call the API (no wildcard).
- `APP_ORIGIN` — customer app origin used in e-mail links.
- `BACKOFFICE_ORIGIN` — backoffice origin used in operator invite links (003/FR-004); without it the API refuses invites.
- `ACCESS_TOKEN_SECRET`, `OPERATOR_SECRET_KEY` (AES-256-GCM for operator second factors),
  `HEALTH_FIELD_KEYS` (envelope-encryption master keys for health fields, key rotation).
- `MAIL_FROM`, `MAILPIT_URL` (local/CI), `SMTP_HOST`/`SMTP_PORT` (production: the
  mail queue of the same host, decision 0057), `SECURITY_MAIL_TO` (production: who receives the
  security alerts).
- `SITE_URL`, `SITE_REFRESH_SECRET`, and `SITE_INTERNAL_URL` (optional: where this API reaches
  each instance of the site, separated by commas, when it is not the public address).
- `JOB_SECRET` — bearer token authorizing the `/v1/jobs/*` routes.
- `API_LOG_FILE` (optional; method, path and status only). Without it, unexpected errors go to
  standard error, without the error message.
- `CLIENT_ADDRESS_HEADER` (optional) — the header the proxy in front sets to the client address,
  used by the per-address limits. Set it only where the proxy overwrites a value from the client.

## Governing specs and decisions

- [spec 002 — Platform backend](../../specs/features/002-platform-backend/spec.md)
  (contracts, isolation, security, scheduled work) — the primary spec for this app.
- [spec 001 — MVP domain](../../specs/features/001-mvp-domain/spec.md) (rules the server
  enforces), [003 — Backoffice](../../specs/features/003-backoffice/spec.md),
  [005 — Public site](../../specs/features/005-public-site/spec.md),
  [006 — Seed and catalog import](../../specs/features/006-seed-and-catalog-import/spec.md),
  [007 — Weight training](../../specs/features/007-weight-training/spec.md),
  [008 — Nutrition](../../specs/features/008-nutrition/spec.md).
- Decisions [0001](../../specs/decisions/0001-platform.md) (platform),
  [0002](../../specs/decisions/0002-backend-backoffice.md) (backend),
  [0005](../../specs/decisions/0005-web-platform-and-code-standard.md) (clients and session
  cookies), [0057](../../specs/decisions/0057-account-mail-relay.md) (production mail).
- Security checklist: [OWASP ASVS 4.0.3 Level 2](../../specs/security/asvs-l2.md).

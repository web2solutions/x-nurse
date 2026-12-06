# 0002: Backend and backoffice

- **Status:** Accepted (client parts superseded by 0005)
- **Date:** 2026-11-29
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma, 003-backoffice

## Context

Decision 0001 fixed the client (TypeScript, Vite, Ionic), the server as Vercel functions with a hexagonal architecture, an SQL database, JWT sessions, and the quality rules. It did not say how the backend is organized, where the database and files live, how the backoffice coexists with the customer app, or how scheduled jobs run. The owner chose a separate backoffice web app, four operator roles, Supabase Postgres, database-level isolation as a second barrier, and Supabase `pg_cron` as the scheduler.

Specs 002 and 003 state behavior only. Every technology choice that serves them lives here.

## Decision

### Repository

One TypeScript monorepo with workspaces:

```
apps/
  client/       # customer app (Ionic + Vite): web, installable, store builds
  backoffice/   # backoffice (Vite, desktop web only)
  api/          # Vercel functions: HTTP and job adapters only
packages/
  domain/       # hexagonal core: entities, rules, use cases, ports
  adapters/     # port implementations: Postgres, storage, AI, e-mail, push, FX
  contracts/    # input/output/error schemas; source of the OpenAPI contract and client types
  i18n/         # UI text and error messages in English and Portuguese
  ui/           # components shared by client and backoffice, when it pays off
```

The domain imports nothing from Vercel, Supabase, Ionic, or HTTP. Clients only depend on `contracts`.

### Backend

- **Domain modules** (one bounded context per folder in `packages/domain`): identity and session, group and members, catalog, inventory, protocols and usages, schedule and usage logs, progress, simulator, lab results, notifications, public sharing, orders and spending, news, affiliates, feedback, audit, operators.
- **Use cases** receive ports (repositories, clock, id generator, field cipher, storage, AI, e-mail, push, FX, audit) by injection. Every write use case runs inside one transactional unit of work.
- **API**: thin Vercel functions in `apps/api` under `/v1`. Three surfaces: `/v1/app/*` (customer audience), `/v1/admin/*` (operator audience), `/v1/public/*` (no login). Calendar feeds are served as iCalendar.
- **Contract**: schemas in `packages/contracts` validate input and output and generate the published OpenAPI document; a contract test suite runs in CI.
- **Sessions**: short-lived JWT access tokens plus rotating refresh tokens stored hashed in the database (so they can be revoked). Operators get a separate JWT audience and TOTP second factor. Passwords are hashed with Argon2id.
- **Files**: upload and download only through short-lived signed URLs issued by the backend.
- **Idempotency**: write endpoints accept an `Idempotency-Key` header; keys are stored with the result for a bounded period.

### Database access and isolation

- **Database**: Supabase Postgres, reached by the backend through the Supabase connection pooler (transaction mode). Customer app and backoffice never talk to Supabase directly. Supabase Auth and PostgREST are not used.
- **Two isolation barriers**:
  1. The domain filters every query by the session's group.
  2. Row Level Security on every group-owned table. The API connects with a dedicated Postgres role `app_customer` that does **not** have `BYPASSRLS` and is not `service_role`. Each transaction starts with `set_config('app.group_id', <group>, true)`; policies compare the row's group to `current_setting('app.group_id')`. A transaction without the setting sees no rows.
- **Other roles**:
  - `app_operator` for `/v1/admin/*`: no `BYPASSRLS`; reads cross-group data only through security-definer functions that write an audit row in the same transaction.
  - `app_jobs` for scheduled jobs: processes one group per transaction and sets `app.group_id` the same way.
  - `service_role` / owner role: migrations only, used by the pipeline, never by running code.
- **Migrations**: versioned in the repository and applied by the pipeline, never by hand in production.

### Field encryption

- Health fields listed in spec 001 (NFR-001) are encrypted by the application with envelope encryption: a per-group data key encrypted by a master key held in Vercel secrets (rotatable).
- Trade-offs accepted: encrypted fields cannot be searched, sorted, filtered, or indexed in SQL; the backoffice shows them only after decryption by the backend during an audited reveal (spec 003); key rotation requires a re-encryption job; losing the master key loses the data, so it is backed up outside Vercel.

### Scheduled jobs

- Supabase `pg_cron` schedules every job; each schedule calls the job endpoint `/v1/jobs/<name>` over HTTP with `pg_net`, authenticated by a shared secret header.
- Jobs: schedule generation, assumed-dose window closing (every minute), expiry and low-stock alerts, device push delivery, FX rate refresh.
- Every job is idempotent, works in small batches that fit the function time limit, records a run row (start, end, items, failures), and can be re-run from the backoffice.
- Vercel Cron is not used: on the free plan it runs at most once a day, which is too coarse for closing dose windows.

### Backoffice

- Separate Vite app on its own domain, no PWA, no store build, consuming only `/v1/admin/*`.
- Authorization is enforced by the backend (source of truth) and mirrored in the UI only to hide what does not apply.

### Settled by the owner on 2026-11-29

- **Data access:** Sequelize. Every transaction still sets the group for row-level security.
- **Contract:** Zod validates input and output and is the source of the OpenAPI document.
- **Backoffice UI:** React, Vite, TypeScript, and shadcn. Desktop web only. Not Ionic.
- **E-mail:** Gmail sends password recovery and invitations.
- **Push:** Web Push in the browser, FCM on Android, APNs on Apple.
- **Interpretation:** produced on our backend. Health content is not sent to an outside model.
- **Region:** database and files in the eastern United States. Health data follows United States law for patient health data.
- **Environments:** local and production. One database project for each. No preview environment.
- **Initial catalog:** read from the team's x-synth app on Zite, through the Zite connection. The published text is this product's. No third-party brand or prose is copied into the repository.

## Consequences

- One rules core serves the customer app, the backoffice, and the jobs; no rule lives only in a UI.
- Serverless functions require pooled connections and short batched jobs; long work must be split.
- RLS needs a policy per table and `set_config` in every transaction; a forgotten filter in the domain still returns nothing from another group.
- `pg_cron` ties the scheduler to Supabase and needs the job endpoint reachable from Supabase; in exchange it runs every minute at no extra cost.
- Encrypted health fields cannot be queried in SQL; features that need search on them must decrypt in the backend.
- A separate backoffice adds one more app to maintain, in exchange for keeping operator code out of the store builds and isolating sessions and domains.
- Not using Supabase Auth keeps sessions under our control (audiences, second factor), at the cost of implementing password recovery and Google sign-in ourselves.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Backoffice as an `/admin` area of the customer app | Operator code would ship in the store builds and sessions would be shared; the owner chose a separate app |
| Neon Postgres | The owner chose Supabase |
| Backend connecting as `service_role` with RLS "enabled" | `service_role` bypasses RLS, so the second barrier would not exist |
| Application filtering only, no RLS | One barrier only; the owner chose two |
| Vercel Cron | Free plan runs at most once a day; dose windows need minute-level runs |
| Vercel Pro + Vercel Cron, or Upstash QStash | Extra cost or one more vendor; `pg_cron` already comes with Supabase |
| Supabase Auth instead of our own JWT | Decision 0001 fixes our own JWT; operator audience and second factor stay under our control |
| Clients calling Supabase directly (PostgREST) | Spec 001 rules would spread across clients and the hexagonal domain would stop being the guardian |
| Drizzle or Prisma | The owner chose Sequelize |
| São Paulo hosting | The owner chose the eastern United States and United States patient-health law |
| Preview environment | The owner chose local and production only |

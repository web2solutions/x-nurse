# x-nurse

[![CircleCI](https://dl.circleci.com/status-badge/img/gh/web2solutions/x-nurse/tree/main.svg?style=shield)](https://dl.circleci.com/status-badge/redirect/gh/web2solutions/x-nurse/tree/main)
[![Coverage](https://img.shields.io/badge/coverage-99%25_lines-brightgreen)](#quality-gates)
[![Node](https://img.shields.io/badge/node-22.23.1-339933?logo=node.js&logoColor=white)](package.json)
[![Bun](https://img.shields.io/badge/bun-1.4.5-000000?logo=bun&logoColor=white)](.bun-version)

## What it is

x-nurse is a coaching companion built around peptides and supplements. It records and
calculates — inventory, protocols, dose schedules, weight training, nutrition — and it
informs. Signed-in members can receive prescription suggestions from the platform, a consented
Coach, or a credentialed professional; a suggestion changes nothing until the member accepts
it. It is not a store. One API owns every rule and every byte
of data; the apps are thin surfaces over it.

| App | Surface | Stack |
| --- | --- | --- |
| [`apps/web`](apps/web/README.md) | Customer app (sign-in SPA, installable PWA) | Vite 8 + React 19 |
| [`apps/site`](apps/site/README.md) | Public website: catalog, guides, calculators (no sign-in) | Next.js 16 + React 19, SSR |
| [`apps/backoffice-web`](apps/backoffice-web/README.md) | Operator console (internal, role-based) | Vite 8 + React 19 |
| [`apps/api`](apps/api/README.md) | The backend: single owner of rules and data, `/v1` HTTP | Node 22 on TypeScript sources, Sequelize 6 |
| [`apps/model`](apps/model/README.md) | Data-model canvas (internal dev tool) | Vite 8 + plain TypeScript |

Retired references kept in the tree: [`apps/client`](apps/client/README.md) (Ionic
prototype) and [`apps/backoffice`](apps/backoffice/README.md) (string-HTML prototype).

## Architecture

```mermaid
flowchart LR
    site["apps/site — public site (Next.js 16, SSR)"]
    web["apps/web — customer app (Vite + React 19)"]
    office["apps/backoffice-web — operator console (Vite + React 19)"]
    api["apps/api — HTTP API under /v1 (Node 22, no framework)"]
    adapters["packages/adapters — Sequelize 6"]
    db[("PostgreSQL 16")]
    shared["packages/* — domain, contracts, ui, i18n"]

    site -->|"server-side /v1"| api
    web -->|"/v1"| api
    office -->|"/v1"| api
    api --> adapters --> db
    site -.-> shared
    web -.-> shared
    office -.-> shared
    api -.-> shared
```

## Quickstart

Requires Bun 1.4.5 (`.bun-version`), Node 22.23.1 for the production host, and
Docker (for Postgres).

```sh
bun run install:frozen
bun dev
```

`bun dev` does everything: creates `.env` from `.env.example` with fresh random keys,
starts Postgres through `docker compose`, applies the migrations (`bun run db:migrate`),
and runs the API plus the three web apps together:

- API — <http://127.0.0.1:8788> (`GET /v1/health`)
- Customer app — <http://127.0.0.1:5176>
- Operator console — <http://127.0.0.1:5177> (create a test operator with `bun run operator:create`)
- Public site — <http://127.0.0.1:3100>

Useful extras: `bun run seed` (demo data), `bun run model` (data-model canvas on
<http://127.0.0.1:5175>), `bun run e2e` (Playwright against the real stack).

## Quality gates

The badge above is a static mirror of the enforced gate, not a live service. To refresh
it, run `bun run test:coverage` and read the coverage summary; the suite fails under 99% lines, so a
green run means the badge holds.

Every pull request and every push to `main`/`dev` runs the
[CircleCI pipeline](.circleci/config.yml). It enforces the following checks.

- **Lint** — `bun run lint` (ESLint, airbnb-typescript)
- **Typecheck** — `bun run typecheck` plus per-app `tsc --noEmit` for site, web and backoffice-web
- **Tests** — `bun test` with a **99% line-coverage threshold** and the architecture tests (`bun run arch`, dependency-cruiser rules)
- **Secret scan** — `bun run secrets`
- **Dependency audit** — `bun audit`
- **Confidential-name guard** — `bun run guard history` (fails closed without the patterns secret)
- **Builds** — site, web and backoffice-web
- **End-to-end** — Playwright drives the UI, API and Postgres on four independent Chromium executors. Another executor runs the five isolated suites. The final job reconciles their cases and runs the legal acceptance test once.
- **Security baseline** — ZAP scans the site, customer app and operator console. Each target must finish and produce fresh HTML and JSON reports.

For local feedback, run `bun run test:affected` from the repository root. It compares
the working tree and untracked sources with the merge base of `origin/dev`. Fetch
`origin/dev` first. A stale branch, global changes, unknown paths or an unreliable
selection trigger the full Bun suite. Use `bun run test:coverage` to measure all sources.

CircleCI always runs the full suite. It can prioritize affected tests using validated
timings from a successful coverage run on `dev`. On a cold cache it uses Bun’s default
order. The `coverage-order` job fixes that order once per workflow, so a new cache
or a concurrent merge to `dev` cannot give the workers different inputs.
Two Bun workers split test files while a third executor runs static checks.
The required `checks` job verifies that the workers ran the complete inventory exactly
once, combines their raw line hits, and applies one global 99% gate. A missing worker,
duplicate file or receipt from another workflow fails verification.

Locally, `git push` runs the pre-push hook with toolchain checks, name guard, lint, typecheck, site typecheck,
and secret scan. The 99% line-coverage gate stays on CircleCI and on `bun run test:coverage`.
A production browser suite (`E2E_SITE_PRODUCTION=1`) reuses a public-site build only when
`apps/site/.next/xnu-build-origins.json` matches that suite's origins.

## Linear status

All work is tracked in the Linear team
[XNU](https://linear.app/jumentix/team/XNU/) — Linear is the source of truth for tasks
(AGENTS.md section 4). The block below is generated; refresh it with:

```sh
# Auth: LINEAR_API_KEY, or a token file at LINEAR_TOKEN_FILE (default ~/.linear)
bun run readme:linear
```

<!-- LINEAR-STATUS:START -->
_Generated by `bun run readme:linear` at 2026-12-13T00:31:58.863Z — 163 issues in team XNU. Do not edit by hand._

```mermaid
pie showData title XNU issues by workflow state
    "Backlog" : 9
    "Unstarted" : 33
    "Started" : 7
    "Completed" : 114
```

| State | Type | Issues | Share |
| --- | --- | ---: | ---: |
| Backlog | Backlog | 9 | 5.5% |
| Todo | Unstarted | 33 | 20.2% |
| In Progress | Started | 7 | 4.3% |
| Done | Completed | 114 | 69.9% |

<!-- LINEAR-STATUS:END -->

## Documentation

- [AGENTS.md](AGENTS.md) — mandatory rules for every agent and contributor
- [specs/](specs/README.md) — spec-driven development: constitution, features, decisions
- [Linear team XNU](https://linear.app/jumentix/team/XNU/) — the task backlog
- [apps/](apps) and [packages/](packages) — per-module READMEs

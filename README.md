# x-nurse

[![CircleCI](https://dl.circleci.com/status-badge/img/gh/web2solutions/x-nurse/tree/main.svg?style=shield)](https://dl.circleci.com/status-badge/redirect/gh/web2solutions/x-nurse/tree/main)
[![Coverage](https://img.shields.io/badge/coverage-99%25_lines-brightgreen)](#quality-gates)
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
| [`apps/api`](apps/api/README.md) | The backend: single owner of rules and data, `/v1` HTTP | Bun on TypeScript sources, Sequelize 6 |
| [`apps/model`](apps/model/README.md) | Data-model canvas (internal dev tool) | Vite 8 + plain TypeScript |

Retired references kept in the tree: [`apps/client`](apps/client/README.md) (Ionic
prototype) and [`apps/backoffice`](apps/backoffice/README.md) (string-HTML prototype).

The [spec index](specs/README.md#index) lists every feature with its current status.

## Architecture

```mermaid
flowchart LR
    site["apps/site — public site (Next.js 16, SSR)"]
    web["apps/web — customer app (Vite + React 19)"]
    office["apps/backoffice-web — operator console (Vite + React 19)"]
    api["apps/api — HTTP API under /v1 (Bun, no framework)"]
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

Requires Bun 1.4.5 (`.bun-version`) and
Docker (for Postgres and the local mailbox).

```sh
bun run install:frozen
bun dev
```

`bun dev` does everything: creates `.env` from `.env.example` with fresh random keys,
starts Postgres and Mailpit through `docker compose`, applies the migrations (`bun run db:migrate`),
imports the guides and the glossary (`bun run seed:guides`), and runs the API plus the three web apps together:

- API — <http://127.0.0.1:8788> (`GET /v1/health`)
- Customer app — <http://127.0.0.1:5176>
- Operator console — <http://127.0.0.1:5177> (create a test operator with `bun run operator:create`)
- Public site — <http://127.0.0.1:3100>

Useful extras: `bun run seed` (catalog, foods, guides and demo data; the API writes no
seed, and a release on the server loads the seeds only when they changed), `bun run test:seed` and `bun run e2e:seed` (the tests of the seeds, which the verification
leaves out), `bun run model` (data-model canvas on <http://127.0.0.1:5175>), `bun run e2e`
(Playwright against the real screens and API; locally on PGlite, an in-process PostgreSQL engine, and on real Postgres in CI).

## Quality gates

The badge above is a static mirror of the enforced gate, not a live service. To refresh
it, run `bun run test:coverage` and read the coverage summary; the suite fails under 99% lines, so a
green run means the badge holds.

Every push runs the complete verification on one of [two providers](#continuous-integration).
It enforces the following checks.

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

CI always runs the full suite. The pinned `bun-affected` selector prioritizes tests using
validated timings from `dev`. On GitHub Actions, branch pushes read a timing artifact from
a successful `dev` run. The revision, Bun build, lockfile and test inventory must match.
Missing or incompatible timings keep Bun’s default order. The `coverage-order` job fixes that order once per workflow, so a new cache
or a concurrent merge to `dev` cannot give the workers different inputs.
Two Bun workers split test files while a third executor runs static checks.
The required `checks` job verifies that the workers ran the complete inventory exactly
once, combines their raw line hits, and applies one global 99% gate. A missing worker,
duplicate file or receipt from another workflow fails verification.

Locally, `git push` runs the pre-push hook with toolchain checks, name guard, lint, typecheck,
production and site typecheck, and secret scan. The 99% line-coverage gate stays on CI and on
`bun run test:coverage`.
A production browser suite (`E2E_SITE_PRODUCTION=1`) reuses a public-site build only when
`apps/site/.next/xnu-build-origins.json` matches that suite's origins.

## Continuous integration

CircleCI and GitHub Actions carry the same jobs and commands, and a test compares the two files
([spec 026](specs/features/026-two-ci-providers/spec.md)). One of them verifies a commit; the
other stands by.

- A commit is verified when `checks`, `e2e` and `zap-baseline` are green **from the same
  provider**, in the run of `dev` or `main`. A skipped or missing gate is not green. A branch runs
  only the browser jobs of what it changes. `bun run ci:gate <full-sha>` answers
  `circleci`, `actions` or `none`; it reads GitHub with `GH_TOKEN`.
- The repository variable `CI_PROVIDER` names the active provider. Verification moves only when
  a provider confirms that it refused a job for lack of credit. A red test never moves it. When
  both are out of credit, nothing becomes green and nothing retries.
- While GitHub Actions is active, CircleCI still verifies branches other than `main` when it has
  credit, because only `main` receives the credential that reads the active provider.
- Automatic switching requires the owner-configured environments and `ci-provider.yml` on `main`, because GitHub starts a status workflow only from the
  default branch.

| File | Purpose |
| --- | --- |
| [`.circleci/config.yml`](.circleci/config.yml) | Decision job on the smallest executor; continues into the pipeline |
| [`.circleci/pipeline.yml`](.circleci/pipeline.yml) | The verification on CircleCI |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | The same verification on GitHub Actions |
| [`.github/workflows/ci-provider.yml`](.github/workflows/ci-provider.yml) | Moves verification after a confirmed CircleCI refusal |
| [`.github/workflows/deploy-vercel.yml`](.github/workflows/deploy-vercel.yml) | Former deploy of the hosted apps. It is off, and it refuses to publish since the API became a server (decision 0059); spec 035 removes it |
| [`.github/workflows/main-source.yml`](.github/workflows/main-source.yml) | Accepts pull requests to `main` only from `dev` |
| [`.github/workflows/readme-status.yml`](.github/workflows/readme-status.yml) | Refreshes the task board below |

On `main`, `sync-dev` fast-forwards `dev` after the three gates. `hosted-catalog-seed` migrates and
refreshes the hosted database, and it is off unless the owner sets `HOSTED_DATABASE_REFRESH` to
`on`. The deploy to Vercel is off too, unless the owner sets `VERCEL_DEPLOY` to `on` (decision 0054).

**Cost of one full run.** On CircleCI, the run of commit `a3334a05` on 2026-12-24 took 12 min 40 s
and about 90 machine-minutes on `large`. At 20 credits a minute that is at most 1,800 credits. On
2026-12-25 the plan was Performance with 205,000 credits a month (175,000 paid and 30,000 bonus),
which pay for about 113 runs. **The cost on GitHub Actions has not
been measured:** its workflow is disabled in the repository settings. The first run there replaces
this sentence with its billed minutes.

## Task board

All work is tracked in the Linear team [XNU](https://linear.app/jumentix/team/XNU/). Linear is the
source of truth for tasks (AGENTS.md section 4).

[![Linear team XNU: number of issues in each state, with the time and the main commit of the drawing](https://github.com/web2solutions/x-nurse/raw/readme-status/linear-status.svg)](https://linear.app/jumentix/team/XNU/)

Once `readme-status.yml` is on `main`, every commit there redraws the image on the branch
`readme-status`, which holds nothing else.
When Linear does not answer, the previous image stays. To draw it locally:

```sh
# Auth: LINEAR_API_KEY, or a token file at LINEAR_TOKEN_FILE (default ~/apps/.linear, then ~/.linear)
bun run readme:linear board.svg
```

## Documentation

- [AGENTS.md](AGENTS.md) — mandatory rules for every agent and contributor
- [specs/](specs/README.md) — spec-driven development: constitution, features, decisions
- [Linear team XNU](https://linear.app/jumentix/team/XNU/) — the task backlog
- [apps/](apps) and [packages/](packages) — per-module READMEs

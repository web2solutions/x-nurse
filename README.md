# x-nurse

x-nurse combines a public information catalogue with a private workspace for inventory,
schedules, training and nutrition. A separate operator application manages content and
platform operations. The product records, explains and calculates; it does not prescribe.

| Branch | Live CircleCI result |
| --- | --- |
| [`main`](https://github.com/web2solutions/x-nurse/tree/main) | [![CircleCI main](https://dl.circleci.com/status-badge/img/gh/web2solutions/x-nurse/tree/main.svg?style=shield)](https://app.circleci.com/pipelines/gh/web2solutions/x-nurse?branch=main) |
| [`dev`](https://github.com/web2solutions/x-nurse/tree/dev) | [![CircleCI dev](https://dl.circleci.com/status-badge/img/gh/web2solutions/x-nurse/tree/dev.svg?style=shield)](https://app.circleci.com/pipelines/gh/web2solutions/x-nurse?branch=dev) |

Badges update from CircleCI. `no builds` means no result is available for that branch.
Select a badge to inspect the tested commit and the `checks` and `e2e` jobs; private
pipeline details may require project access. The pipeline configuration is
[`.circleci/config.yml`](.circleci/config.yml).

## Product surfaces

| Application | Purpose | Local address |
| --- | --- | --- |
| [Public site](apps/site) | Published product guides, molecular exploration, comparisons, calculators, articles, glossary, and public food/exercise/programme pages | [127.0.0.1:3100](http://127.0.0.1:3100) |
| [Customer app](apps/web) | Inventory and schedules, profiles and groups, training routines and sessions, food diary, targets and measurements | [127.0.0.1:5176](http://127.0.0.1:5176) |
| [Backoffice](apps/backoffice-web) | Catalogue and editorial publishing, accounts and support, operators, audit, training/food curation and operations | [127.0.0.1:5177](http://127.0.0.1:5177) |

Public content comes from published catalogue records. Customer records belong to their
member/group; operator access follows role permissions. The
[specification index](specs/README.md) records implementation status and acceptance scope.

## Architecture

This is a TypeScript monorepo with hexagonal boundaries. The Next.js public site and the
React/Vite customer and backoffice apps share UI components and typed HTTP contracts.
One API under `/v1` owns domain rules and persistence through PostgreSQL and Sequelize.

| Location | Responsibility |
| --- | --- |
| [`apps/api`](apps/api/README.md) | HTTP routing, controllers and application composition; Node.js production host |
| [`packages/domain`](packages/domain) | Domain entities, calculations and invariants |
| [`packages/application`](packages/application) | Use cases and ports |
| [`packages/adapters`](packages/adapters) | PostgreSQL, encryption, authentication, mail, imports and migrations |
| [`packages/contracts`](packages/contracts) | Request/response schemas, paths and typed API clients |
| [`packages/ui`](packages/ui) | Shared interface components, tokens and visual widgets |
| [`tools`](tools) and [`e2e`](e2e) | Development tooling and browser acceptance |

The API enforces group isolation and operator permissions. Health fields are encrypted,
and private records stay out of browser storage and service-worker caches. Security
requirements and verification are mapped in the [ASVS checklist](specs/security/asvs-l2.md).

## Run locally

Install the exact Bun version in [`.bun-version`](.bun-version), Node.js 22 for production
compatibility, and Docker with Compose. Agents must also follow the RTK, memory and
collaboration rules in [AGENTS.md](AGENTS.md).

From an isolated working branch:

```sh
bun run install:frozen
bun run dev
```

The development command creates a private `.env` from [`.env.example`](.env.example) when
needed, generates local encryption keys, starts PostgreSQL and Mailpit, applies migrations,
and starts the API and three web applications. API health is available at
[`127.0.0.1:8788/v1/health`](http://127.0.0.1:8788/v1/health); local mail is visible in
[Mailpit](http://127.0.0.1:8025). Keep environment values and private guard patterns outside Git.

Catalogue loading uses validated snapshots and change sets. Configure the appropriate
inputs and private guards before seeding or importing; see
[seed and catalogue import](specs/features/006-seed-and-catalog-import/spec.md) and
[API configuration](apps/api/README.md).

## Development and verification

Bun executes installation, development, tests, builds and engineering commands. The frozen
installer keeps trusted dependency lifecycles on the pinned Bun runtime. Use the canonical
commands rather than an unpinned package runner; details are in the
[toolchain guide](tools/toolchain/README.md).

```sh
bun run test -- packages/domain/src/vial.test.ts
bun run test:watch
```

| Command | Verification |
| --- | --- |
| `bun run toolchain:check` | Runtime pin, dependency policy and production boundary |
| `bun run lint` | Code style and static checks |
| `bun run typecheck` | Root TypeScript scope |
| `bun run typecheck:production` | Node-compatible production typing |
| `bun run typecheck:site` | Public-site typing |
| `bun run test:coverage` | Native tests, architecture and exhaustive global 99% line gate for the configured source inventory |
| `bun run secrets` / `bun audit` | Secret and dependency checks |
| `bun run e2e` | Main browser acceptance suite |
| `bun run e2e:guide-seed` | Imported-guide browser acceptance |
| `bun run e2e:empty-catalog` | Empty-catalogue browser acceptance |

Local unit/integration tests use PGlite. Browser acceptance drives real screens and APIs
against isolated PostgreSQL databases. CircleCI also checks all frontend typing/builds,
the confidential-name guard, Node production hosts and the Bun development/HMR smoke.
Configure private guard patterns as described in [AGENTS.md](AGENTS.md).

Install the locked browser before a first local browser run:

```sh
bun --no-env-file --preload ./tools/toolchain/runtime.cjs ./node_modules/@playwright/test/cli.js install chromium
```

Local browser wrappers isolate their databases and refuse server reuse. Set
`E2E_PORT_OFFSET` when another checkout uses the default test ports. The development smoke
temporarily edits a stylesheet in its own checkout; run it separately as documented in the
[toolchain guide](tools/toolchain/README.md).

## Build and production

Build in the Bun tooling environment with deployment origins configured:

```sh
bun run --filter @x-nurse/site build
bun run --filter @x-nurse/web build
bun run --filter @x-nurse/backoffice-web build
```

Production runs on Node.js and does not require Bun on its PATH. With deployed dependencies,
public-site build output and private production configuration, start these in separate
terminals from the repository root:

```sh
cd apps/api
node --run start
```

```sh
cd apps/site
node --run start
```

Both workspace `start` scripts invoke Node explicitly. Serve the customer and backoffice
static assets from their respective `dist` directories. See the
[API](apps/api/README.md) and [public-site](apps/site/README.md) guides for environment and
deployment details.

## Project workflow and documentation

Work starts from an approved spec: **spec → plan → tasks → tests → code**. Tasks live in
the [Linear XNU team](https://linear.app/jumentix/team/XNU/); feature task files provide
requirement/test traceability. Each PR names its issue and requires independent review
and passing CI. Feature work uses isolated branches; `dev` is a fast-forward mirror of
reviewed `main`. CircleCI's main-only `sync-dev` job preserves that relationship after
verification and rejects divergence.

- [Constitution and specification index](specs/README.md)
- [Architecture decisions](specs/decisions)
- [Interface experience](specs/features/009-interface-experience/spec.md)
- [Training](specs/features/007-weight-training/spec.md) and [nutrition](specs/features/008-nutrition/spec.md)
- [Toolchain](tools/toolchain/README.md) and [CircleCI decision](specs/decisions/0022-circleci-continuous-integration.md)
- [Agent collaboration and long-term memory](AGENTS.md)

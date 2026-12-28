# Plan 010: Faster development and verification

> XNU-361 supersedes the original Node host, launch and verification requirements below.
> The current production contract is 010/FR-006, decision 0049 and the XNU-361 section
> at the end of this document. Earlier entries describe the original toolchain migration.

> Current delivery also follows 024/FR-008 and 010/AC-007.1: pre-push keeps lint,
> typechecks, name guard and secrets, while complete coverage runs in CI. The active
> verification provider follows 026/FR-006, not the original single-provider choice.
> The `main` branch and worktree instructions in the baseline sections are historical;
> new changes start from `origin/dev` and reach `dev` by pull request under AGENTS.md.


- **Spec:** [spec.md](spec.md), Approved by Eduardo Almeida on 2026-12-12
- **Status:** Approved
- **Author:** Codex
- **Last updated:** 2026-12-28 (XNU-223 historical/current contract reconciliation)
- **Linear:** [XNU-160](https://linear.app/jumentix/issue/XNU-160), [XNU-161](https://linear.app/jumentix/issue/XNU-161)

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I–II. Spec first/source of truth | Pass | Owner approved the plan on 2026-12-12 |
| III–IV. Testable requirements/traceability | Pass | Acceptance matrix and tasks precede code |
| V. Explicit uncertainty | Pass | Defaults stated; unproved compatibility is a test task, not a completion claim |
| VI. Sensitive health data | Pass | Existing isolated test records only, protected report handling |
| VII. Simplicity | Pass | One toolchain, one PR, existing frameworks and adapters |
| VIII. Recorded choices | Pass | Accepted ADR0021; accepted ADR0001/0005/0018 remain in force |
| IX. Neutral artifacts | Pass | External product references omitted from versioned material |
| X. Linear | Pass | XNU-160 owns tooling; XNU-161 owns the provider migration; no parallel backlog |
| XI. Code standard | Pass | Strict typing/SOLID/hexagonal boundaries; JS/TS skills apply to implementation |
| XII. Real databases | Pass | PGlite locally; real Postgres browser acceptance in CI |

## 2. Approach

### A. Baseline and early compatibility proof

Base this change on fetched `origin/main` **55d2afa1ea05d541afb5d6df50fb34ac2a583f70**.
The shared primary checkout is behind and contains another agent's work. Use only
`/Users/eduardoalmeida/.codex/worktrees/bun-tooling-plan/x-nurse`, branch
`codex/bun-tooling-plan`. Rebase on current main before publishing the one implementation PR.
If another agent adds tests/scripts before rebase, extend the inventory instead of replacing
their work. No separate planning PR is needed.

Baseline: **263 `.test.ts` files, 71 Playwright `.spec.ts` files, 16 package manifests**;
pnpm 11.20.0, Vitest 5.1.2/V8, Node >=22 and CI Node 22. These are source counts, not passing-test
claims. Obtain actual case counts, skipped cases, coverage files and executable-line totals
from an unchanged baseline run after approval. Store machine-readable evidence with its SHA.

Run the highest-risk compatibility probes first: PGlite with migrations, Sequelize/pg,
argon2 hash/verify, Fastify lifecycle, worker IPC, Playwright worker launch, Next build,
architecture snapshots, CLI child processes and a coverage omission sentinel. Focused
research already passed two domain cases, one architecture case and five PGlite cases on
installed Bun 1.4.2. This does not prove all commands or coverage. A Vitest banner describing
a Node version is not runtime attestation: Bun exposes Node-compatible version fields.
Check `process.execPath` and `process.versions.bun` in parents and workers. Native `bun test`
is the chosen migration strategy; a renamed wrapper is not evidence of its execution engine.

### B. Dependency installation and workspaces

1. Inventory `pnpm-lock.yaml` resolutions/integrities, all workspace manifests and effective
   pnpm policy before changing installation. Preserve workspace globs `apps/*`, `packages/*`,
   `tools/*`, every `workspace:*`, overrides, release-age rules/exceptions and argon2 trust.
2. Set `.bun-version`, root `packageManager`, Bun engine requirement and `bunfig.toml`.
   The selected pin is 1.4.5 after checking the patched release and advisories. Keep Node's
   production engine declaration. Use `linker = "isolated"` to catch
   undeclared dependencies; fix discovered workspace dependencies explicitly.
3. In the isolated migration copy, first snapshot effective pnpm policy and hand-map root
   workspaces/overrides/trust/age settings. Remove `pnpm-workspace.yaml` from that copy before
   any Bun package/conversion command, retaining the old lock as conversion input until graph
   parity is verified. Bun can rewrite manifests even during apparently read-only package
   commands. Inspect before/after changes, reject unplanned rewrites, and add a guard against
   reintroducing the pnpm workspace file. Do not trust auto-migration of security policy.
4. Compare actual resolved package/version/integrity/peer/platform graphs and classify every
   delta. Preserve versions except removing the old runner/provider and adding pinned Bun
   test types or the minimal gate dependencies. Never accept a from-scratch silent re-resolve.
5. Verify argon2 and frontend native binaries on macOS and Linux. Restrict lifecycle trust
   to approved packages, preserve security overrides and run `bun audit` over the resolved
   graph. Prove override range selectors and age-policy exceptions; unsupported policy needs
   an equivalent fail-closed check, not removal.
6. Only after proof, remove the old pnpm lock from the final tree. The workspace file was
   removed before conversion; the final PR delivers both removals atomically with one
   canonical `bun.lock`. Fresh frozen installation twice must leave git clean.

### C. Native tests and equivalent coverage

Use native `bun test`; migrate test imports to `bun:test` and pinned Bun test types with
reviewable mechanical changes. Inventory actual API usage first; this baseline has no
`vi.*` calls, so a large mocking compatibility layer is unnecessary. Preserve assertions,
explicit test/hook deadlines, parameterized cases and exact file snapshot paths. Exclude
Playwright's `e2e/**` from Bun unit discovery. Reconcile every baseline file and case; never
use `--pass-with-no-tests` to mask missing discovery.

Start with `--isolate --parallel=4`, bounded at the existing four-worker budget. Each file
retains its own PGlite lifetime and cleanup. Do not introduce database snapshots/reused
global instances, unbounded concurrency, blanket timeout increases, retries or `forceExit`.
Tune worker count downward if memory/CPU contention worsens. Preserve architecture scans
and their planted-violation proof; their dependency-cruiser subprocess must run under Bun.

Keep two developer modes: `bun run test:watch` / focused paths without coverage, and
`bun run test:coverage` for the full suite plus coverage. The canonical pre-push/CI command
uses the complete mode. Bun's native `--changed` filter may be documented as an optional
iteration aid; a dedicated wrapper is outside this PR. It never replaces a complete gate.

**Coverage is the main acceptance risk.** Current `vitest.config.ts` includes:

- `packages/*/src/**/*.ts`;
- `apps/{api,client,backoffice,model}/src/**/*.ts`;
- `tools/*/src/**/*.ts`.

Current exclusions are test files, `packages/adapters/src/dry-run-database.ts`,
`tools/name-guard/src/cli.ts`, and `apps/api/src/serve.ts`. Preserve them exactly; do not
quietly drop retired-client/tool files or add TSX scope to make metrics incomparable.

Implement a Bun-executed `CoveragePolicy`/checker that enumerates that source set and reads
fresh LCOV with source maps. Deduplicate `(file,line)` hits across workers before aggregating;
require raw `covered / executable >= .99`, line-only and global. Bun's per-file built-in
threshold is not a substitute. Require a report record for every executable production file;
missing records fail closed. AST-confirmed type-only modules are listed separately with no
executable lines. Never import every source module merely to inflate/report coverage.
Test zero/malformed/truncated/stale reports, missing sources, duplicate worker records,
99% boundaries, paths and an intentionally unimported executable file. The coverage
checker itself belongs to the existing tools coverage scope and gets meaningful tests.

Engine instrumentation can count executable lines differently. Attach the before/after
file and line denominators for review and explain differences; preserving the same number
of decimal digits does not establish equivalent coverage. Fix genuine gaps with tests.
Remove Vitest/V8 and their config only after native discovery, assertions and coverage pass.

### D. Execute tooling under Bun, retain Node application acceptance

Use explicit Bun commands for owned scripts and JavaScript CLIs; `bun run` alone does not
override every Node shebang. Prefer `bun --bun` with a locally installed, locked CLI or its
resolved entry file; no unpinned `bunx` downloads. Verify spawned workers as well as parents.
Use scoped child-process execution, not a machine-wide `node` alias or global PATH override.

| Surface | Proposed change | Required proof |
| --- | --- | --- |
| Root and 16 manifests | Bun workspace filters; native test command; explicit Bun lint/type/build/guard/secret/audit | Runtime inventory plus negative fallback sentinel |
| `tools/dev/dev.mjs` | Bun launcher; API uses a new Bun `dev` entry, Vite/Next run with Bun | Actual UI/API edit loop; logs, failure propagation, SIGINT cleanup |
| `packages/adapters` and `tools/seed` CLIs | Run existing TS entry points under Bun; remove Node-only flags/loader from tooling invocation | Migration up/down, operator creation, program/food/guide import and seed on disposable databases |
| `tools/e2e/*.mjs`, `e2e/support*`, three configs | Bun orchestrator and Playwright/worker execution; explicit application runtime selection | All three suites, isolation refusal, positive persistence, no server reuse |
| Architecture/CLI/build tests | Replace direct Node/shebang/pnpm children and Node-only `process.execPath` arguments | Existing snapshots and CLI success/failure assertions preserved |
| `apps/api` | `dev` executes Bun; existing production `start` remains explicit Node with its TS loader | Real auth, persistence, crypto, jobs, shutdown under both app hosts |
| `apps/site` | Bun `dev`/`build`; production `start` remains explicit Node | Node SSR/ISR from Bun-built output, with correct compiled origins |
| Production code | Keep portable Node-compatible imports and current adapters | No accidental `Bun.*` dependency in production's import graph |

`node:*` imports name standard APIs and are not themselves Node execution. Do not rewrite
them wholesale. Likewise Chromium, Docker, Postgres and git are native external programs,
not JavaScript runtime fallback. Node 22 as the production **application host** in browser
acceptance is deliberate and documented; test runners/tools still execute Bun.

Preserve `.env` optional paths, externally supplied CI precedence and secret privacy.
Bun's automatic env loading may differ: explicitly control it and reuse a tested loader
instead of relying on CWD/global defaults. Cover missing files, values already set, spaces
in paths and different working directories. Bun-only types must stay in tooling/test typing;
production typing/architecture must still detect accidental runtime use of Bun globals.

### E. CI, hooks and developer feedback

- The owner selected CircleCI on 2026-12-12 (ADR0022, XNU-161), under approved FR-008.
  Finish Bun implementation, then migrate the provider in this same atomic PR. Validate
  configuration and gate parity before running the real connected project. Since
  2026-12-24 the required quality gate runs on the active provider of
  [spec 026](../026-two-ci-providers/spec.md), CircleCI or GitHub Actions
  ([ADR0042](../../decisions/0042-two-ci-providers.md)). Auxiliary GitHub Actions may also
  remain, including the required
  `only-dev` source-branch guard on pull requests into `main`. Do not remove that guard.
- Install the exact `.bun-version` with checksum verification in a pinned execution image;
  use frozen installation in both jobs. Retain Node 22 for production acceptance.
- Keep job identities `checks` and `e2e` and inspect required status contexts. Within them,
  run all engineering commands with Bun. Emit tool/child runtime metadata without secrets.
- The `checks` job keeps strict root/site/web/backoffice typing, ESLint, architecture,
  full native tests/coverage, secret scan, resolved dependency audit and all existing builds.
- The `e2e` job retains three dedicated Postgres services, Mailpit, guide-seed behavior and
  all existing browser cases. Run the full suites against Node-hosted production entry
  points using Bun Playwright tooling. Add a small Bun-hosted application smoke for local
  development parity rather than duplicating every browser case on both hosts.
- Build Next with Bun using current explicit webpack test builds; do not simultaneously
  switch bundler. Keep separate production builds for different compiled origins, including
  the empty-catalog +40 ports. Never reuse a build/cache across incompatible public env.
- Cache downloaded Bun packages using OS/architecture/Bun version/lock digest; do not cache
  test databases, authenticated state, `.env`, coverage or installation trees across runtimes.
- Preserve pre-commit branch refusal, staged guard/lint/architecture; commit-msg guard and
  commitlint; pre-push full gates and ADR0018 stdin draining/SSH behavior. Add toolchain
  runtime/inventory and coverage checks to the full gate; do not bypass hooks to publish.
- Update current setup/CLI documentation and AGENTS examples to prefer `rtk proxy bun ...`.
  Historical spec evidence and old screenshots do not need a mass search/replace.

### F. Measurement and single-PR review

After approval, obtain paired baseline and migrated measurements in isolated clean worktrees
on the same host/CPU budget. Record exact commits, resolved package sets, test inventory,
OS/architecture, engine versions, cache conditions, environment shape (no values), concurrency,
elapsed time and peak RSS. Report cold installation separately from warm installation;
do not present one run as a median. Use three paired warm runs for a representative focused
subset and complete checks; alternate order and avoid competing heavy agent runs. Extract
the full-suite phase with coverage as a separate metric from those same complete-check
runs, reconciling baseline case identities and native regression additions with structured
reports. This avoids six redundant complete-suite executions while preserving every gate. Choose the subset from baseline timings before seeing migrated results,
including domain/application cases, rather than cherry-picking the fastest new result. Test
semantics stay equal across the pair, with instrumentation changes disclosed separately.

Proposed target: warm focused-test median without coverage at least 20% lower; complete-check
median no more than 5% slower. Report full-suite gain separately because PGlite migration
cost may dominate it. Measure watch feedback too. Profile actual bottlenecks
if the target misses; tune bounded workers and command startup before adding infrastructure.
No fixed speedup is claimed from the small research probes. CI still runs each final gate
once per candidate commit; repeated complete runs are only for the finite benchmark or a
new failure/change, not an ongoing matrix.

Keep one PR with reviewable commits: (1) approved spec/ADR plus regression tests,
(2) dependency/workspace and native-runner migration, (3) commands/children and runtime
boundary, (4) hooks/CI/docs/evidence. These are internal commits, not separate PRs or a
partially delivered intermediate release. Subtasks in tasks.md trace requirements; XNU-160
and XNU-161 own the toolchain and provider work respectively. Reviewer confirms latest head, no must-fix/open threads, all CI
green and no conflict before merge. Then non-forced fast-forward dev to main; stop/report
divergence and verify primary `core.bare=false` under AGENTS.md.

XNU-286 (010/FR-008, T-016): compare commit ancestry before considering
tree equivalence. A promotion merge can have exactly its second parent's tree.
Fast-forward when possible even in that case. Preserve the prior no-op for a
separately reconciled, equivalent tree. Reject divergent content and stale writes.

## 3. Requirement coverage

| Requirement | Design elements | Verification |
| --- | --- | --- |
| FR-001 | B: pinned toolchain, lock migration, trust/overrides/age policy | Fresh install twice, graph delta and negative policy tests |
| FR-002 | D: explicit runtime and child launches | Command smoke matrix, runtime attestation, failure/signal tests |
| FR-003 | A/C: native runner, manifest and isolation | Whole suite with unchanged cases/skip inventory; PGlite/architecture/CLI |
| FR-004 | C: exhaustive source policy + global LCOV checker | Negative omission/malformed/threshold fixtures and complete report |
| FR-005 | D/E: three real-stack suites | Bun Playwright workers, real Postgres and contamination proof |
| FR-006 | D/E: explicit Node hosts and portable application graph | Node-only PATH production start and existing full browser acceptance |
| FR-007 | C/F: focused/watch/full modes and measurements | Edit/focused command proof plus paired benchmark |
| FR-008 | E/F: scripts, hooks, CI, docs and one PR | Fresh-checkout rehearsal, hooks and latest-head CI/review |
| NFR-001–004 | A–F throughout | Full evidence, bounded isolation, benchmark and atomic rollback |

## 4. Data model

No product entities, schema migrations or backfills. Tooling-only artifacts:
test/source inventory, runtime metadata, dependency graph comparison, LCOV and benchmark
JSON. Generate fresh reports for the tested commit; do not commit secrets or test state.

## 5. Interfaces and contracts

Expected developer commands are `bun run install:frozen`, `bun run dev`,
`bun run test -- <path>`, `bun run test:watch`,
`bun run test:coverage`, `bun run lint`, `bun run typecheck`, `bun run e2e`,
`bun run e2e:empty-catalog` and `bun run e2e:guide-seed`. Confirm script argument forwarding
in tests; the runner may expose direct `bun test <path>` as the focused form.
Existing database/import/seed command names remain stable under `bun run`.
Nonzero child/coverage/security failures remain nonzero. Product HTTP contracts do not change.

## 6. Security and privacy

Preserve OWASP checks, name-guard fail-closed behavior, secret scan, resolved dependency
audit, native-module trust and lock integrity. Preserve authentication/RLS/crypto checks
under both runtime contexts. Use disposable databases/ports for every write operation;
never seed the shared development catalog while evaluating tooling. Reports omit secrets.

## 7. Risks and mitigations

See [audit.md](audit.md): each concrete finding maps to a task and an acceptance criterion.
No finding is left as an unowned recommendation. A missing tool feature fails the PR gate;
resolve it within the same scope or obtain an explicit owner scope change.

## 8. Decisions

[Accepted ADR0021](../../decisions/0021-bun-tooling-node-production.md), accepted
ADR0001/0005/0018, [ADR0022](../../decisions/0022-circleci-continuous-integration.md)
and constitution XII. Do not edit accepted decisions in substance.

## 9. Rollout

One approved, independently reviewed PR to main; CI remains the merge gate. Roll back the
whole toolchain change together through a reviewed revert; no database rollback is needed.
Do not keep a stale second lockfile as a fallback. Implementation is approved and in progress. Completion requires the passing evidence in
`verification.md`; planning documents and partial probes do not establish delivery.

## Measurement procedure refinement (2026-12-12)

The final matrix uses three paired complete-check samples plus three paired focused
samples in a hermetic environment. Its coverage-enabled full-suite phase is reported
separately, with exact baseline case reconciliation and additional native tests disclosed.
The earlier no-coverage pair and focused samples are exploratory because the native
checkout still had a local `.env`; they are not final acceptance medians. The refinement
removes duplicate full-suite runs and does not change AC-007.2, the focused 20% target,
the complete-check 5% limit, test scope, coverage policy or any security gate.

## XNU-361 · Bun production and Actions priority

Validate launch contracts and CI history transport first. Migrate the runtime guard, production launchers and hosted bundle together. Verify both providers, the complete browser matrix with Postgres, and hosted runtime evidence after promotion. Roll back the deployment if runtime verification fails.

## Local browser isolation and migration measurement

Local launchers must reject missing or malformed decimal offsets before selecting a database. An explicit 0 remains valid. CI uses its own database configuration. Exercise the four offset-derived launchers with an unreachable, isolated target and assert the preflight error. For T-014 use both frozen parents of the migration merge so affiliate tests and product code match. Reconcile the original baseline separately. Use the recorded focusedSubset from baseline-inventory.json, excluding the nonexistent password-policy.test.ts (vial and start-program, twelve cases).

# Toolchain baseline and mitigations

- **Baseline:** origin/main55d2afa1ea05d541afb5d6df50fb34ac2a583f70
- **Inspected:** 2026-12-12
- **Scope:** Approved implementation and verification; XNU-160

## Current surfaces

| Surface | Current state | Migration coverage |
| --- | --- | --- |
| `package.json`; 15 child manifests | pnpm 11.20.0; Node >=22; Vitest 5.1.2; CLI shebang defaults | T-002/003/005/008 |
| `pnpm-workspace.yaml` | Three workspace globs; argon2 trust; release-age exclusions; five security override selectors | T-002/003 |
| `vitest.config.ts` | Four workers; 120 s test/hook deadlines; V8; global 99% lines; explicit include/exclude policy | T-001/004/005/006 |
| `.husky/{pre-commit,commit-msg,pre-push}` | pnpm commands; protected-branch refusal; stdin draining under ADR0018 | T-007/012 |
| `.github/workflows/ci.yml` | pnpm setup/cache/install; checks/e2e; Node 22; three Postgres services plus Mailpit | T-010/012 |
| `tools/dev/dev.mjs` | Node launcher; pnpm children; Docker/migration/whole local stack | T-007/008/011 |
| `tools/e2e/{local-database,empty-catalog,guide-seed}.mjs` | Node/pnpm launchers; database/port guards and separate catalogs | T-007/008/010 |
| `playwright*.config.ts`; `e2e/support*` and other helpers | pnpm/process.execPath/worker launch and explicit build origins | T-007/008/010 |
| `packages/adapters/package.json`; `tools/seed/package.json` | Node strip-types/loader/env flags for operational CLIs | T-007/008 |
| `apps/api/package.json`; `apps/site/package.json` | API Node production start; implicit Next Node shebang | T-008/009/010 |
| `tools/node-ts/` | Node production TS import resolution | Retain for Node start; remove only tooling references |
| Architecture, CLI, legacy client/backoffice tests | Child binaries, file snapshots, Vite builds and Node flags | T-005/007/008 |

Source inventory: 263 `.test.ts` files, 71 `e2e/**/*.spec.ts` files and 16 manifests. Actual
case counts depend on parameterization and must be captured by T-001. No `vi.*` calls were
found in the 263 test files; imports alone do not establish runner compatibility.

## Findings and concrete mitigations

| ID | Finding/evidence | Mitigation and proof |
| --- | --- | --- |
| F-01 | Primary main is behind and contains another agent's tracked/untracked work. | Isolated worktree; baseline fetched origin/main; no shared-file resets. T-001/015, NFR-002. |
| F-02 | Bun prefixing can still invoke Node via shebang/child; a version banner alone cannot prove the engine because Bun exposes Node-compatible version fields. | Native runner plus explicit Bun child CLI launches; attest execPath/versions.bun in parents/workers and add runtime-negative tests. T-002/005/008, AC-002.1. |
| F-03 | Native Bun coverage reports loaded files and its built-in threshold differs from the global V8 gate. | Exhaustive production source inventory, fail on omitted executable files, global LCOV checker and negative fixtures. T-004/006, AC-004.1/004.2. |
| F-04 | Many files import Vitest; hooks, snapshots, timeouts, subprocess arguments and module isolation can differ. | Exact case/skip inventory; minimal native import/types migration; preserve assertions and 120 s lifecycle policy. T-001/005/007, AC-003.1. |
| F-05 | PGlite startup/migrations compete for resources; changing engine does not eliminate database cost. | At most four isolated workers initially, measured RSS/time and profiling; no shared PGlite/snapshot shortcut. T-005/014, NFR-002/003. |
| F-06 | Bun package commands can rewrite manifests during automatic pnpm migration; trust/age policy is not fully carried automatically. | Snapshot policy and hand-map root settings, remove pnpm-workspace.yaml from the disposable copy before Bun conversion, compare all graph/manifest changes, retain old lock as input until verified and forbid workspace-file reintroduction. T-002/003, AC-001.1/001.2. |
| F-07 | Production native dependencies and module/TS resolution may pass Bun but fail Node. | Keep Node loader and portable code; verify argon2, API and Bun-built Next output under Node 22 with Bun absent from the app host. T-003/009/010, AC-006.1. |
| F-08 | Shared database/server reuse can make tests corrupt development or prove a different tree. | Retain all XNU-135 database/offset guards, dedicated normal/empty/guide-seed databases, no reuse and contamination proof. T-007/010, AC-005.1. |
| F-09 | Bun auto-env loading and CWD differ from explicit Node env flags; inherited execPath may now be Bun with Node-only flags. | Explicit tested env loading and engine-specific launch arguments; no secret output. T-007/008, AC-002.1/002.2. |
| F-10 | Next output embeds public origins; empty and guide suites have separate runtime/build contexts. | Keep environment-specific production builds and +40 empty ports; do not cache/reuse output blindly. T-010/012, AC-005.1/006.1. |
| F-11 | A larger benchmark's Node-only coverage exceptions would violate this owner's Bun-tooling boundary. | Use native line coverage and minimal Bun checker; no new branch-coverage requirement or Jest subsystem. T-004/006/009. |
| F-12 | Speed gains are not established by tiny passing probes or unequal CI hosts. | Finite paired workload measurements, explicit target, no threshold/retry/skip reduction. T-001/014, AC-007.2. |

## Research evidence versus delivery

Installed Bun 1.4.2 was observed. Focused native-runner probes passed domain 2 cases/63 ms,
architecture 1 case/2.90 s and PGlite 5 cases/18.44 s. They ran on an existing dependency tree;
fresh Bun installation, all child runtimes, complete test discovery and coverage parity
remain unproven. Do not use these measurements as the promised migration speedup.

Official technical references, checked 2026-12-11:

- [pnpm conversion and frozen installation](https://bun.sh/docs/pm/cli/install)
- [Bun coverage and loaded-file behavior](https://bun.sh/docs/test/code-coverage)
- [Native test configuration and isolation](https://bun.sh/docs/test/configuration)
- [Explicit Bun execution for Next](https://bun.sh/guides/ecosystem/nextjs)
- [Node compatibility scope](https://bun.sh/docs/runtime/nodejs-compat)

These online docs describe newer releases as well; T-002/004/007 verify the exact pinned
binary rather than assuming every documented option is supported by1.4.2.

## Implementation findings

| ID | Finding | Mitigation in this PR |
| --- | --- | --- |
| F-13 | A preload before Bun's native `run` facade can print usage and exit zero without executing a script. | Put preloads on JS entries; retain plain `bun run` facades; reject the invalid form and test the real workspace command. |
| F-14 | Workspace tests do not inherit root test configuration. | Explicit runtime preload and deadline in the workspace script; regression proves execution, evidence and wrong-pin refusal. |
| F-15 | Root Node types were an undeclared transitive dependency. | Declare the already-resolved exact Node types version; retain isolated linking and separate production typing. |
| F-16 | A default HTTP user agent made an audit assertion engine-dependent. | Set an explicit test request user agent and retain the exact stored audit assertion. |
| F-17 | Three public exports were omitted from LCOV despite internal-module tests. | Run existing composition/shell assertions through public exports; the inventory still rejects omitted modules. |
| F-18 | A Node executable alone does not prove Bun is absent from the app environment. | Filter Bun-providing PATH directories only for Node hosts and assert the boundary; preserve the tool runner PATH. |
| F-19 | A historical benchmark filter named a nonexistent file. | Measure the actual two-file, twelve-case baseline workload; reject missing benchmark files. |
| F-20 | Killing a synchronous tooling wrapper could leave its child processes running. | Enable Bun's pinned no-orphans lifecycle behavior, require it in canonical configuration, and test real wrapper/child/grandchild termination while preserving unrelated processes. |

The process-lifecycle behavior is checked against the actual pinned binary. Reference:
[Bun process ownership configuration](https://bun.com/docs/runtime/bunfig#runnoorphans---dont-leave-orphan-processes-behind).

### F-21: native dependency lifecycle selected Node

A genuinely fresh frozen installation failed because Bun 1.4.5's `--bun install` did not
force the trusted Argon2 lifecycle to use Bun. The Node runtime guard rejected that child
before it ran. Existing mixed dependencies had hidden the failure. The mitigation is a
builtin-only frozen installer with a process-local lifecycle launcher, pinned-runtime
evidence and cleanup. Two clean frozen installs and Argon2 hash/verify under Bun and Node
remain mandatory. No machine-wide alias or production runtime change is allowed.

### F-22: clean prepare entry point

The pinned Husky 9.1.7 package provides `bin.js`, not the originally selected `bin.mjs`.
The canonical prepare command now uses the actual locked entry point. A genuinely fresh
installation and normal hooks verify the correction without changing the package version.

### F-23: manual command inheritance

A manual Bun preload validated its own engine but did not activate the Node fallback
tripwire for children unless the engineering shell had been sourced. The validated guard
now propagates its scoped marker and its own preload idempotently. Production launchers
remove only that guard, including physical-path aliases, and preserve caller options.
Actual Node-child rejection and actual Node-host exemption regressions cover both paths.

### F-24: development hot updates

The real Bun development browser smoke passed authentication and profile persistence,
but an actual stylesheet edit did not reach the connected Vite client. The test retains
its hot-update and no-reload assertions and restores source bytes in `finally`. A bounded
watcher compatibility mitigation is being probed; this remains a merge blocker until
the real browser edit loop passes.

The watcher probe reproduced unreliable native events in this macOS worktree with both
Node and Bun, so the finding is not attributed exclusively to Bun. The selected Bun-on-
macOS development configuration uses a bounded 100 ms poll in all five Vite applications;
other runtimes/platforms retain native defaults. The isolated browser probe applied two
updates in 167 ms while preserving DOM and unsaved form state. The full product smoke
remains the acceptance proof.

### F-25: trust must be checked before execution

Checking blocked scripts after installation is insufficient if a changed root manifest
explicitly trusts an unapproved dependency. The builtin-only installer now rejects any
trusted dependency list other than `["argon2"]` before launching the package manager.
A regression proves that neither the approved nor the unapproved lifecycle executes on
that refused manifest. Post-install blocked-script validation remains an additional gate.

### F-26: editor launch configuration

The editor launch configuration still selected the former package manager. Its four
entries now use the same Bun workspace commands as the documented developer workflow.
Current CLI comments were updated; historical migration comments remain unchanged.

### F-27: physical line bounds

A syntactically valid LCOV record could claim a covered line beyond the actual source
length. A new regression first reproduced the false 100% result. CoveragePolicy now
validates every in-scope position against physical source lines before aggregation,
including trailing newlines and CRLF. Existing duplicate-worker, path, exact-99% and
98.999% cases remain unchanged. The reviewer must confirm this mitigation on the next head.

### F-28: workflow expression availability

GitHub rejected `runner.temp` in job-level environment definitions before starting any
job. The two job-wide runtime reports now use absolute `github.workspace` log paths,
which are valid in that context and ignored by git. Artifact paths match them; the
development step retains its valid step-level runner path. Actual GitHub CI validation
and both required jobs remain merge gates. The rejected run is
[48949010686](https://github.com/web2solutions/x-nurse/actions/runs/48949010686).

### F-29: inherited browser-launcher environment

The first valid CI run passed the complete checks job, but its browser job failed before
API readiness. Playwright overlays application environment values onto its guarded parent.
Deleting the owned preload and marker therefore restored both from the parent. The launcher
now supplies explicit empty overrides, while preserving unrelated caller options and
preloads. A real Node child regression reproduced the failure before the change. The
launcher and guard suites then passed 23 cases with 80 assertions. An additional real
Playwright regression reproduced RED on the earlier head and passed with the fix: two
actual Node HTTP hosts and one Bun host, third-party preload preserved, and unexpected
Node tooling fallback still blocked. Full remote browser
acceptance remains required; no runtime guard or browser assertion was weakened.

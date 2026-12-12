# Verification: development toolchain

XNU-160 owns delivery. This record distinguishes passing local evidence from the remaining
benchmark, independent-review and CI merge gates. Production continues to use Node.js.

## Baseline and preserved scope

The unchanged baseline is `55d2afa1ea05d541afb5d6df50fb34ac2a583f70`: 263 unit/integration
files, 1,033 cases, no skipped cases, 71 browser files and 16 package manifests. Vitest
5.1.2/V8 passed all cases with 11,651/11,761 covered lines (99.06%). The adjacent baseline
inventory binds filenames and dependency metadata to that commit.

The native runner preserves every baseline case identity; the first matched full run
reconciled all 1,033 file/describe/title identities with no missing, extra or skipped cases.
Additional cases cover the new tooling boundaries rather than replace existing assertions.

## Dependencies and clean installation

The initial conversion preserved all 908 existing external versions and integrities.
Pinned Bun test types added two resolutions; root Node types make an already-resolved
dependency explicit. Removing the old test runner/provider removed 22 obsolete resolutions.
All 888 retained full records, including dependencies, peers and platform metadata, remain
unchanged. `runner-cleanup-graph.json` records that comparison.

The canonical command is `bun run install:frozen`. The builtin-only installer checks the
exact runtime and approved Argon2 trust list before executing the native frozen installer.
Its private child PATH forces trusted lifecycle JavaScript through the pinned Bun and
runtime guard, without altering the caller or production environment. Blocked lifecycle
scripts also fail the post-install check. Actual failure status and interrupt cleanup are
covered with real child/grandchild processes and an unrelated process that must survive.

A fresh isolated installation took 3.3945686 s; the repeated frozen installation took
0.8691411 s. All 19 manifest/lock/configuration hashes remained unchanged. Seven runtime
records attest actual Bun 1.4.5 execution, including the native-addon lifecycle chain.
Argon2 hash/verify and wrong-password rejection passed on Bun 1.4.5 and actual Node 22.23.1
with Bun absent from the Node host PATH. All five typing configurations passed in that
fresh dependency tree.

The integration checkout then backed up all 16 existing dependency directories and installed
from empty root/workspace directories using the same command. It passed; the repeated
install took 0.684580 s and preserved all 19 metadata hashes. The backups remain outside
the checkout. No old runner remains in manifests or the canonical dependency graph.

## Native tests and exhaustive coverage

The complete native gate passed 1,076 cases across 270 files, with 18,864 assertions and
zero failures. Global coverage is 27,238/27,383 lines (99.47%), reconciling 384 executable
files and nine AST-confirmed type-only files. The source set contains all 378 baseline
executable files plus six new TypeScript tooling modules; no production exclusion was added.

Bun and V8 instrument lines differently, so the percentages do not establish a coverage
improvement. `coverage-reconciliation.json` lists each file's before/after denominator.
The raw global 99% threshold remains mandatory; missing, malformed, stale and below-threshold
reports fail closed, including the 98.999% boundary. The first migration run correctly
refused three missing public export records; existing composition/shell assertions now
exercise those public entry points.

Subsequent focused regressions also pass for the frozen installer, pre-install trust
policy and inherited runtime guard. The final complete pre-push/CI runs include these
additional cases; their final counts will be recorded with the PR.

## Real browser, API and PostgreSQL proof

All production acceptance contexts used Bun tooling and actual Node application hosts
with Bun removed from the application PATH:

| Context | Result | Evidence |
| --- | --- | --- |
| Main | 226 passed, 13.5 minutes | Authentication, authorization/privacy, catalog, DSIP 3D, nutrition, training, backoffice and legal acceptance |
| Imported guide | 4 passed, 7.1 seconds | Published products, DSIP source facts, actual guide rendering and PostgreSQL import |
| Empty catalog | 2 passed, 13.5 seconds | Empty-state behavior and publication through the real product |
| Bun development | 1 passed, 1.2 minutes including startup | Public rendering, registration/confirmation/login, profile write/reload, SQL persistence, stylesheet HMR without reload/lost input and sign-out |

The development smoke exposed unreliable native filesystem notifications in this macOS
worktree. The isolated comparison reproduced that with both Node and Bun. A bounded 100 ms
poll for Bun on macOS passed two edits in 167 ms while preserving the DOM and form; all five
Vite configurations use that mitigation. Other platforms/runtimes keep native defaults.
The full product smoke then passed with fresh dependencies. It restores exact source bytes
in `finally`; native test-watch edit/rerun and interrupt regressions also pass.

The three catalog databases and test ports are isolated; existing shared development data
was not seeded or changed. Runtime reports omit arguments, environment values and secrets.

## Other gates

Root, production, site, web and backoffice typing passed. Full lint passed after clean
installation. Site production builds passed with Turbopack and the explicit webpack
browser contexts. Web, backoffice web, legacy client web/PWA/store, legacy backoffice and
model builds passed under Bun. The secret scan passed; dependency audit found no
vulnerabilities in 836 checked packages. Normal commit hooks passed for commit `76716f5`.

## Performance and remaining delivery gates

The historical focused filter contained a nonexistent filename. The actual preselected
workload is two files and twelve cases. Early focused and no-coverage full-suite samples
remain exploratory: the native checkout still had a local `.env`. They are not used as
final acceptance medians or migration speed claims.

The refined final method, recorded in plan.md before execution, uses three paired focused
samples and three paired complete-check workloads from the final source/dependency tree.
The coverage-enabled full-suite component is reported separately from those same runs,
including exact reconciliation of all baseline case identities and native regression
additions. This removes six duplicate full-suite executions while preserving the focused
20% target, complete-check 5% limit, all quality/security gates and raw coverage scope.

The matrix records bounded concurrency, cache conditions, source/lock hashes, phase
durations, case/skip counts and peak child RSS. No complete-gate performance claim is
made until it passes. Latest-head independent review, resolved comments, green CI, merge
to main and non-forced dev fast-forward remain mandatory. The PR, Linear and shared
memory record the final integration state.

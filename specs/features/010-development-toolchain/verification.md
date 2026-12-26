# Verification: development toolchain

XNU-160 owns delivery. This record distinguishes passing local evidence from the remaining
benchmark, independent-review and CI merge gates. The original Node host was superseded by decision 0049.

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

## XNU-233 · 010/T-014 · AC-007.2 · NFR-003

Measured on 2026-12-26 UTC. On the frozen migration pair, the warm focused median fell
**93.3%** and the complete local gate median fell **28.2%**.
The coverage-enabled test phase alone fell **28.9%**. Both acceptance
thresholds pass. The native process reached a higher peak RSS. Keep the worker
cap at four and avoid competing full runs on the same machine. This comparison
does not estimate the duration of today's larger CI pipeline.

| Metric | Pair 1 | Pair 2 | Pair 3 | Median |
| --- | ---: | ---: | ---: | ---: |
| Vitest focus (s) | 0.40 | 0.63 | 0.45 | 0.45 |
| Bun focus (s) | 0.03 | 0.03 | 0.03 | 0.03 |
| Vitest focus peak RSS (bytes) | 169,246,720 | 169,164,800 | 169,279,488 | 169,246,720 |
| Bun focus peak RSS (bytes) | 36,880,384 | 37,388,288 | 37,371,904 | 37,371,904 |
| Vitest with coverage (s) | 133.03 | 156.35 | 144.38 | 144.38 |
| Bun with coverage (s) | 102.60 | 100.88 | 107.78 | 102.60 |
| Previous complete gate (s) | 155.12 | 181.34 | 170.15 | 170.15 |
| Bun complete gate (s) | 122.18 | 121.09 | 129.40 | 122.18 |
| Previous complete peak RSS (bytes) | 2,876,506,112 | 2,840,051,712 | 2,883,059,712 | 2,876,506,112 |
| Bun complete peak RSS (bytes) | 4,492,410,880 | 4,650,582,016 | 4,745,199,616 | 4,650,582,016 |

### Reproduction

- Apple M5, 10 logical CPUs, 24 GiB, macOS 26.5.2 arm64. Local detached worktrees,
  no local environment file. Only PATH, HOME, locale and HUSKY=0 inherited by
  each command. Frozen installation used empty dependency directories with
  existing package caches, then the installed directories. Single observations,
  respectively 7.84 s and 0.18 s for pnpm, 3.19 s and 0.07 s for Bun.
- The parents of merge `24fbad31` keep the intervening affiliate work on both sides.
  Node 22.23.1, pnpm 11.20.0, Vitest 5.1.2 at
  `85caf7c312fa4d8e833b5425e304f97843ff6497`, lock SHA-256
  `610864c7bcb9b9b6b9180583abb1c732fcdd2143c7f18f35adcdb730941fc37c`.
  Bun 1.4.5 at `215d9bfe765a6848b4c89cea309ec40fa75e37c4`, lock SHA-256
  `5a2c8dfbec0e0f2d31c1b3d5434f42e290cc3413b3cbd04c7b177d09cf002b70`.
  Both frozen dependency sets are recoverable by commit. Historical runtimes
  were confined to those checkouts. The current application and tools use Bun.
- Discard warmups. Run focus and then complete in each pair. Alternate previous
  first, Bun first, previous first. Use four test workers on both sides. Run
  `pnpm test --coverage.enabled=false` and `bun run test` on
  `packages/domain/src/vial.test.ts` and `packages/application/src/start-program.test.ts`
  (12 cases). The original focusedSubset also listed a nonexistent password-policy file.
- Run each commit's pre-push commands in order under bash with failure propagation,
  including history guard, lint, typing, coverage and secrets. Preserve the native
  runtime and host checks. Add a Vitest JSON reporter and Bun JUnit reporter to
  the actual test invocations. Expand the two-command native coverage script
  literally to attach JUnit to the runner and include its coverage validator.
  Measure the whole shell and nested coverage step with macOS `/usr/bin/time -l`.
  RSS is the larger reported process high-water mark, not summed process memory.
  Times have 0.01 s resolution. Browser, watch and hosted CI timing are separate.

### Inventory and gates

Compare multisets of relative file, nested suite and test title with multiplicity.
The original `55d2afa1ea05d541afb5d6df50fb34ac2a583f70` discovery listed 1,021 entries.
Expand the parameterized molecular-structure suite using its actual Vitest JSON
(13 malformed inputs instead of one static title). All 1,033 original cases in
263 files occur in each of the 1,048-case / 266-file pre-migration runs. Every
one occurs in all three native runs of 1,106 cases in 276 files. The 58 extra
cases are tooling and coverage regressions. Zero skipped, failed or missing.
V8 reports 99.03% lines and native coverage reports 27,588/27,736 (99.47%).
The instruments differ, so only each gate's own measure applies.

SHA-256 of the sorted expanded pairs, compact UTF-8 JSON with suite and title
joined by ` > `, for checking the inventory independently:

- Original `5aeaba72086ee7e05188e81f03306017fc19dd96c403fc50938dafc31f9cadb0`
- Previous `02dcd074235bff26feb162407a1d04eae2c21e588c0ef9bfb90c8d4aee4ef3bb`
- Native `63295427690f5f0b1a36e9d56ebf55e7995b0c3cbe0952b4f451b5ea64d86986`

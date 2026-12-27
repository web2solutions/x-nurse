# Plan 027: CircleCI Smarter Testing

- **Spec:** [spec.md](spec.md) (Approved by Eduardo Almeida on 2026-12-24)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Owner approved spec 027 (then numbered 026) on 2026-12-24 |
| II. Spec is source of truth | Pass | Owner choices recorded in spec section 11 |
| III. Testable requirements | Pass | Every FR has an AC |
| IV. Traceability | Pass | Tasks name 027 IDs |
| V. Explicit uncertainty | Pass | No open questions |
| VI. Health data is sensitive | Pass | Disposable test records only |
| VII. Simplicity | Pass | Named suites wrap the current commands |
| VIII. Decisions are recorded | Pass | Decisions 0044, 0045, 0046 and 0048 |
| IX. Public artifacts stay neutral | Pass | CircleCI is already the named gate in 010 and 024 |

## 2. Approach

`.circleci/test-suites.yml` defines one suite per current command family. Default
detected suites are not used: unit coverage needs isolate, parallel workers, timeout,
LCOV and the 99% checker path; browser suites need the existing wrappers, legal
exclusion, and isolated databases.

`bun-coverage` discovers the same `*.test.ts(x)` inventory as `Selection`. Its run
command restores the mixed-job node identity, then calls `bun run test:coverage`, and
writes JUnit for that worker. The verification step hides `parallelism: 3` from the
test-suite runner so node 2 never receives unit files. Shard receipts and the checks
fan-in stay as spec 024. Coverage identity uses `CIRCLE_WORKFLOW_WORKSPACE_ID`
through the provider adapter as `XNU_CI_WORKSPACE_ID` when CircleCI sets it, so a failed verification rerun still reads the order from
the original attempt. That rerun replaces a shard directory left by a successful
node of the failed attempt, then writes a new receipt.

`e2e-main` discovers `e2e/*.spec.ts` except legal acceptance. Its run command writes
the assigned atoms to a test list and calls `bun run e2e --project=chromium`. Job
parallelism stays 4, so static split replaces the legacy timing split. Isolated suites
and legal acceptance each have a named suite whose run command is the current wrapper.
The first assigned slice is saved in cache. A failed rerun that receives only failed
atoms runs that saved slice in full, so the lane receipt stays complete. After
`restore_cache`, the job records whether this job's own non-empty slice file came
back. Files attached from another job do not set that record. If that record is set
and this suite file is missing, the runner fails closed. A CircleCI rerun is
detected when `CIRCLE_WORKFLOW_ID` differs from `CIRCLE_WORKFLOW_WORKSPACE_ID`; a
missing slice on that rerun also fails closed. A first CircleCI run of a
single-node suite writes a slice only when the incoming atoms match the discovered
inventory. `e2e-main` keeps its first-run split because parallelism 4 already
assigns a subset. The test step
stores its exit status and returns success so the slice guard and `save_cache` can
run. `save_cache` has no `when: always`. A later step restores the stored status.
The isolated job requires every isolated suite slice file before that save. For that reason
CircleCI still runs the later isolated suites after a failure. On GitHub Actions, which has no such
rerun, `keep-e2e-status.sh` exits with the suite status and the job stops there (AC-010.5).
The runner command does not pass `--retries`. Development keeps `retries: 0`. Other
suites keep the retry count already set in their Playwright config.

Playwright continues to write `browser-junit` through `BrowserReporter`. Those jobs
keep `store_test_results` and do not also set suite upload. The unit suite sets
`store-test-results: true` and the verification job does not add `store_test_results`.

Credit-charged options stay unset.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Unchanged case files and inventory gates | Existing 024 inventory plus CircleCI parity |
| FR-002 | `bun-coverage` run calls `bun run test:coverage` | Parity; coverage-parts tests |
| FR-003 | Coverage step clears mixed parallelism for the runner; node 2 still skips | Parity of the verification partition |
| FR-004 | `e2e-main` uses `circleci testsuite run "e2e-main"` | Parity; no legacy split |
| FR-005 | Discover excludes legal; fan-in still runs legal | Parity of fan-in order |
| FR-006 | Named isolated suites wrap current scripts | Parity of isolated commands and databases |
| FR-007 | Unit suite uploads; browser jobs keep one store path | Parity of upload steps |
| FR-008 | No credit-charged keys in `test-suites.yml` | Parity reads the suite file |
| FR-009 | Workflow names and local scripts unchanged | Existing parity and package scripts |
| FR-010 | Saved full slice on browser rerun; restored cache miss and CircleCI rerun miss fail closed; single-node first run requires the full inventory; slice cache saved only after every required file exists; runner argv without retry override; `keep-e2e-status.sh` ends the job on GitHub Actions (AC-010.5) | `smarter-browser`, `browser-gate`, and CircleCI parity tests |
| FR-011 | Coverage identity uses the CircleCI workspace id; a verification rerun replaces a leftover shard receipt and writes a new one | Coverage-parts tests |
| NFR-001–003 | Same gates and local commands | Existing suites plus doctor |

## 4. Data model

No product data. Suite files, JUnit output, and coverage receipts are CI evidence.

## 5. Interfaces and contracts

- Suite names: `bun-coverage`, `e2e-main`, `e2e-site-cache`, `e2e-guide-seed`,
  `e2e-empty-catalog`, `e2e-catalog-ac`, `e2e-development`, `e2e-legal`.
- CI invokes `.circleci/test-suite.sh "<suite>"`. On CircleCI it runs
  `circleci testsuite run "<suite>"` and nothing else. On GitHub Actions, the second provider of
  spec 026, it calls the same discover and run programs directly.
- Local complete commands stay `bun run test:coverage` and `bun run e2e`.

## 6. Security and privacy

JUnit and diagnostics keep the current browser reporter rule: case identifiers and
timing only. No secrets in `test-suites.yml`.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Test-suite runner splits coverage across the static-checks node | Coverage step presents a single-node identity to the runner; shard identity is restored inside the suite run |
| Double upload of browser results | Browser jobs keep `store_test_results` and leave suite upload off |
| Empty main-slice list | Run command fails when the assigned list is empty |
| Local CLI too old for `testsuite` | Upgrade the local CLI before doctor |
| Credit-charged options enabled by accident | Parity refuses those keys |
| Failed-only browser rerun writes a partial receipt | Save the first slice and rerun it in full |
| Cache miss on a restored rerun writes a partial slice | Fail closed when the restore marker is set and the suite file is missing |
| Cache miss on a CircleCI rerun writes a partial slice | Fail closed when workflow id differs from workspace id and the suite file is missing |
| First single-node CircleCI run writes a partial inventory | Require incoming atoms to match discover |
| `save_cache` with `when: always` stores an empty key after the guard fails | Capture the test status, save only after the guard passes, then restore the status |
| Isolated guard accepts any one slice file | Require every isolated suite slice file before the cache save |
| `--retries=1` overrides development `retries: 0` | Runner argv does not pass `--retries`; Playwright configs keep their retry counts |
| Verification rerun rejects the original coverage order | Bind order and receipts to `CIRCLE_WORKFLOW_WORKSPACE_ID` |
| Verification rerun cannot rewrite a successful shard directory | Replace that shard directory only when the workflow id differs from the workspace id |
| Coverage log hides the identity refusal | Print coverage identity errors through `coverage-log.sh` |

## 8. Decisions

- [0044 — CircleCI Smarter Testing](../../decisions/0044-smarter-testing.md)
- [0045 — Browser failed reruns keep complete receipts](../../decisions/0045-smarter-testing-rerun-receipts.md)
- [0046 — Browser rerun cache misses fail closed](../../decisions/0046-smarter-testing-rerun-cache.md)
- [0048 — Coverage reruns keep the CircleCI workspace identity](../../decisions/0048-smarter-testing-coverage-rerun.md)

## 9. Rollout

One pull request to `dev`. Rollback restores the previous CircleCI config and removes
`test-suites.yml`. Required status names do not change.

## Rerun of a browser slice

Keep each originating workflow id in the receipt. Scope lookup to the provider workspace when present, otherwise to the exact workflow. Validate scope, revision, group and all discovered cases. Do not scan other folders or overwrite existing results. A collision requires a full rerun.

The XNU-362 regression replays a missing complete main lane and a retained
isolated group. In a separate local check, the 16 input receipts from
[run 51782349966](https://github.com/web2solutions/x-nurse/actions/runs/51782349966)
at `51045508` were replayed through two simulated workflow ids in one workspace.
The gate rejected a missing main-1 lane. It verified 599 cases before legal and
600 complete, with zero retries and one local-only skip. The test does not
certify a live CircleCI rerun. If the provider omits the workspace id or
two persisted layers collide, rerun the full workflow. Do not copy receipts.

### XNU-362 • T-011 verification

Inspect each archived CircleCI fan-in independently. Match discovery to the files
and baseline on that revision. Reproduce the split, check the complete fallback
unchanged, then replay the partial job with the current writer in a scratch directory.

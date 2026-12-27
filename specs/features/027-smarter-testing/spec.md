# Spec 027: CircleCI Smarter Testing

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-24
- **Last updated:** 2026-12-25
- **Related:** 010, 024, constitution III and XII, decisions 0022, 0039, 0044, 0045, 0046 and 0048, Linear XNU-328, XNU-362

> The owner asked on 2026-12-24 to set up CircleCI Smarter Testing for this project.
> The owner chose free capabilities only, and asked that both the unit suite and the
> browser suites use it. Spec 024 remains the complete-verification contract.

## 1. Problem

CircleCI already runs the complete gate. The main browser job still splits files with the
legacy timing split. Unit results are not uploaded as a test suite. A failed workflow
rerun repeats every case. The owner wants the free Smarter Testing capabilities without
dropping a case, lowering the 99% line gate, or changing the required status names.

## 2. Goals

- Run the unit coverage suite and every browser suite through the CircleCI test-suite
  runner.
- Keep every case, the 99% line gate, isolated databases, and the required statuses
  `checks`, `e2e`, and `zap-baseline`.
- Gain the free capabilities: static split of a homogeneous parallel job, cheaper failed
  reruns, and uploaded test results.
- Leave credit-charged capabilities off.

## 3. Non-goals

- Test impact analysis, dynamic test splitting, dynamic parallelism, or automatic rerun
  of failed cases inside the same job.
- Product behavior, UI, API, catalog, or coverage-scope changes.
- Lowering the 99% gate, deleting cases, or changing ZAP.
- Changing the required GitHub contexts.

## 4. Users and roles

| Role | Description | Need |
| --- | --- | --- |
| Developer or agent | Pushes a branch and waits for the complete gate | Same proof, uploaded results, cheaper failed reruns |
| Reviewer | Reads CI on the pull request | Every previous case still runs and fails closed |
| Release operator | Merges to `dev` and later `main` | Required status names stay the same |

## 5. User scenarios

### Scenario 1: Pull request verification

1. A branch is pushed and CircleCI starts.
2. Unit coverage still runs as two shards beside the static checks, then the fan-in
   applies the 99% gate.
3. The four main browser slices still run at the same time, each on its own database.
4. Isolated browser suites and legal acceptance still run in their current jobs.
5. Each test job uploads results. A missing case, a dropped shard, or a coverage report
   below 99% still fails the gate.

### Scenario 2: Failed workflow rerun

1. A workflow fails because some cases failed.
2. The operator reruns the workflow from failed.
3. Unit coverage still reruns the full assigned shard, because the verification job
   hands off to the spec 024 coverage command and the 99% fan-in needs a complete
   shard receipt. The coverage order and shard receipts stay bound to the CircleCI
   workspace of the original attempt, which a rerun keeps when it changes the
   workflow id. A successful shard left by the failed attempt is replaced by that
   full rerun.
4. A browser job reruns the full slice that the first attempt assigned, so the lane
   receipt still lists every case of that slice. The development suite keeps
   `retries: 0`. Other suites keep the retry count already set in their Playwright
   config. The runner command does not pass `--retries`.
5. If CircleCI restored a saved slice cache and this suite file is missing, the job
   fails closed. A CircleCI rerun with a missing suite file also fails closed. On a
   first CircleCI run of a single-node suite, the incoming atoms must be the full
   discovered inventory. The slice cache is saved only after every required slice
   file of that job is non-empty, and a failed test step still saves that cache
   before the job reports the test failure.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Complete verification must keep every existing unit, architecture, and browser case that spec 024 keeps. | Must |
| FR-002 | The unit coverage run in CI must execute through the CircleCI test-suite runner and must still produce the two shard receipts that the 99% fan-in combines. | Must |
| FR-003 | The mixed verification job must not let the test-suite runner split unit files across the static-checks node. | Must |
| FR-004 | The main browser job must replace the legacy timing split with the test-suite runner and keep four parallel slices, each with its own database, ports, and site build. | Must |
| FR-005 | Legal acceptance must stay out of the main browser split and must still run once in the fan-in job after inventory reconciliation. | Must |
| FR-006 | The isolated browser suites must each run through the test-suite runner and keep their isolated databases and origin-specific builds. | Must |
| FR-007 | Each suite run must upload JUnit results. A job must not both set suite upload and keep a `store_test_results` step for the same results. | Must |
| FR-008 | Credit-charged Smarter Testing capabilities must stay off. | Must |
| FR-009 | Required status names `checks`, `e2e`, and `zap-baseline` must stay. Local `bun run test:coverage` and unsplit `bun run e2e` must stay. | Must |
| FR-010 | A failed browser rerun must still produce a complete lane receipt. The development suite must keep its configured retry count of zero. | Must |
| FR-011 | A failed verification rerun must still read the coverage order of the original CircleCI workspace and must rerun the full assigned shard. | Must |

### Acceptance criteria

- **AC-001.1** — Given the unit and browser manifests from `origin/dev` before this
  change, when complete verification runs after this change, then every previous case
  title is still present, and no new skip hides a failure.
- **AC-002.1** — Given a pull request, when the coverage workers run, then each worker
  invokes the test-suite runner, writes a shard receipt, and the fan-in still applies
  the global 99% line gate.
- **AC-003.1** — Given the verification job with three nodes, when node 2 runs, then it
  still runs only the static checks and does not run unit coverage.
- **AC-004.1** — Given a pull request, when the main browser job runs, then four slices
  execute at the same time through the test-suite runner, the legacy `circleci tests
  split` command is absent, and legal acceptance is not in that split.
- **AC-005.1** — Given the fan-in browser job, when Chromium and isolated receipts
  reconcile, then legal acceptance still runs once afterwards.
- **AC-006.1** — Given the isolated suites, when CI runs, then empty-catalog, guide-seed,
  site-cache, catalog-ac, and development each keep their own database and still pass
  through the test-suite runner.
- **AC-007.1** — Given a finished unit or browser job, when the CircleCI Tests tab is
  read, then uploaded results are present, and the job does not store the same results
  twice.
- **AC-008.1** — Given the suite configuration, when it is read, then test impact
  analysis, dynamic test splitting, dynamic parallelism, and automatic in-job rerun are
  absent.
- **AC-009.1** — Given the workflow, when it is read, then the required jobs remain
  `checks`, `e2e`, and `zap-baseline`, and the local coverage and unsplit browser
  commands remain.
- **AC-010.1** — Given a failed browser slice, when the workflow is rerun from failed,
  then the job runs the full assigned slice again and the lane receipt still matches
  discovery. A partial lane receipt fails the browser gate.
- **AC-010.5** — Given a browser suite that fails, when the active provider is GitHub Actions, then
  its job stops there (026/FR-011). On CircleCI the later suites still run, because a rerun of the
  failed job needs the slice file of each one.
- **AC-010.2** — Given the development suite, when the runner starts Playwright, then
  the command does not override retries, and a development case with more than one
  attempt fails the browser gate.
- **AC-010.3** — Given a CircleCI browser job whose slice cache was restored, or a
  CircleCI rerun, when this suite slice file is absent, then the job fails closed
  and does not write the incoming atoms as a new first slice. On a first CircleCI
  run of a single-node suite, incoming atoms that are not the full discovered
  inventory also fail closed.
- **AC-010.4** — Given a browser job, when the slice cache is saved, then every
  required slice file of that job is non-empty, and the save does not run after that
  guard fails.
- **AC-011.1** — Given a coverage order prepared for a CircleCI workspace, when
  verification is rerun from failed with a new workflow id and that same workspace
  id, then each coverage worker accepts the order, replaces any shard receipt left
  by the failed attempt, and writes a new shard receipt. A different workspace id
  fails closed.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Quality does not regress. | Same cases, 99% lines, isolated databases, real Postgres browser proof, ZAP unchanged |
| NFR-002 | Parallel slices stay isolated. | Distinct database, ports, and site build per main slice |
| NFR-003 | Local complete commands stay valid. | `bun run test:coverage` and `bun run e2e` still run the full local proof |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Test-suite runner | The CircleCI command that discovers and runs a named suite |
| Free capability | Static split, failed-workflow rerun, and uploaded results |
| Credit-charged capability | Impact analysis, dynamic split, dynamic parallelism, in-job rerun |
| Mixed verification job | The job whose three nodes split coverage and static checks |

## 9. Health data and privacy

- **Data involved:** Disposable test accounts and test health records only.
- **Who can see it:** Existing test operators.
- **Retention and deletion:** Existing isolated test lifecycle. Uploaded results must not
  contain passwords, tokens, or private catalog inputs.

## 10. Edge cases and errors

- A coverage worker that cannot write a receipt fails before the 99% fan-in.
- A main browser slice that receives an empty file list fails closed.
- A suite configuration that enables a credit-charged option fails the parity test.
- Doctor or CI that cannot find the test-suite runner fails closed; the raw test command
  is not a silent fallback.
- A browser rerun that receives only the previously failed atoms still runs the saved
  full slice. A partial lane receipt fails closed.
- The development suite does not receive a retry override. Other suites keep the
  retry count in their Playwright config.
- A restored slice cache with a missing suite file fails closed.
- A CircleCI rerun with a missing suite file fails closed.
- A first CircleCI run of a single-node suite refuses atoms that are not the full
  discovered inventory.
- The slice cache is saved only when every required slice file of that job is
  non-empty.
- A verification rerun whose workspace id does not match the coverage order fails
  closed. The coverage log keeps that refusal visible.

## 11. Open questions

None. The owner chose free capabilities only, and both the unit suite and the browser
suites, on 2026-12-24, then instructed implementation of the confirmed plan.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-24 | Draft from the owner's Smarter Testing request. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Owner chose free capabilities only and both unit and browser suites, confirmed the plan, and instructed implementation. | Eduardo Almeida |
| 2026-12-24 | Review of pull request 310: browser failed reruns repeat the full assigned slice so receipts stay complete; development keeps retries at 0; unit reruns stay full-shard. Safe default recorded in decision 0045. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Renumbered from 026 to 027, and decisions from 0040/0041 to 0044/0045, because open pull requests already claim those identifiers. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 310: a restored cache with a missing slice fails closed; the slice cache is saved only after every required slice file exists; the runner no longer passes `--retries`. Safe default: Playwright configs keep their existing retry counts. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Decision 0044 now matches 0045: a failed browser rerun repeats the full saved slice. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 310: a CircleCI rerun with a missing slice fails closed; a first single-node run refuses a partial inventory; verification JUnit proof uses node total 3 and asserts the suite file. Safe default: `e2e-main` keeps a first-run split because parallelism 4 already assigns a subset. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Decisions 0044 and 0045 restored to the first accepted text. Later cache-miss, cache-save and retry rules recorded in decision 0046. | Cursor for Eduardo Almeida |
| 2026-12-25 | Spec 026 adds GitHub Actions as the second provider. CircleCI still uses only its test-suite runner; the mirror calls the same programs through `.circleci/test-suite.sh`. No requirement changes. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Pull request 318: a verification rerun keeps the original CircleCI workspace identity so the coverage order and shard receipts still match. Safe default recorded in decision 0048. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Review of pull request 318: decision 0047 is already claimed by pull requests 312 and 316, so the coverage-rerun record is 0048. | Grok Build for Eduardo Almeida |
| 2026-12-27 | 026/FR-011 stops a verification at its first failure: AC-010.5 (XNU-446). | Claude Code for Eduardo Almeida |

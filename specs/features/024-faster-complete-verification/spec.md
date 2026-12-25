# Spec 024: Faster complete verification

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-21
- **Last updated:** 2026-12-24
- **Related:** 010 (faster development and verification), 005, 009, constitution III and XII, decisions 0005, 0022 and 0039, AGENTS.md section 9, Linear XNU-276

> The owner asked on 2026-12-21 for a report on whether every test is necessary, then
> asked to mitigate every finding in one pull request to `dev`. Spec 010 forbids deleting
> tests, weakening gates, or changing the coverage scope without an approved change.
> This spec is that change. The owner answered every decision in the 2026-12-21 wizard
> and instructed implementation in one pull request to `dev`.

## 1. Problem

Complete verification takes too long. On CircleCI pipeline 500 (`origin/dev` `6742eca0`,
2026-12-20) the workflow wall clock was 33.9 minutes. The `e2e` job took 33.2 minutes, of
which the main browser suite took 27.4 minutes. The `checks` job spent 12.0 minutes on the
99% coverage gate. Pre-push repeats that coverage gate on every push.

The suite is large because the product is proved on the real screen, the real API and real
Postgres. Most cases map to acceptance criteria and stay. The delay comes from running
almost every browser case in one job, rebuilding the public site once per isolated suite
inside that job, and from a coverage inventory that still names the retired prototypes
while omitting the product front ends.

## 2. Goals

- Keep every acceptance-criterion proof, the 99% line gate, isolated catalog suites, and
  the real-browser definition of done.
- Shorten the wall clock of complete CI verification without dropping cases.
- Make the coverage inventory name the product front ends that customers and operators use.
- Keep one pull request to `dev` for the whole mitigation.

## 3. Non-goals

- Product behavior, UI copy, API contracts, or catalog content.
- Deleting an acceptance-criterion test, a privacy test, an accessibility test, or an
  isolated-suite test.
- Lowering the 99% line gate or dropping ZAP.
- Retiring `apps/client`, `apps/backoffice`, or `apps/model`. Decision 0005 still owns that
  retirement.
- Changing the gate names `checks`, `e2e`, and `zap-baseline`. Spec 026 lets the hosted deploy
  accept them from the active provider, CircleCI or GitHub Actions (026/FR-006).
- Changing the public site to read compiled origins at runtime.

## 4. Users and roles

| Role | Description | Need |
| --- | --- | --- |
| Developer or agent | Pushes a branch and waits for the complete gate | Shorter wait, same proof |
| Reviewer | Reads CI on the pull request | Every previous case still runs and fails closed |
| Release operator | Merges to `dev` and later `main` | Required status names stay the same |

## 5. User scenarios

### Scenario 1: Pull request verification

1. A branch is pushed and CircleCI starts.
2. Unit coverage, lint, typing, and the browser suites run.
3. The browser suites finish sooner because four main-suite slices and the isolated-suite
   job run at the same time, each on its own database.
4. The required `e2e` status succeeds only when every slice and the isolated-suite job
   succeeded.
5. A missing slice, a reused build with the wrong public origin, or a dropped case fails
   the gate.

### Scenario 2: Local complete gate

1. Pre-push runs toolchain, guard, lint, typecheck and secrets. Coverage stays a CI gate
   and a local command; it does not run in the pre-push hook.
2. A developer can still run the whole browser suite with the existing local commands.
3. A developer can run one CI slice with the same isolation rules.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Complete verification must keep every existing unit, architecture, and browser case that proves an acceptance criterion, a privacy rule, an accessibility rule, or an isolated catalog state. | Must |
| FR-002 | Continuous integration must run the main browser suite as four parallel slices. Each slice uses its own database, ports, and public-site build. | Must |
| FR-003 | The empty-catalog, guide-seed, site-cache, catalog-ac, and development browser suites must keep their isolated databases and must run in one job beside the main slices, sequential inside that job. | Must |
| FR-004 | The required gate `e2e` of the active provider must succeed only when every browser slice and every isolated suite succeeded. Deploy and the merge rule keep that name on both providers (026/FR-006). | Must |
| FR-005 | A public-site production build must be reused only when its compiled public origins match the slice that serves it. A mismatched origin fails closed. | Must |
| FR-006 | The coverage inventory must include the product front ends `apps/web`, `apps/site`, and `apps/backoffice-web`, including `.ts` and `.tsx` production files, and must keep the global 99% line gate. | Must |
| FR-007 | Until decision 0005 retires them, `apps/client`, `apps/backoffice`, and `apps/model` stay in the coverage inventory and keep their unit tests. | Must |
| FR-008 | Pre-push must keep toolchain, guard, lint, typecheck and secrets. The 99% coverage gate runs on CI. `bun run test:coverage` remains the local coverage command. | Must |
| FR-009 | Visual, layout, and glance browser cases must keep every unique assertion. A case may move to another file; its assertion may not disappear. | Must |
| FR-010 | This work lands in one pull request to `dev`, with measured before-and-after wall clocks on the same CircleCI resource class. | Must |
| FR-011 | Support local affected Bun tests and prioritize affected files in complete CI where history permits. Guard the pinned selector, tool runtime and strict types. | Must |
| FR-012 | Validate the exact browser inventory with separate legal execution, current-run evidence and isolated origins. | Must |
| FR-013 | Overlap independent static checks, coverage and baseline scans. Preserve all checks, scanner policies, failure propagation, runtime evidence and private data boundaries. | Must |

### Acceptance criteria

- **AC-001.1** — Given the browser and unit manifests from `origin/dev` before this change,
  when complete verification runs after this change, then every previous case title is
  still present, and no new skip hides a failure.
- **AC-002.1** — Given a pull request, when the active provider runs, then four main-suite slices
  execute at the same time, each against a database no other slice writes.
- **AC-002.2** — Given two slices of the main suite, when both publish catalog rows, then
  neither slice reads the other slice's rows.
- **AC-003.1** — Given the isolated suites, when CI runs, then empty-catalog, guide-seed,
  site-cache, catalog-ac, and development each keep their own database and still pass.
- **AC-004.1** — Given one failed browser slice, when the workflow finishes, then the
  required `e2e` status is not success.
- **AC-004.2** — Given every browser slice green, when fan-in runs, then the gate `e2e`
  of the active provider succeeds and the hosted deploy recognizes it (026/FR-006).
- **AC-005.1** — Given a site build compiled for origins A, when a slice configured for
  origins B starts, then the suite refuses to run.
- **AC-006.1** — Given the coverage inventory, when the gate runs, then every executable
  production file under `apps/web`, `apps/site`, and `apps/backoffice-web` is present in
  the report, and a missing file fails the gate.
- **AC-006.2** — Given a coverage report below 99% after the inventory widens, when the
  gate runs, then it fails. The gate is not lowered to absorb the new files.
- **AC-007.1** — Given the current tree, when coverage runs, then `apps/client`,
  `apps/backoffice`, and `apps/model` remain in the inventory.
- **AC-008.1** — Given a push, when the pre-push hook runs, then lint and typecheck still
  run, `test:coverage` does not run in the hook, and CI still runs `test:coverage`.
- **AC-009.1** — Given the visual, layout, and glance specs listed in the plan, when the
  suite runs, then each unique assertion named in those specs still has a test.
- **AC-010.1** — Given CircleCI `large` and the same commit family as the baseline, when
  the mitigated pipeline finishes green, then the workflow wall clock is recorded beside
  the historical baseline of pipeline 500 and pipeline 595. The target is at most 900
  seconds including queue, preparation and final required jobs. Report retries, executor
  minutes and sample size. Compare like workloads. A timeout never passes.
- **AC-011.1** — Local selection uses the dev merge base, local edits and new files.
  Cover TSX and dynamic consumers. Mixed unknown paths, global changes, unsafe output,
  stale base, timeout and empty impact on relevant changes default to full verification.
- **AC-011.2** — CI runs all coverage tests once. Under valid timings, show earlier affected
  execution and visible failure on a controlled comparison. Cold or invalid state defaults
  to normal order. Never retry a failed test as a selection fallback.
- **AC-012.1** — Each intended case belongs to exactly one group. Legal runs after Chromium
  on accepted prior terms. Stale, missing, cancelled, duplicate, or wrong-origin evidence
  cannot pass. Preserve retries separately from unique cases and justify environment skips.
- **AC-013.1** — Failure in either checks group or any of the three ZAP targets, or a missing
  required report, prevents success. Do not shorten scans or bypass static checks.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Quality does not regress. | Same cases, 99% lines, isolated databases, real Postgres browser proof, ZAP unchanged |
| NFR-002 | Parallel slices stay isolated. | Distinct database, ports, and site build per slice; no server reuse |
| NFR-003 | Complete CI verification becomes shorter. | Complete workflow at most 900 seconds on CircleCI `large` |
| NFR-004 | Local complete commands stay valid. | `bun run test:coverage`, `bun run e2e`, and the isolated `e2e:*` scripts still run the full local proof |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Complete verification | The current checks, browser suites, and ZAP gate |
| Main browser suite | The Playwright suite that today runs as `bun run e2e` |
| Slice | One parallel CI executor that runs a named subset of the main suite |
| Isolated suite | empty-catalog, guide-seed, site-cache, catalog-ac, or development |
| Fan-in | The job that publishes the required `e2e` status after every slice |
| Product front end | `apps/web`, `apps/site`, `apps/backoffice-web` |
| Prototype front end | `apps/client`, `apps/backoffice`, `apps/model` |

## 9. Health data and privacy

- **Data involved:** Disposable test accounts and test health records only.
- **Who can see it:** Existing test operators.
- **Retention and deletion:** Existing isolated test lifecycle. Reports must not contain
  passwords, tokens, or private catalog inputs.

## 10. Edge cases and errors

- A slice that cannot create its database fails before any browser case runs.
- Two slices must not share Mailpit mailboxes in a way that lets one slice read another
  slice's confirmation mail. Each slice uses its own Mailpit.
- A fan-in job that starts when a slice was cancelled fails closed. CircleCI does not
  start the fan-in when a required slice failed; the required `e2e` status then stays
  unsuccessful.
- Widening coverage may expose files below the line share. The mitigation is more tests,
  never a lower gate.
- Local `bun run e2e` still runs the unsplit main suite, so a developer without CircleCI
  still proves the same cases.

## 11. Open questions

None. The owner answered the 2026-12-21 wizard:

- Four parallel slices of the main suite.
- Isolated suites in one parallel job of their own, sequential inside that job.
- Fan-in job keeps the CircleCI job name `e2e`.
- Coverage widens to the product front ends and stays at 99%.
- Prototype tests and prototype coverage stay until decision 0005 retirement.
- Pre-push drops coverage; coverage stays on CI. This reverses the draft default and
  010/AC-007.1 for the hook only.
- Visual cases stay, with every assertion.
- Acceptance-criterion cases stay.
- One site build per slice, origins must match.
- Local `bun run e2e` stays unsplit.
- The 2026-12-23 target of 15 minutes supersedes the 33.9-minute historical baseline.
- Spec approved; implement in one pull request to `dev`.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-21 | Draft from the owner's request to mitigate the test-suite report in one pull request to `dev`. Implementation not started. | Grok Build for Eduardo Almeida |
| 2026-12-21 | Owner answered the wizard, approved the spec, and instructed implementation in one pull request to `dev`. Pre-push coverage is the one reversal of the draft default. | Eduardo Almeida |
| 2026-12-23 | Approved 15-minute goal, local bun-affected, full CI priority, checks, caching, builds and ZAP in the same PR. | Eduardo Almeida |
| 2026-12-24 | Owner amended FR-004: the gate `e2e` belongs to the active provider of spec 026 (XNU-325, decision 0042). The non-goal on deploy contexts, AC-002.1 and AC-004.2 say the same. | Claude Code for Eduardo Almeida |

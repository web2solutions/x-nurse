# Plan 024: Faster complete verification

- **Spec:** [spec.md](spec.md) (Approved by Eduardo Almeida on 2026-12-21)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-24

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Owner approved spec 024 on 2026-12-21 |
| II. Spec is source of truth | Pass | Wizard answers recorded in spec section 11 |
| III. Testable requirements | Pass | Every FR has an AC |
| IV. Traceability | Pass | Tasks name 024 IDs |
| V. Explicit uncertainty | Pass | No open questions |
| VI. Health data is sensitive | Pass | Disposable test records only |
| VII. Simplicity | Pass | Four slices, one isolated job, one fan-in |
| VIII. Decisions are recorded | Pass | Decision 0039 |
| IX. Public artifacts stay neutral | Pass | No external product names |

## 2. Approach

CircleCI job `e2e-main` uses `parallelism: 4`. Each executor starts its own Postgres and
Mailpit, migrates, builds the site for the default origins, stamps those origins, splits
`e2e/*.spec.ts` with CircleCI timings, and runs that slice. Job `e2e-isolated` keeps the
five isolated suites and their origin-specific builds. Job `e2e` requires both and keeps
the required status name. It restores the site build made by worker zero before
browsing. Exclude caches from the archive, bind it to the workflow and revision, and
verify its checksum, BUILD_ID and four origins. A fresh Postgres instance holds the
prior accepted terms and the new publication. The real site must confirm the signed
refresh before the acceptance step can succeed. Verify an independent Playwright
inventory against the baseline and each receipt before and after this step.

`tools/e2e/src/site-build-stamp.ts` writes and checks the compiled origins. Production
Playwright configs refuse a stamp that does not match the suite origins.

`SourceInventory` adds `apps/web/src`, `apps/site/src`, and `apps/backoffice-web/src`,
including `.tsx`. Prototype roots stay. The 99% checker stays. Missing lines get unit
tests. `.husky/pre-push` drops `test:coverage`. CI `checks` keeps it.

Local `bun run e2e` stays unsplit. Visual specs stay.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Unchanged case files; slice split by file, not by deletion | Parity inventory of spec titles; CircleCI parity |
| FR-002 | `e2e-main` parallelism 4, per-executor services | CircleCI config test; slice isolation is the machine boundary |
| FR-003 | `e2e-isolated` sequential suites | CircleCI parity of isolated commands and databases |
| FR-004 | Fan-in job named `e2e` requiring both browser jobs | Workflow parity; the deploy waiter reads the three gates of one provider (026/FR-006) |
| FR-005 | Origin stamp write after build, check in production configs | Unit test of mismatch refusal |
| FR-006 | Widened `SourceInventory` | Inventory test; coverage gate |
| FR-007 | Prototype roots remain | Inventory test |
| FR-008 | Pre-push without coverage; CI checks keep coverage | Hook and CircleCI parity tests |
| FR-009 | Visual specs untouched | File list remains |
| FR-010 | One PR; wall clocks on the PR | CircleCI pipeline after push |
| NFR-001–004 | Same gates, isolated machines, local commands | Existing suites plus new parity tests |
| FR-011 | Use pinned CLI JSON through Bun, conservative local impact and disposable timing hints | Selection, cold/full fallback, priority and error tests |
| FR-012 | Split ordinary Chromium files, isolate legal, validate identities and reports | Reject missing, repeated and stale evidence |
| FR-013 | Separate coverage from static work, overlap independent scans and verify reports | Negative exit tests and workflow parity |

Only trust validated timing records. Keep the production Node boundary and exact lock.
For the 900 second target, measure the slowest simultaneous lane and total elapsed time.
Use 780 seconds for the initial lane budget and reserve 120 seconds for scheduling and
aggregation. Compare warm and cold runs separately, never substitutes for the full gate.

Pipeline 599 spent 742 seconds serving and scanning. Two ZAP containers requested the
same missing image on a cold machine. Download it once alongside the production builds
on that machine. Require both to succeed in the same step before serving. Preserve
all three targets, scan durations, report checks and scanner policy (FR-013). Bound each
readiness probe to its remaining budget, including a server that accepts but stalls.

Pipeline 601 exposed two dependencies on the machine or neighboring cases. Give the
isolated API a test-only blocked-name pattern and verify that it returns protected catalog
entries in a clean home directory. Do not change production filtering. The SEO cases own
a fresh published product, verify its public listing and archive it through the API even
on failure. Keep every metadata assertion. Add the two new browser IDs from dev fd650eaf
to the pinned baseline, retaining all 537 earlier IDs. Cold local webpack compilation of
the six fixed pages took 46.3 seconds on the development machine. Use the Playwright slow
modifier only on this one case during local development. All CI and production-site time
budgets stay unchanged. Navigation and per-assertion limits still apply.

## 4. Data model

No product schema change. Each CI slice uses its own Postgres database on its own
machine.

## 5. Interfaces and contracts

- Stamp file: `apps/site/.next/xnu-build-origins.json` with `api`, `web`, `site`,
  `backoffice`.
- Environment: existing `NEXT_PUBLIC_*` and suite ports.
- CircleCI jobs: `coverage-order`, `verification`, `checks`, `e2e-main`, `e2e-isolated`, `e2e`, `zap-baseline`.

## 6. Security and privacy

Slice isolation keeps confirmation mail and catalog writes off another slice. Reports
still omit secrets. Name-guard patterns stay in the job environment.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A slice split drops a spec file | Split uses the full `e2e/*.spec.ts` glob; isolated folders stay out of that glob |
| Fan-in skipped after a failed slice leaves `e2e` pending | Pending is not success; merge stays blocked (AC-004.1) |
| Widened coverage falls below 99% | Add unit tests; do not lower the gate |
| Bun LCOV omits a TSX file | Gate fails closed on a missing inventory file; fix instrumentation or add the record path the checker already requires |
| Stamp missing on a production suite | Check fails closed before servers start |
| Pre-push no longer catches a coverage drop | CI `checks` still runs `test:coverage` |

## 8. Decisions

- [0039](../../decisions/0039-parallel-browser-slices.md)

## 9. Rollout

One pull request to `dev`. Rollback restores the previous CircleCI job, inventory, and
pre-push hook together. No data migration.

### T-014. Parallelize the complete coverage run

Pipeline 599 exceeded the 900-second target in the coverage step alone. Use two native
Bun shards alongside the static checks, on the same CircleCI large executor class.
Resolve history and run the affected selector once in coverage-order, beside the browser
and security jobs. Save one order file scoped to the workflow and revision. This avoids
a race where dev advances or a newer cache appears between the two worker starts.
Both workers consume that file, including an explicit cold order if selection fails.
A stale or missing file fails before testing. This adds one short setup machine to the
coverage branch. Measure it against the full workflow, including queues and executor time.
Each shard runs discovery with isolation, coverage and timings, then supplies its actual
test file list and raw LCOV in a workflow-scoped workspace. The required checks job verifies
both successful shards, the static lane, revision, workflow and the exact disjoint inventory.
The serial checks job accepts CircleCI's 0 of 1 metadata or both node variables absent.
Partial metadata fails, and verification always needs both values.
It combines the original LCOV records, checks the unchanged source inventory and runs the
99% gate once. Only this job can publish a full dev timing history. Local full verification
keeps one command and all tests. Missing or conflicting receipts fail the run.

## Integration on dev after #294 (XNU-302, T-015)

Pipeline 605 exposed a test that invokes the exporter on the checkout despite creating
a temporary fixture. Direct both the input and output of the CLI entry test to that
fixture. Compare the committed change set in full and reject tracked seed or source
mutations on either coverage worker. The eight side effects already published by #294
belong in a durable compound input outside the two refreshable caches. Preserve order
and exact fields through the contract and name checks. Only clear the corresponding gap
when the verified list exists. Verify the real catalog API and harm-control page in the
isolated guide-seed browser case (023/FR-008). Its existing guide-only bootstrap
returned 404 for attached products because the base products were missing. Load the
committed compound rows explicitly referenced by guide attachments before API boot in
the suite's own database. The full snapshot overlaps three guide slugs (XNU-303).
Restrict the fixture to the declared attachment owners, leave the original peptide
ownership and count proof intact, and exclude food and demo accounts. No clinical
content is inferred. Probe the wrapper with the shared database name and a wrong service
port and require it to fail before starting the seed.

## Dynamic test readers (T-016)

The model's schema scan reads the tests themselves. Vite enters the client and backoffice
prototypes through HTML, outside the static TypeScript import graph. Include the model
reader for test edits and both build readers for relevant product or workspace source
edits. Preserve the normal full fallback for an unexplained change. Recheck every
original test title against dev and keep the CLI test's original name. Flush the first
sanitized failure immediately. Bun repeats failures in a summary after the final file,
so do not attribute a repeated summary to that file.

### Local regression evidence (024/AC-001.1, AC-003.1, AC-011.1 and AC-011.2)

Two failing selector tests reproduced omissions in the model scan and HTML-driven Vite
builds. Both now include the missing readers. The guide wrapper rejects an unrelated
database before seeding. The title comparison against fd650eaf found no deleted case
titles or new skip, only or fixme annotations. The focused run passed 147 tests across
22 files with 5,061 assertions.

A controlled Bun 1.4.5 comparison used 20 TSX tests, two native shards, four workers
per shard and the CI log filter. Five paired runs alternated order. With the affected
file removed from measured timing hints, its median start moved from 10th (248 ms) to
2nd (62 ms) on its shard. The first visible failure moved from 9th (256 ms) to 1st
(69 ms). Median shard duration was 328 ms in both conditions. Each pair ran all 20
files once, reported the same failing case, kept shard exits 1 and 0, and preserved
the same 62 of 62 executable lines across 21 sources. This measures feedback latency.
The workflow wall clock is measured separately.

## Playwright serial retries (T-017)

Pipeline 609 exposed a valid replay that the receipt gate rejected. Playwright restarts
an entire serial group after one failure. Earlier successes run again and deferred cases
have an initial skipped attempt. Keep both attempts. Require a contiguous same-file
replay around a failed or timed-out case, ending in a pass for every participant. Apply
the same validation on capture and reconciliation. Never allow an interrupted run,
an orphaned skip or a second retry. Keep the single environment-only exception unchanged.
Test a real serial group and a modified receipt before running all four workers again.

The same worker imported overlapping snapshots in parallel on a new database. Take
a session-scoped Postgres advisory lock during E2E imports of the shared food source
IDs. The two-worker run also reproduced a recipe macro being repopulated while its
temporary absence was under test. Use an independent key for imports and hold it
through a UI assertion only for a temporary catalog mutation, restoring the row in
a finally block. Acquire a launch lock first if both are needed. Exercise
the six relevant files in parallel against a fresh database without retries. XNU-304
tracks concurrent production imports separately because the sanitized CI log does
not establish the underlying SQL error.

## Rate-limit isolation (T-018)

Worker zero in pipeline 611 ran the sign-in budget assertion while the attendance
suite cleared the shared attempts table. Coordinate E2E resets and the three limit
proofs through a dedicated session lock in their own database. Give each assertion
a clean initial window and release the lock in finally. No production limiter,
threshold, HTTP expectation or retry policy changes. Run the real sign-in case with
concurrent E2E resets on an isolated database and rerun the social budget proofs.

The backoffice reports some writes before the follow-up read enables the next action.
Exercise the existing assertions after both conditions hold within the original timeout.

## Release acceptance follow-up (XNU-357)

For FR-003 and FR-012, run the full production seed and its catalog assertions on the
single-worker catalog-ac database. Serve the member UI on that suite's assigned web origin.
Retain the real diary, API, seed and exact public counts. Test discovery must find the case
once and only in the isolated lane. Keep AC-015.4 on the main database with a unique food
name and separate write, storage, sign-in, screen and API assertions. On failure report
only a predefined stage code. Do not serialize errors, step titles or account data.

### XNU-363 · Catalog timing diagnostics

For FR-012, log elapsed milliseconds for a fixed list of catalog steps using
the existing reporter. Do not log arbitrary titles, screenshots or errors.
Keep receipt format and reconciliation unchanged.

## PR 351 coverage submission regression (XNU-522)

For FR-001, FR-006 and AC-006.2, keep the complete coverage inventory and real API
smoke tests. HappyDOM's no-argument requestSubmit reports the form itself as the
submitter, which React 19 correctly rejects when building FormData for a server
action. The test harness will select an actual enabled owned submit control or,
for implicit submission, validate and dispatch a submit event with a null
submitter. The JavaScript-enabled harness will leave noscript controls inactive
and will not invent a submit action for a form whose only submitters are there.
Unit regressions verify the event, submitted fields and inactive controls; the
unchanged real no-JavaScript Playwright/API/PostgreSQL cases prove native forms.
No acceptance assertion is removed or weakened. No runtime action, test title,
coverage threshold or scope changes.

The first repair also exposed Next request-scope errors from automatically
submitting a form with no active submit button or text input. Such a form has no
implicit JavaScript user submission; retain implicit submission only when an
enabled owned text-like input can trigger it. Test both real noscript descendants
and React's opaque noscript contents. Keep explicit submit and validation checks.

### PR 351 catalog refusal selector follow-up (XNU-522)

For FR-001 and AC-006.2, retain the real 003/FR-006 shelf-life publication
refusal. A clean PostgreSQL run with the preceding concurrent browser cases
reproduced the CI failure: the global refusal and its inline field error are
both accessible alerts, so an unscoped single-alert locator is ambiguous.
Select the refusal by its actual message, verify the field's invalid state and
inline alert, and read PostgreSQL to confirm the product remains an unpublished
draft. Apply the same message scoping to the overlong-summary refusal in that
file. Preserve every existing case title, runtime alert, timeout and gate.

### Sanitized Bun failure identities (XNU-522, T-012)

Preserve 024/FR-013 and the original suite exit status. On a failed Bun coverage
suite, read only the already-generated JUnit and emit its failing testcase
identities through the common wrapper. Use the existing test inventory and exact
real paths to allow repository files, a SHA-256 case identity, a fixed failure
status and positive numeric testcase locations. Never output testcase names,
messages, stacks, stdout, stderr, DOM or arbitrary XML content. Parse XML with
explicitly pinned saxes 6.0.0, already present transitively in the lockfile.
Malformed, missing or unsafe reports produce no arbitrary diagnostic output and
cannot change the original failure into success. Keep the CircleCI runner as the
only CircleCI runner. Permit only the exact sanitized receipt format through the
existing coverage log filter. Test malicious XML, paths, locations, real Bun
JUnit, both wrapper providers and a diagnostic-helper failure before rollout.

Reviewed receipt regressions (XNU-522, 024/FR-013): clear the fixed Bun report before discovery and either provider runner; accept testcase XML only through the suite hierarchy, never system-out/error payloads; include the Bun classname in the private identity hash to distinguish equal leaf names. Three regressions failed before these corrections. The corrected receipt suite passes 7 tests and 52 assertions, including real Bun output, both provider paths, stale reports, helper failure and unchanged exit statuses. Install the Actions EXIT trap after required partition validation to preserve Bash parameter-error failures; verify the existing partition tests.

T-055 — bounded browser failure location (FR-013): when a browser failure cannot be reproduced from its retained testcase identity/order, emit only its structured error location if the repository file is the same already validated testcase file and the line/column are valid bounded integers. Never emit an error message, title, stack, response, DOM or arbitrary path. Keep all current receipt schemas, statuses, gates, retries, timeouts and runners unchanged. Test the location allowlist and rejection cases before the reporter change and verify a real Playwright failure emits only the approved receipt. This improves diagnosis; it does not establish the root cause or resolve the observed catalog-provenance failure.

### T-056 — bounded browser failure kinds (XNU-522, FR-013)

The post-merge dev run 52437587335 identifies a failed click at
`e2e/catalog-provenance.spec.ts:44`, but does not distinguish selector cardinality,
timeout or a closed target. The unchanged case and a concurrent 17-case prefix
pass locally, so neither root cause nor a product correction is established.

Add one stdout diagnostic per failed/timed-out attempt, after the existing file/id
validation: `Browser failure kind: <file> <id> <kind>`. The only kinds are
`selector-ambiguity`, `timeout`, `target-closed` and `other`. Classify only an
anchored, bounded structural Playwright prefix from the primary error's own
primitive message data property. Do not search arbitrary message contents or
coerce values. Missing, inherited, accessor, proxy, oversized and unknown inputs
default to `other`; no message, stack, locator, DOM, title or payload is emitted
or added to JSON/JUnit/receipt schemas.

Snapshot at most 64 own array entries without invoking their accessors
or proxy traps before either diagnostic consumes them. Read the primary message
once, reject messages longer than 16384 code units and inspect at most its first
256 code units. Preserve the existing location allowlist and every status,
attempt, gate, timeout, runner, inventory and private-data boundary. First prove
adversarial rejection and actual Playwright ambiguity/timeout/closed-target
emission, then apply the reporter change. This is diagnostic maintenance, not an
RCA or acceptance waiver. A new PR to dev and independent exact-head review are
required; the verified historical PR350 receipt remains unchanged.

### T-057 — bind the provenance lookup to stored identity (XNU-522)

Preserve FR-001 and FR-013 plus 003/FR-031, 003/AC-031.2 and 009/FR-019.
CI 52442742579 records two `selector-ambiguity` failures at the shared catalog
link click. This confirms insufficient selector cardinality; it does not prove
which rendering transition exposed the duplicate candidates.

The browser fixture resolves the intended product id from its unique slug in
the owned Postgres database. Within the real catalog table, bind the row to that
id's existing `/catalogo/<id>` link and then require the expected exact name on
the same target. Keep the original search interaction and strict UI click. Do
not add attributes or runtime behavior, select the first match, expand a timeout
or change provenance assertions. A missing/non-unique stored slug is a fixture
failure, not a fallback to another matching name.

Before changing the global name lookup, create two owned real products sharing
one name, display both under a broad search, and exercise the same lookup the
original helper uses. The old lookup must return multiple links while the
corrected lookup returns only the intended stored identity before search
narrowing. Follow its actual UI click and materialize the typed product GET
before any later navigation; require the intended id/slug in URL, API and SQL.
Then run the complete later-import/confirmed-choice case and the actual bounded
concurrent prefix without removing any original assertion or title. Independent
latest-head review and a new complete provider gate remain mandatory.

T-057 integration with dev PR367: retain the explicit cardinality-one wait
before the shared helper clicks, together with the real slug-to-id lookup and
id-bound row/exact-name target. Resolve the overlapping helper change by keeping
both invariants, without restoring a global name-only target, adding first(),
altering the homonym regression or changing budgets. Run the two affected real
browser cases, preserve both published histories through the merge-preserving
rebase, and require exact-head review and new provider verification.

### T-058: bounded operator-area failure context

The c479 provider run failed the catalog-editor matrix at its shared heading
assertion, without identifying the current area. The isolated local case and
the complete four-role file pass against real API/Postgres; neither establishes
the provider failure cause. Preserve the independent role matrix, every API and
UI assertion, original exceptions and timeouts.

On that heading assertion failing, collect one bounded browser snapshot and
emit only source-controlled role/area indexes plus validated small integers:
known heading/address indexes, visible heading count, locale and existing
denied/error/operator-marker flags. Unknown text and addresses become -1; no
heading text, account data, URL, error message or DOM is forwarded. Copy only
validated primitives, and keep the snapshot inside a 500 ms diagnostic budget.
Prove the absent diagnostic RED with a controlled unknown heading, then verify
the added context suppresses that heading while preserving the failed case.
Run the unchanged four-role file again. This adds evidence, not a claimed RBAC
fix; current provider verification and independent review remain required.

The real CI reporter suppresses worker stdout, confirmed by the controlled
probe. Persist this closed snapshot as a mode-0600 debug artifact instead, under
the existing sanitized diagnostics upload. Validate the actual file/case id
with BrowserGate and bound the retry index; one file per attempt preserves
retries. This folder is separate from the receipts consumed by fan-in.

A later real local run also reproduced a distinct matrix expectation error:
Receitas legitimately adds `estado` to its address (037/FR-003), while the test
required an empty query. Match the exact origin and pathname while retaining
the owned filter query, then keep the original heading, translation and API
checks. This does not establish the cause of the provider heading failure.

### T-059 — canonical bare counterparts of allowed calls (XNU-522, FR-013)

Review of T-056 asks whether the pinned Bun runtime also drops the namespace
from the already allowed fill, goto and newPage calls. Prove each actual shape
with a bounded external Chromium fixture before changing the parser. Inspect
only fixed prefix booleans and the sanitized enum; never publish the message,
locator or DOM. An unproved form remains `other`.

For each confirmed bare counterpart that is currently misclassified, first add
a failing prefix regression and then admit only that specific known API name.
Retain the anchored structural error prefix, closed enum, own-property/proxy
guards, size/work bounds, private sentinel rejection and unchanged receipts,
attempts, gates and timeouts. Unknown API names must still be rejected. This
maintains the parser's declared allowed calls; it does not infer another cause
of the product or browser acceptance failures.

T-058 integration with dev PR368 (003/FR-003, FR-023; 037/FR-003): consolidate
the exact origin/pathname assertion in Claude's expectArea helper and use it in
both allowed and denied navigation paths. Preserve the original role matrix,
denied marker, API status assertions and bilingual H1 checks. Keep the closed
heading diagnostic, identity validation, bounded state, permissions and original
exception propagation byte-identical. This external reconciliation is delivered
for the consolidated PR351 only; it neither publishes nor reopens PR363. Verify
the small diff and browser types/lint, with no new full CI or budget change.


### T-060 — reconcile native infrastructure test discovery (XNU-539)

Preserve FR-001 and AC-011.1–2. Provider run 52467076749 executed 671 distinct
native Bun test files, but Selection inventoried only 670. The sole unexpected
file is the real infrastructure SourceState SSR regression; no duplicate or
missing execution exists. Include native `.test.ts` and `.test.tsx` under `infra`
in both current and historical inventories, retaining generated-directory
exclusions at every depth. Infrastructure runtime edits remain unknown changes
and therefore request full verification. Leave CoverageParts, receipt identity,
source coverage scope and the global 99% threshold unchanged.

Prove the old inventory mismatch with a real two-shard Bun fixture before the
correction. Verify current/historical TS/TSX, immediate/nested dist and
node_modules exclusions, unknown-runtime fallback and all existing hostile
receipt/sub-99% regressions. Reconcile the original provider artifacts without
editing their receipts, then require a fresh same-head provider run. Retain the
explicit SSR stage in the real panel runner.


### T-061 — native timing-priority fixture precondition (XNU-522)

Preserve 024/AC-011.2 and every strict start/failure/coverage assertion. The
current benchmark assumes its fixed short-sleep target is learned outside the
first worker group. Real recorded cost may differ under load, so a target already
first cannot be strictly earlier. First reproduce that boundary with an actual
training-only delay in the real Bun child; never fabricate timing JSON. Then
select the target using actual learned order/cost observations and explicitly
prove the control target is outside the first worker group before comparing
priority.start < control.start. Keep native parallel TSX execution, measured
files, complete inventory, failure visibility and equal nonempty LCOV coverage.
Do not change runtime Timings, CI gates or timeouts to satisfy the benchmark.

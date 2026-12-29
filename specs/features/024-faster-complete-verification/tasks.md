# Tasks 024: Faster complete verification

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-24

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Record owner wizard answers and approve spec 024 | FR-010 | Owner wizard | Spec status Approved |
| T-002 | Write failing inventory, stamp, hook, and CircleCI parity tests | FR-002–008; AC-004.2, AC-005.1, AC-006.1, AC-007.1, AC-008.1 | T-001 | New tests fail on the previous tree |
| T-003 | Widen coverage inventory to product front ends, keep prototypes, keep 99% | FR-006, FR-007; AC-006.1, AC-006.2, AC-007.1 | T-002 | Inventory tests pass; coverage gate |
| T-004 | Stamp production site builds and refuse origin mismatch | FR-005; AC-005.1 | T-002 | Stamp unit tests pass |
| T-005 | Split CircleCI into four main slices, one isolated job, fan-in `e2e` | FR-002–004; AC-002.1, AC-003.1, AC-004.1, AC-004.2 | T-002, T-004 | CircleCI parity tests pass |
| T-006 | Drop coverage from pre-push; keep CI coverage | FR-008; AC-008.1 | T-002 | Hook and parity tests pass |
| T-007 | Add unit tests until widened coverage is at least 99% | FR-006; AC-006.2 | T-003 | `bun run test:coverage` |
| T-008 | Keep every previous browser and visual case | FR-001, FR-009; AC-001.1, AC-009.1 | T-005 | Spec files unchanged except harness |
| T-009 | Open one pull request to `dev` and record wall clocks | FR-010; AC-010.1; NFR-003 | T-007, T-008 | PR body names baseline and new wall clock |
| T-010 | Validate and schedule affected tests | FR-011, AC-011.1, AC-011.2 | T-001 | Focused and full parity, cold/error fallback |
| T-011 | Reconcile browser receipts and isolate legal | FR-012, AC-012.1 | T-005 | Exact inventory and fail-closed aggregation |
| T-012 | Parallel checks, overlap the ZAP image pull with build and verify every report | FR-013, AC-013.1 | T-002 | Failure and report tests |
| T-013 | Measure 900-second target | FR-010, NFR-003 | T-009–012 | Exact SHA workflow and resource evidence |
| T-014 | Freeze one order per workflow, distribute one complete coverage run across two workers, verify evidence and gate the union | FR-001, FR-006, FR-010, FR-011, FR-013 | T-012 | Disjointness, identity, full inventory, LCOV and workflow tests |
| T-015 | Keep #294 reproducible across shards (XNU-302). Isolate CLI writes, preserve all eight published entries, reject tracked input changes and wait for refreshed backoffice actions | FR-001, FR-006, FR-013, 023/FR-008, AC-008.1 | T-014 | Full catalog comparison, real guide-seed browser proof, both worker receipts and delayed backoffice refresh |
| T-016 | Cover the model's test-file scan and both Vite entry points, retain original Bun titles and verify the guide database refusal | FR-001, FR-003, FR-011, AC-001.1, AC-003.1, AC-011.1 | T-010, T-015 | Pinned selector fixture, database rejection probe, title comparison |
| T-017 | Validate Playwright serial replays while preserving every final result, retry and local-only skip | FR-001, FR-012, FR-013, AC-012.1 | T-011 | Real Playwright replay, malformed groups, parallel food imports, final inventory and full CI |
| T-019 | Isolate the full seed and identify a failed meal-day stage | FR-003, FR-012, FR-013, AC-003.1, AC-012.1 | T-018 | Discovery and reporter tests, actual catalog-ac and midnight browser cases on Postgres (XNU-357) |
| T-018 | Serialize shared Playwright attempt resets with rate-limit assertions | FR-001, FR-002, FR-012, 002/FR-021, 007/FR-008 | T-017 | Real sign-in and social limits under parallel resets, unchanged budgets |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015
- [x] T-016
- [x] T-017
- [x] T-018

### First complete green measurement (024/AC-010.1)

[CircleCI 607](https://app.circleci.com/pipelines/github/web2solutions/x-nurse/607/workflows/151b4eb7-0d05-4375-ad58-03be49c1db50) on
`563f86549f05fa6ccdbcbaabd5e3275d77531a19` took **855.828 seconds** from workflow
creation through the final required status, including queues, on the same large
resource class. One successful sample. Compare pipeline 500 at 33m54s and pipeline 595
at 40m23s. The latter predates the additional cases. The sum of measured executor step
spans rose from approximately 72.7 to 80.142 minutes. These spans estimate total machine
time. Preparation took 13.059 s. Verification started at +44.417 s
and ran for 518.146 s. The final checks job finished at +620.825 s. The main browser
job took 637.569 s, the isolated suites 333.568 s and the final browser job 82.450 s.
ZAP took 847.269 s and finished last.

Both Bun shards together passed 2,424 tests in 500 files. The global gate covered
89,397 of 90,219 executable lines (99.09%). The final browser receipt accounted for
539 unique cases with zero retries. The one local-only shared-database isolation
check also passed outside CI against Postgres (8.9 s). CI uses dedicated databases.
The PR records the verification of the final revision separately.

### Serial retry regression (024/AC-012.1)

Pipeline 609 exposed a valid serial replay rejected by the initial verifier. A local
Playwright group reproduced it. All 34 reporter, browser, stamp and CircleCI parity
tests passed after the fix. A two-worker Postgres run also reproduced concurrent
restoration of a deliberately missing recipe nutrient. After protecting temporary
writes and restoring the original values in `finally`, all 23 cases across six
affected files passed on a fresh database with retries disabled (3.7 minutes).
XNU-304 tracks a separate check of concurrent first imports in production code.

### Concurrent reset regression (024/T-018, 002/FR-021)

Pipeline 611 failed the sign-in limit case on both attempts. On fresh Postgres,
a concurrent fixture reset after the fifth response reproduced HTTP 401 instead of
429 on the eleventh attempt. After serializing only E2E cleanup and limit checks,
the real screen verified ten 401s and one 429. The competing cleanup also completed.
All 14 sign-in and social cases passed with two workers and zero retries in 40.4 s.

### XNU-309 integration (024/T-008, AC-012.1)

The following regressions exercise the existing screens with Chromium and
PostgreSQL. Keep the full suite, coverage threshold and production runtime.

- XNU-305 and XNU-306 (001/FR-004, AC-004.1, T-134 and 003 §6.1):
  observe the latest audit response and keep invitation setup isolated from
  concurrent cleanup. Test real lock contention. The two specs passed 15 cases
  with four workers, five repeats and retries disabled.
- XNU-307 and XNU-308 (023/FR-014, AC-014.3, AC-015.1 and 005/FR-002,
  AC-002.4): wait for attendance consent to settle and own the published
  destinations throughout navigation. Four cases passed with three workers and
  retries disabled.
- XNU-310 (005/FR-027, AC-027.3, T-039): explicitly publish the supply catalog
  to exercise its mandatory name. Check the remaining copy on every run.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

XNU-363 maintains T-011 (024/FR-012, AC-012.1). Test the catalog timing
allowlist against untrusted titles and malformed durations in
`browser-reporter.test.ts`. Preserve each case, attempt and final result.

### XNU-522 / PR 351: browser-consistent coverage submissions

- [x] Maintain T-007 (FR-001, FR-006, AC-006.2): first reproduce HappyDOM/React
  submitter mismatch, then test explicit and implicit submitted fields and inactive
  noscript controls, repair the harness, and rerun the complete site-page smoke
  tests. Preserve native browser acceptance and the complete CI coverage gate.

The repair passed the 12 harness regressions and all six site-page tests. Both
complete native Bun coverage shards passed: 1665 tests across 313 files and 1841
tests across 312 files. Local reconciliation found exactly 625/625 discovered
files, without omissions or duplicates; the unchanged CoveragePolicy accepted
132174/133362 covered lines (99.11%). Production Playwright passed all six cases
in editorial-site and public-layout-v3-w7 against the real API and PostgreSQL.
These are local proofs; same-SHA provider checks remain the merge gate.

- [x] Maintain T-008 (FR-001, AC-006.2; 003/FR-006, AC-006.2): reproduce the
  shelf-life refusal's ambiguous alerts with a clean PostgreSQL browser run,
  scope both refusal assertions in `catalog-provenance.spec.ts` by their
  messages, and retain the inline invalid-field and unpublished SQL checks.
  Rerun the actual refusal cases and the preceding concurrent browser sequence;
  preserve titles, runtime validation, timeouts and provider gates.

The clean-database concurrent run reproduced two correct accessible alerts at
the old unscoped locator. With message scoping, all ten preceding/concurrent
browser cases passed (40.9 seconds), including the invalid field, inline alert
and PostgreSQL unpublished-draft assertions. The separate overlong-summary
refusal also passed (one case, 4.2 seconds). Both runs use the real UI, API and
PostgreSQL. Provider CI on the next combined head remains required.

### Sanitized Bun failure identities (XNU-522)

- [x] Maintain T-012 (FR-013, AC-013.1): first reproduce loss of testcase
  identity after a failed suite, then test a strictly sanitized JUnit receipt,
  malicious payloads and paths, real Bun failure output, both common-wrapper
  provider paths and preservation of the original exit status. Add only the
  allowlisted receipt to the existing coverage log. Keep every gate, timeout,
  runner and private-data boundary.

Reviewed receipt regressions (XNU-522, 024/FR-013): clear the fixed Bun report before discovery and either provider runner; accept testcase XML only through the suite hierarchy, never system-out/error payloads; include the Bun classname in the private identity hash to distinguish equal leaf names. Three regressions failed before these corrections. The corrected receipt suite passes 7 tests and 52 assertions, including real Bun output, both provider paths, stale reports, helper failure and unchanged exit statuses. Install the Actions EXIT trap after required partition validation to preserve Bash parameter-error failures; verify the existing partition tests.

XNU-522 final verification: the local helper/wrapper suite passes all 7 new cases, including stale report exclusion, XML ancestry, classname identities and status preservation. Existing coverage/provider parity suites pass with the new browser file registered in the git inventory. The 56-file frontend comparison also passes in the CI JUnit reporter mode (523 cases, 3275 assertions, 215.97s). This does not turn the superseded failed CI run green: the next exact-head provider run remains the complete gate.

- [x] T-055 (FR-013): preserve a bounded structured browser failure location for the already validated testcase file/id, with safe line/column values only. Reject mismatched/arbitrary paths and all message/stack/title/payload fields; retain every gate, receipt schema, exit status, retry and timeout. Prove sanitizer RED/GREEN and actual Playwright emission without declaring the unreproduced catalog-provenance CI failure fixed.

T-055 proof: the real Playwright reporter fixture initially fails the required bounded-location expectation. The corrected reporter validates file/id first, only emits locations belonging to that same testcase file, limits coordinates to positive safe integers at most 999999999, de-duplicates and caps output at three positions. File/line/column are captured once inside the guarded block, closing a reproduced mutable-getter bypass. Messages, stacks, snippets, titles and payloads never enter the output or receipt schema; statuses/attempts/gates remain unchanged. The final Reporter/Gate/provider regression group passes 36 tests across three files with 579 assertions, including real Playwright emission; coverage-harness types, focal lint and diff checks pass in the author's proof, with local verification repeated on the integrated patch. The unexplained catalog-provenance CI failure is not declared fixed by this diagnostic improvement; a complete new same-provider gate is required.

- [ ] T-056 (FR-013, XNU-522): reproduce the missing browser failure-kind
  diagnostic with tests before code. Allow only anchored structural Playwright
  prefixes and the closed enum selector-ambiguity/timeout/target-closed/other;
  reject inherited/accessor/proxy/non-string/oversized inputs without coercion
  or invoking their getters. Bound array and string work, snapshot fields once,
  and prove actual Playwright output plus private sentinel suppression. Keep
  validated file/id, statuses, retries, gates, timeouts, inventory and all
  receipt/JSON/JUnit schemas unchanged. Open a separate PR to dev for independent
  review and complete CI; do not label this an RCA or product correction.

T-056 local proof: four new adversarial tests fail before implementation. Real
Chromium failures also expose a pinned-Bun prefix difference (`click`, rather
than `locator.click`); three prefix regressions fail before accepting that single
confirmed bare API name. Unknown methods remain `other`, including a reproduced
structural-prefix spoof. The final Reporter/Gate/provider group passes 40 tests
across three files, 634 assertions, in 763ms. Focal lint, coverage-harness strict
types and diff checks pass.

An external real Chromium comparison runs ambiguity, timeout, closed-target and
unknown failures through Playwright and the reporter. The original reporter emits
none of the four required kind records; the final reporter emits exactly the
four fixed enums. The private sentinel is absent from stdout/stderr, and case
identities, attempts and JSON schema remain unchanged. The tracked child-process
test also verifies actual Playwright serialization and private-payload rejection
without requiring a Chromium installation in coverage jobs. These are diagnostic
proofs, not a root-cause claim about case 299. Independent exact-head review,
publication and the complete new provider gate remain required.

- [ ] T-057 (FR-001, FR-013; 003/FR-031, 003/AC-031.2, 009/FR-019;
  XNU-522): first prove the shared global-name browser lookup is ambiguous with
  two real visible homonyms. Bind that same lookup to the stored id resolved by
  unique slug and its real row link, then require the expected exact name.
  Prove the selected URL and materialized typed GET agree with the intended
  Postgres record. Retain the search, strict click, every original provenance
  assertion/title and existing timeouts. Run the complete reimport case and
  bounded concurrent prefix; obtain new exact-head review and provider CI.
  Do not claim which transition exposed the observed ambiguity.

T-057 local proof: the unchanged shared global-name lookup fails deterministically
with expected cardinality 1 and actual cardinality 2 while both owned products
are visibly listed under the broad name search. The corrected shared lookup
passes that real-screen/API/Postgres case plus the complete original reimport
case (2/2, 5.3s). The selected id/slug agrees across the actual clicked link,
destination URL, materialized HTTP 200 product contract and SQL; the sibling row
is unchanged. The fresh-database concurrent prefix then passes all 17 original
cases with three workers (22.8s), retaining every previous assertion and title.
Focal lint and browser-test strict types pass. These overlapping runs are not
summed as distinct cases. The historical reimport identity remains
`c668ddc1cb173731b318-5e89be34b8bea3758a5c` despite shifted source lines.
Publication, latest-head independent review and the complete new provider gate
remain required; the precise rendering interleaving is not asserted.

T-057 dev PR367 integration: preserve its explicit cardinality-one wait before
click while retaining the real slug/id lookup and row/exact-name target. Keep
the complete original reimport and duplicate-name cases, strictness, titles and
budgets; run that real pair after resolving the overlapping helper. Preserve
both published histories and require a fresh exact-head review/provider gate.

The combined helper retains the slug/id-bound row and exact-name lookup and
awaits cardinality one immediately before its strict click. The real original
reimport case and the unchanged homonym regression pass together, 2/2 in 5.2s.
The one overlapping conflict is resolved with both intents preserved; no other
canonical runtime/fixture source, title, budget or stored-fact assertion changes.
The new integration commit still requires its exact-head review and provider
gates; previous-head results do not verify the advanced dev base.

- [x] T-058 (FR-013; 003/FR-003, 003/FR-023; 037/FR-003): add bounded, closed operator-area
  heading-failure context without logging private text or changing the role
  matrix, API/UI assertions, timeouts or exception propagation. Verify a
  controlled unknown-heading diagnostic RED/GREEN and all four real roles.

Initial T-058 evidence: the unchanged catalog-editor case passes alone (1/1,
9.4s), and all four roles pass in the unchanged real API/Postgres file (4/4,
16.6s). These local runs use the canonical isolated development-site harness;
they do not reproduce or explain the c479 production-provider failure.

T-058 final local proof: an unknown-heading probe first fails the unchanged
heading assertion with no context. The real BrowserReporter confirms worker
stdout is suppressed, so the final channel is a separate sanitized debug JSON
artifact, not stdout forwarding or a gate receipt. A real Chromium/API/Postgres
probe with that reporter preserves the failed attempt and original assertion;
the private sentinel is absent from its entire output and both JSON artifacts.
The context is the validated historical case id, retry 0, role 1, area 0 and
`[-1, 0, 1, 0, 0, 0, 1]`. Previously permissive directory/file modes are tightened
to 0700/0600. The seven state fields are heading/address indexes, visible
heading count, document locale (0 pt-BR, 1 en, -1 unknown), and denied/error/
operator marker flags. Unknown private headings become -1 inside the browser;
The test runner copies only validated integers.

A separate real full-file RED exposed an exact-URL expectation rejecting the
legitimate Receitas `estado` query of 037/FR-003. Requiring the same exact origin
and pathname, while keeping that owned query and every original H1, language,
role and API check, passes all four roles (17.5s). The CI provider's original
heading mismatch remains unassigned; these receipts do not claim its cause or
complete provider verification. One stale external-copy launch was cancelled
and excluded; setup failures and overlapping role runs are not summed.

- [ ] T-059 (FR-013, XNU-522): verify the actual pinned-Bun bare counterparts
  of the already allowed fill/goto/newPage calls using Chromium. For each
  observed misclassification, prove the prefix regression RED before admitting
  that specific bare method. Preserve all hostile-input/privacy tests, bounded
  work, enum/receipt/status contracts and unknown-method fallback. Confirm
  actual output without emitting private messages and obtain independent
  latest-head review before resolving the review thread.

T-059 local proof: actual Chromium/Bun failures confirm bare fill, page/frame
goto and newPage prefixes. The previous classifier reports all four as `other`;
the observed-prefix unit test fails before the correction. The final eight-case
Chromium probe emits exactly the expected closed kinds, suppresses its private
sentinel and preserves all testcase identities, attempts and JSON schema.
Unknown methods and structural-prefix spoof cases remain `other`. The final
Reporter/Gate/provider group passes 41 tests across three files with 645
assertions in 746ms; focal lint and strict coverage-harness types pass. The
independent reviewer checked the actual summaries and byte-identical probe
source. Remote exact-head confirmation and provider gates remain pending.

T-058 dev PR368 reconciliation: retain expectArea's exact origin/pathname check
for both allowed and denied routes, including legitimate query filters. Preserve
the full role/API/H1/denied assertions and the closed diagnostic byte for byte.
Prepare only an external patch for the consolidated PR351; no PR363 commit,
push, merge or CI is authorized. Review the diff and run focused lint/types;
the receiving author owns combined verification and the final exact-head gate.


- [ ] T-060 (FR-001, AC-011.1–2, XNU-539): reconcile native infrastructure
  test discovery in current and historical inventories without suppressing any
  executed test or weakening receipt completeness, exclusions or the 99% gate.
  Prove native two-shard RED/GREEN, TS/TSX and generated-path boundaries, runtime
  full fallback, original-artifact reconciliation and fresh provider verification.

T-060 local proof: the exact provider artifacts contain 336 and 335 files, zero
duplicates and zero missing cases; the sole off-inventory file is
`infra/server/panel/client/components/UI/source-state.test.tsx`. The native
two-shard regression fails the unchanged combine guard before correction. A
new generated-directory negative also exposes the former lookahead missing an
immediate dist directory; segment-aware exclusion fixes that boundary for all
four roots. After correction, 24 focused tests pass with 368 assertions,
including existing duplicate/unexpected/missing/under-99% rejection. Replaying
the original unchanged artifacts reconciles all 671 cases and passes the
unchanged global line check at 134733/135980 (99.08%), with 1165 executable
and 15 type-only files. This is a replay of e210a2fb provider evidence, not
verification of the new commit; exact-head review and provider gates remain open.


- [x] T-061 (024/AC-011.2; XNU-522): reproduce the timing benchmark's
  unverified learned-order precondition with real delayed training, then choose
  an affected target from actual observations outside the first control group.
  Prove that precondition explicitly before retaining strict earlier-start,
  earlier-failure and equal complete real coverage assertions. No fabricated
  timings, weakened assertion, production timing change or timeout increase.


T-061 technical proof: a real 350ms training-only delay of `case-03.test.tsx` makes the
old strict comparison fail with control.start=0 and priority.start=0, without
fabricating any timing report. The revised fixture adds a successful timed
control observation, freezes a late observed target before either failing
comparison and requires the actual failing control to start outside the first
four entries. It never retries or reselects after failure. All original strict
start/failure/exit/inventory/nonempty-equal-LCOV assertions remain. The focal
passes 2/2 with 36 assertions in 2.15s. A diagnostic-only external copy records
real `case-07.test.tsx` cost 92ms, control start 19/failure 16 versus priority start 2/failure 0,
with identical SF:value.ts coverage. The affected group passes 29/29 with
393 assertions in 4.95s under native `--parallel=4 --isolate`; focused lint and strict
coverage-harness types pass. Production Timings, gates and budgets are unchanged.
These are local fixture proofs; the previous provider's verification0 failure
stays historical and a later exact-head full provider run remains mandatory.

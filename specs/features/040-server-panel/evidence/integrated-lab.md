# Integrated panel laboratory evidence

**Scope:** 040/FR-001–022, NFR-001–004, T-010–028; XNU-532–539.

**State:** The complete fresh local five-stage runner passed at
`14ebb22b85bbdf5aa2e1a4a25dc21c762597422f` on 2026-12-29. Its
[SHA-bound receipt and numeric measurements](local-panel-14ebb22b.json) retain hashes
of the redacted logs. Three complementary independent reviews cover that commit.
Actions run `52461601646` failed the source-address guard, which mistook reserved
fixture addresses and numeric SVG geometry for real addresses; its other gates
were cancelled. A narrow context-aware correction and a fresh verified provider
run remain required before integration into `dev`. No pending gate is treated as
passed, and no production deployment is represented here.

## Environment and boundaries

The owned disposable Ubuntu laboratory `xnurse-drill-57207-server` ran Bun `1.4.5`,
real nginx, nftables, fail2ban, systemd, Redis, PostgreSQL, pg-view and the panel's
own API/agent/SQLite. The browser used the laboratory certificate's public-key pin.
Product HTTP endpoints and mutating external-provider responses were labelled
fixtures. They do not prove the production product runtime or an actual external
Linear mutation. Separate read-only GitHub provider evidence is in
[github-read.md](github-read.md).

No production service, firewall, release, Vercel deployment, Supabase database or
catalog data lake was changed. Temporary service outages occurred only in the
explicitly named disposable laboratory. Supplementary runs recovered the lab owner
through the real password/TOTP screen; no runtime authentication bypass, persisted
test cookie or disclosed credential was used.

## Observed results

| Requirement or journey | Actual result |
| --- | --- |
| FR-004–008; service actions, process detail, PostgreSQL and Data | Fresh drill passed restart and stop/start, protected/redacted process details, real statement/plan and backup, and PostgreSQL refusal of private tables/writes/file reads through pg-view. |
| FR-007; nginx settings | Profiles show before/after, confirmation precedes writes, real invalid `nginx -t` restores active configuration and `nginx.json`, then the site returns. CAS and invalid-template regressions cover refused preconditions separately. |
| FR-009–011, FR-019; origin actions | Real attacker traffic was blocked, reopening while fail2ban was down was refused and recorded, the prior rules remained visible, and a later deliberate reopening succeeded only after a fresh enforcement reading. The separate privileged proof passed ten real kernel/fail2ban scenarios. |
| AC-010.3, AC-015.1; original path | Real nginx served internally resolved JS/CSS while retaining the original redacted public path; neither the internal filesystem path nor query secret appeared. |
| AC-022.1–3; investigations | All ten screens loaded. A request survived summary/full, back/forward, direct refresh, close/focus and phone layout. Two real problem links concerning different services opened distinct service evidence. Expired query/load evidence remained explicit. |
| FR-015; export | Displayed and complete log downloads completed; the complete authenticated response contained its completion marker. A request without cookies was refused. Batch messages retained their content and redaction independently of array position. |
| AC-017.1; failed source | A real SQLite write trigger interrupted tail persistence; the origin source became stale while the retained request table and connection remained usable. Removing the failure resumed ingestion without restart. |
| AC-017.2; hidden logs | Only the temporary browser page's Page Visibility getters were emulated. Real `follow[]` and `tail:null` stopped its dedicated journal process. Two actually persisted hidden messages resumed by journal cursor exactly once; the follower was cleaned up. This is not claimed as physical desktop tab-hiding evidence. |
| FR-018, AC-003.3 | Both actual logical CPUs had separate current values and histories, with a separate average. The accessible table exposed more than 300 historical points including unequal timestamps and gaps; restart preserved epoch identity and history. |
| AC-009.2 | All 250 equal-time matching requests appeared exactly once across fixed-snapshot pages. A late arrival appeared only in a new snapshot; the end timestamp remained excluded. |
| AC-009.3 | 1,000,001 retained requests dated 100 days earlier remained searchable. Actual UI first page: **396.0 ms**. Separate direct Linux query evidence is [request-volume-read.md](request-volume-read.md). |
| NFR-001; first screens | Five simultaneous first-screen measurements: **102.8, 98.0, 106.4, 99.8 and 102.9 ms**. |
| NFR-001; complete agent CPU | Original measured cost **4.1607417646471045%** failed the unchanged 3% limit. Profiling found recurring full-index scans over 1,000,528 requests. The existing partial temporal error index reduced each query from 24–35 ms to 0.018–0.396 ms. A clean actual 60-second cgroup measurement with at least five live pages, including child collectors, then passed at **2.093% of one CPU**. The complete fresh `14ebb22b` run, including the merged memory/cache collectors, passed at **1.929%** over 60 seconds. |
| NFR-002; panel viewports | All ten panel viewports passed automated WCAG 2.1 AA checks at 1440 px and 390 px without page-level horizontal overflow. A complete scan inside the opaque Data iframe also passed at both widths after narrowly scoped label/keyboard adaptations. Real forward/back pagination read PostgreSQL successfully. The final mandatory scan includes the iframe; temporary DOM edge-case fixtures are removed before the audit. |
| NFR-003 | The panel continued answering while the actual lab API was stopped. |
| Load and release | 883,594 load requests completed without refusal; independent load start/stop and laboratory release rollback passed. |

## Findings corrected during verification

- The first required Actions laboratory run exposed two anonymous checks using
  Playwright's APIRequestContext, which does not use Chromium's host-resolver
  mapping. Those checks could reach public DNS instead of the disposable panel.
  Both now navigate an anonymous Chromium page, preserve the exact Data 404 and
  flag 403 refusals, name each assertion and close their context in a finally block.
  A policy regression failed before the correction and passes afterward. A bounded
  real Chromium rerun against `xnurse-drill-57207-server` received both exact
  statuses, with uniquely marked requests confirmed in that laboratory's real
  nginx request log. This targeted proof does not replace the fresh complete CI run.
- Journal batch mapping passed array indexes as the optional truncation limit.
  Explicit entry callbacks now preserve every message; the 201-message regression
  failed before correction and passes afterward.
- Data's accepted nginx burst consumed the bucket used by HTML and the live
  connection. Data and allowlisted local assets now have separate bounded quotas;
  document/live limits agree, and login protection remains unchanged. The actual
  production-template gateway regression fails before correction and passes
  afterward, including excess refusals that do not contaminate other traffic.
- Healthy transient observations appeared as current problems. Confirmed absent
  unissued conditions now remain in retained history; unresolved issued tickets
  explicitly say when the condition is absent. A real transient Redis outage and
  recovery proves that distinction without closing an external ticket.
- Unnamed filter/pagination controls and an unfocusable grid were found inside the original Data tool. A self-contained DOM adapter adds only missing semantics; its vendor package, read-only role, CSP, sandbox and session checks are unchanged. Real-frame mutation, resize, existing-name preservation and parent isolation tests pass.
- Empty/loading service tables could not receive keyboard scroll focus. Named
  focusable regions now preserve keyboard access in those states. Service details
  also retain their requested identity while their first measurement is loading.

## Reproducible mandatory gate

Both providers call `infra/server/test/ci-panel.sh`. It runs the real request-path,
Data-delegation privacy, quota-isolation and complete panel laboratories with `pipefail`. Output is redacted
without truncating the final result. A SHA-bound `panel-reports/result.json` is
written only after every laboratory succeeds. The final `e2e` gate depends on this
job; a missing, skipped, failed or pending job does not count as green.

The redactor intentionally buffers a complete stage before publishing sanitized
output. The panel stage includes the mandatory ten-minute quiet-page observation,
so CircleCI's default ten-minute silence limit is insufficient. Its actual run
step now explicitly allows 35 minutes without output. Both providers run the
laboratories under the same 35-minute command timeout, sending TERM and then KILL
after ten additional seconds; `set -euo pipefail` preserves timeout/failure status
before receipt verification. Actions also retains its 35-minute total job budget.
No raw-output heartbeat or shorter quiet-page proof substitutes for this limit.
A regression parses both actual workflows and checks the run-step limits and
command parity; it failed on the missing CircleCI limit before correction.

The original ten-minute quiet-page/no-extra-HTTP proof remains mandatory in the
fresh complete run. Individual supplementary receipts are not substituted for that
run or for the product's real-PostgreSQL CI suite.

Actual application renders, excluding account/phone/failure images, are retained in
[the verified screen index](../../../../docs/layouts/server-panel-investigation/verified/README.md).


## Complete fresh-run boundary

The runner executed the actual client SourceState regression, original-request-path
nginx proof, Data-delegation privacy proof, isolated quota proof and complete panel
drill in order. Its receipt was created only after all five stages succeeded. The
complete panel stage included the merged site-down banner and actual queued
outage/recovery mail, former/current log marks, process exec metadata, database
backup and permissions, service and firewall actions, hidden-log cursor cleanup,
all CPU histories, immutable request pagination, the million-row first page,
complete opaque Data-frame accessibility and the ten-minute no-extra-HTTP check.
Product endpoints and external mutation providers remain labelled fixtures as
stated above; this result does not substitute for product-runtime or actual
external-provider mutation proof.

The failed Actions source guard is a separate acceptance failure. Its correction
must still reject real addresses in fixtures, documentation addresses in production,
addresses in SVG URLs/text/comments and key/email markers anywhere. Neither a
blanket fixture/SVG exclusion nor address obfuscation is accepted. The next commit
requires renewed independent review and all three provider gates on that exact SHA.

The source-guard correction passed in the subsequent `b27e3a1d` run
`52464929548`. That run instead failed an older CircleCI workflow expectation:
`circleci-parity.test.ts` omitted the newly required `panel-e2e` job and its
dependency in `e2e`. The expectation now includes both and also explicitly checks
that the panel job receives no SSH write key. Promotion contexts, main-only
filters and all existing gate requirements remain intact. The original mismatch
failed locally before the correction; the complete tooling suite then passed
404 tests with 10,499 assertions across 60 files. Fail-fast cancelled that run's
remaining jobs, so its successful `zap-baseline` alone is not complete provider
verification. A fresh exact-head run remains required.


## Provider panel proof and inventory reconciliation

The mandatory `panel-e2e` job passed all five stages on `e210a2fb` in Actions
[52467076749](https://github.com/web2solutions/x-nurse/actions/runs/52467076749).
Its [exact receipt](provider-panel-e210a2fb.json) retains redacted-log hashes.
The million-row first page took 439.1 ms; the complete agent cgroup consumed
1.671% of one CPU over 60 seconds. All ten screens, complete Data-frame
accessibility and the ten-minute no-extra-HTTP proof passed.

All three verification workers, isolated browser tests and ZAP also passed, but
aggregate `checks` correctly rejected a test-inventory mismatch. The actual
worker artifacts contain 671 distinct atoms with no duplicates or omissions;
the old 670-atom inventory omitted the native SourceState JSX test under `infra`.
The correction belongs in current/historical discovery, with complete receipt
integrity and the line threshold preserved. Cancelled main-browser jobs are not
passed, and this receipt alone does not authorize integration.

## T-029 — complete-window aggregation and fresh panel proof

Consolidated PR #351 at `df940ece` failed its required panel stage in Actions
[52482742593](https://github.com/web2solutions/x-nurse/actions/runs/52482742593/job/162361158633):
the original complete first-page action measured 1062.233467 ms, above its unchanged
1000 ms limit. Numeric browser diagnostics did not establish that SQL alone caused
the complete interval. Fail-fast cancelled the remaining gates; no combined
provider verification is claimed.

Read-only queries against the retained local laboratory found the existing temporal
index took 244–335 ms for the complete-volume aggregation, versus 166 ms through
the integer primary key, with identical results. These are warm diagnostic
measurements, not an OS-cold benchmark. The correction selects the primary-key
range only when two bounded index seeks prove that an unrestricted requested
interval covers every retained non-null time. Narrow/equality-filtered aggregates,
row reads and cursors retain their original planner. The existing predicates and
snapshot versions remain unchanged; there is no new index, cache or migration.

The regression failed before the runtime change because the actual aggregate
used `request_window`. After correction, the five affected test files passed
37 tests with 5397 assertions. Additional exclusive-end/lower-bound checks and
formatting were followed by a focused 4/4 run with 92 assertions. The regression
also proves 100001 matching rows, coverage/histogram parity, pinned late-arrival
exclusion and explicit refresh. Independent source review found no semantic
must-fix.

A new disposable laboratory then ran the complete original `panel-drill.sh`
successfully. The [source-bound local receipt](local-panel-wide-aggregate.json)
records a 250.1 ms complete first-page action for 1000001 retained requests,
250 equal-time rows paged exactly once, five first screens below 100 ms and
2.071% complete agent-cgroup CPU over 60 seconds. All ten screens, service and
firewall actions, opaque Data permissions, downloads, real backup, outage/recovery
mail and the ten-minute quiet-page proof passed. The source-state, request-path,
delegation-path and panel-limits standalone stages were not rerun in this local
pass. The mandatory complete provider workflow still must verify the final
combined SHA; this local panel result does not replace it or prove production
product endpoints/external mutations.

## T-019 and T-030 — complete Problems journeys and keyboard ownership

The final acceptance audit found one remaining XNU-535 proof gap: the task
requires each applicable Problems destination, while the existing real drill
clicked two service problems and opened query/request/log evidence elsewhere.
The added helper starts at actual produced Problems for a slow query, failed HTTP
interval and failed systemd job. It verifies each query ID/role/database/SQL marker,
request code/total/host/path/cause/[from,to), and job source/search/instant through
summary, full view, browser history, refresh and return. No Problem/Ticket row is
fabricated and a direct hash does not replace clicking the produced link.

Local fixture-precondition failures were retained and corrected before accepting
the result: PostgreSQL statement statistics are read in their installed
`postgres` database while constrained to the actual `xnurse` database; a third
real HTTP 500 meets the existing three-failure producer threshold; the installed
job template receives its normal private credential from the laboratory's existing
`JOB_SECRET`. Only a newly created config and owned unit are cleaned, and primary
and cleanup errors are preserved together. The job's HTTP 405/service failure in
the log is deliberate fault injection, not a failed test or a production outage.

After the three new journeys passed, an existing mobile Escape assertion failed.
Natural focal sequences, including the ten-screen prefix, passed; the original
natural failure's cause remains unattributed. A separate real-browser control,
then the exact registered regression, demonstrated a concrete boundary: with
focus moved from inside the top dialog to the outside `h1`, Escape reached the
document but left the dialog open after the unchanged 5000 ms assertion.

The correction widens only the existing document fallback from body-only to a
`Node` outside the current dialog box, retaining the top-dialog guard. Inside
handlers, propagation, focus restoration, effects, timeouts and the original
natural mobile assertions stay intact. Registered candidate methods passed
outside-focus Escape and Tab trapping, then an actual service Summary with its
nested LogReader/Around Summary closed from two to one to zero, preserving the
parent address and clicked trigger identity. The candidate browser asset was
built normally in the owned retained lab; the original asset was restored with
matching hashes and no cleanup error. This focal proof is distinguished from
the original unattributed natural observation.

The subsequent complete fresh panel laboratory `xnurse-drill-70475` exited 0.
Its [source-bound receipt](local-panel-problem-keyboard.json) includes every added
journey, natural/controlled keyboard and stack checks, all ten screens, unchanged
250.3 ms first-page action for 1000001 retained requests, exact-once pagination of
250 equal-time rows, 2.182% complete agent-cgroup CPU over 60 seconds and the
ten-minute quiet-page proof. Existing service/firewall/backup/privacy/download,
Data permissions, accessibility and recovery checks also passed. Full canonical
lint/types and the shared native UI check (3 tests, 15 assertions) passed.

The four standalone laboratory stages were not rerun locally. Final exact-head
independent review and the complete same-provider checks/e2e/zap-baseline gates,
including mandatory panel-e2e, still must verify the published combined commit.
Neither the local lab's labelled product/external fixtures nor the temporary
generated-asset probe establish production product endpoints or a rollout.

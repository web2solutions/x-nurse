# Integrated panel laboratory evidence

**Scope:** 040/FR-001–022, NFR-001–004, T-010–028; XNU-532–539.

**State:** Individual integrated journeys have passed. The complete fresh CI run,
its exact-commit independent review and integration into `dev` remain required.
Nothing in this report represents a production deployment or closes a pending gate.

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
| AC-009.3 | 1,000,001 retained requests dated 100 days earlier remained searchable. Actual UI first page: **888.1 ms**. Separate direct Linux query evidence is [request-volume-read.md](request-volume-read.md). |
| NFR-001; first screens | Five simultaneous first-screen measurements: **97.0, 94.9, 120.6, 96.3 and 91.2 ms**. |
| NFR-001; complete agent CPU | Original measured cost **4.1607417646471045%** failed the unchanged 3% limit. Profiling found recurring full-index scans over 1,000,528 requests. The existing partial temporal error index reduced each query from 24–35 ms to 0.018–0.396 ms. A clean actual 60-second cgroup measurement with at least five live pages, including child collectors, then passed at **2.093% of one CPU**. |
| NFR-002; panel viewports | All ten panel viewports passed automated WCAG 2.1 AA checks at 1440 px and 390 px without page-level horizontal overflow. A complete scan inside the opaque Data iframe also passed at both widths after narrowly scoped label/keyboard adaptations. Real forward/back pagination read PostgreSQL successfully. The final mandatory scan includes the iframe; temporary DOM edge-case fixtures are removed before the audit. |
| NFR-003 | The panel continued answering while the actual lab API was stopped. |
| Load and release | 1,031,140 load requests completed without refusal; independent load start/stop and laboratory release rollback passed. |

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

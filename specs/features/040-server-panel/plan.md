# Plan 040: Server panel, second version

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-29

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec approved with the plan of the owner |
| II. Spec is source of truth | Pass | 035/FR-017 points here for the screens |
| III. Testable requirements | Pass | One proof for each requirement in `tasks.md` |
| IV. Traceability | Pass | One issue, XNU-500, and one pull request |
| V. Explicit uncertainty | Pass | The defaults are in the spec, sections 9 and 11 |
| VI. Health data is sensitive | Pass | No row of health data is open; no address or value goes to Linear |
| VII. Simplicity | Pass | One file of SQLite and the present programs; no monitoring product |
| VIII. Decisions are recorded | Pass | 0068, 0069 |
| IX. Public artifacts stay neutral | Pass | pg-view is named because it is a component of the server |

## 2. Approach

Three programs outside PM2 and outside the releases, so that they answer while the product is down:

- **panel** faces the owner: session, page, and the live connection. It has no rights.
- **agent** has rights. It reads the server, keeps the history, judges the requests, and runs the closed list of
  actions. It answers only the panel, on a local socket.
- **outside** talks to Linear and to GitHub. It has the keys, the internet, and nothing else. It answers only the agent.

The state is a set of **topics**, such as `host`, `database`, or `nginx`. Each has its own pace, fast while a page
follows it and slow while none does. The panel asks the agent once for every open page, and a page receives a topic only
when it changed.

The page is one React application with charts in D3. Bun makes its file during the setup, from packages that a lockfile
fixes, as PM2 is installed today.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `hub.ts`, `client/live.ts` | Unit; the drill counts the requests of the page |
| FR-002 | `history.ts`, SQLite with a table by minute and one by hour | Unit |
| FR-003 | `client/chart.tsx` | Drill, with pointer and keyboard |
| FR-004 | `uptime.ts`: periods of each state, and the time of the start of the server | Unit; drill that stops the API |
| FR-005 | `processes.ts` over `/proc`, `safe-text.ts` | Unit; drill |
| FR-006 | `plans.ts`: `EXPLAIN (GENERIC_PLAN)`, which runs nothing, and the indexes that exist | Unit over plans of PostgreSQL |
| FR-007 | `nginx-profiles.ts`, one field at a time | Unit; drill |
| FR-008 | `pg-view.sh`, `xnurse-pg-view.service`, role `xnurse_reader` | Drill |
| FR-009, FR-010 | A second log of nginx in JSON, `requests.ts`, `origins.ts` | Unit; drill |
| FR-011 | `guard.ts` and the table `xnurse_guard` of nftables | Unit; drill with a second machine |
| FR-012, FR-013 | `problems.ts`, `tickets.ts`, `outside.ts` | Unit; drill against a stand-in of Linear |
| FR-014 | `client/ci-window.tsx`, `outside.ts`, action `load-start` | Drill |
| FR-015 | `logs.ts` over the journal and the files | Unit; drill |

## 4. Data model

One SQLite file, `/var/lib/xnurse-panel-agent/panel.db`, which only the agent opens:

| Table | Content | Kept |
| --- | --- | --- |
| `minute`, `hour` | Average and most of each measure | 2 days, 90 days |
| `period` | From when to when a service was up or down | 90 days |
| `mark` | Releases and incidents, for the charts | 90 days |
| `request` | One request with its origin, without query | 180 days; no silent count-based reduction |
| `origin` | One address or `/64`: country, kind, score, reasons, times closed | 90 days after its last visit |
| `ticket` | One problem, its issue, and its checks | 180 days after it is solved |

The files of the log itself stay 180 days, compressed.

## 10. Approved investigation amendment (XNU-539)

The owner approved implementation on 2026-12-29. All ten screens retain their existing
features. Access and Server come first. Evidence opens in a side summary and can expand
into a complete investigation. The detailed execution and acceptance matrix are kept in
[investigation-plan.md](investigation-plan.md). This amendment preserves decisions 0068
and 0069 and the three-program privilege boundary; it does not introduce a monitoring
service, a second runtime or a replacement database.

The order is requirements and regressions, reliable log capture and persistence,
investigation contracts, Access and Server, common chart/source states, the remaining
screens, then integrated verification and one pull request to `dev`. Production release,
firewall changes on the production host and promotion to `main` are outside this change.

Coordinate implementation through XNU-539 and XNU-532–538 without assuming Claude Code's
remaining XNU-500 server work. Use separate worktrees and integrate reviewed commits.

## 5. Interfaces and contracts

The page sends `follow` with its topics, `ask` with an identifier, `action`, `tail`, and `alive`. It receives `state`
with the topics that changed, `told`, `result`, and `lines`. Every question and action belongs to a closed list, and
its fields are checked in the panel and again in the agent.

## 6. Security and privacy

- `safe-text.ts` takes keys, passwords, tokens, e-mails, and queries out of each text before it is kept or sent. The
  same function serves commands, logs, and issues.
- The agent has no internet but the local resolver, for the names of search robots. The keys of Linear and GitHub reach
  only **outside**, as credentials of systemd.
- pg-view runs in its own root directory, with its own user, no internet, and a role that PostgreSQL limits to what a
  visitor of the product may read.
- An address is closed only by the rules of `origins.ts`. The loopback, the addresses of the server, the search robots
  that were verified, and the addresses of the owner in the last 30 days are never closed.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The panel costs what it measures | Slow pace without a page, one program for all units, a limit in the drill |
| A visitor is closed by mistake | No rule counts only requests; the first time lasts one hour; the owner opens it with one click |
| The scripts of pg-view act as the owner | Its page has an origin of its own (decision 0068) |
| Linear or GitHub change or fail | A local queue, and a stand-in in the drill that has the shapes in use |

## 8. Decisions

[0068](../../decisions/0068-pg-view-isolated.md), [0069](../../decisions/0069-panel-live-and-with-history.md).

**Notice of a site that is down (FR-016).** The agent already measures whether the site answers. `site-notice.ts`
keeps the start of each stop in the history file, and after five minutes gives one message to the mail program of
the server, by its local address. The sender and the owner are the ones of the settings of the API, so there is no
new address or key. The agent still does not reach the internet (decision 0069).

## 9. Rollout

`setup.sh` puts it on the server, without a release. The former panel comes back with the former `setup.sh`. The keys of
Linear and GitHub are optional: without them the problems stay on the panel, and the CI is only watched.
# T-029 — retained investigation first-page performance (XNU-539, XNU-522)

Keep the original complete user-action interval below 1,000 ms and the full
five-page agent cgroup below 3%. Actions 52482742593 on df940ece failed the
first-page limit at 1,062.233 ms; its browser numeric diagnostics show a 539.964 ms
request round trip and a 562.2 ms post-hash frame. These different boundaries do
not by themselves assign the remaining delay to SQL, rendering, nginx or polling.

Profile the actual retained SQLite query and browser/RPC phases in an explicitly
isolated local panel laboratory. Open retained data read-only for query-plan
diagnosis, emit only counts/times/plans, and qualify warm versus fresh evidence.
Do not replace the existing acceptance timer, add retries, reduce fixture volume
or relax any threshold. Use the measured cause to choose the smallest reduction
of real work; prove equivalence and a failing regression before runtime changes.
Preserve every filter, [from,to) boundary, ingestion/enrichment snapshot, cursor,
late-arrival exclusion, total, histogram and stale-response guard. Snapshot-token
adoption must not silently refresh page one or change its ingestion boundary.
Independent review and the complete fresh panel/provider gates remain required.

The retained read-only diagnosis found the existing temporal index costs
244–335 ms for the complete-volume aggregation, versus 166 ms through the
existing integer primary key with identical results. Prove an adaptive aggregate
plan: only without equality filters and when the requested interval covers the
entire non-null retained time extent, use the existing primary-key range for the
aggregate. Obtain extent with two bounded seeks on the existing time index. Keep
the normal planner for narrow/equality-filtered queries and for the ordered row
and cursor reads. No new index, cache, migration or substring-search shortcut.


## T-019 — producer-backed Problems destinations (XNU-535, XNU-539)

Complete the current Linear acceptance for each Problems destination family under
FR-012–013 and FR-022/AC-022.1–3. Retain the existing two-service journey. Add
browser journeys that begin with actual Problems links for a PostgreSQL query,
a failed HTTP request interval, and a failed scheduled job's log source.

Use the real slow `lab_people` statement before the existing statistics reset;
identify it by its own SQL marker and PostgreSQL query ID. Reuse actual
`/v1/broken` traffic, add a third real failure to meet the existing producer
threshold, and verify its host, path, cause and exclusive
interval. Run an isolated, uniquely named instance of the installed job template:
prepare the normal private `jobs.curl` from the existing laboratory `JOB_SECRET`
when absent, with the installed script's owner/group permissions. The laboratory
API rejects its POST, systemd retains the failed unit, and the
real agent produces the Problems destination. Verify the service result and log
source/search/time context, then reset only this owned failed unit in `finally`.
Remove the private job config only when this proof created it. Cleanup must retain
the original proof error alongside any cleanup error and tolerate a never-loaded
owned unit without replacing the original failure.
Do not insert Problems, tickets or destination snapshots or replace link clicks
with direct destination navigation.

A dedicated test helper and minimal drill integration verify identity and context
through side summary, full investigation, browser return and refresh wherever
that destination supports them. The requests destination first opens its actual
filtered collection, then a real row's summary and full detail while retaining
the collection's filters and interval. Existing expired-evidence, two-service,
focus, mobile, retention and performance proofs stay intact. Assertions must reject
a wrong ID, source, search or interval directly. This closes an acceptance-proof
gap, so no runtime failure or artificial test-runner control is required.

Only test and traceability files change. The coordinator runs the reviewed complete
fresh laboratory and exact-head provider gates; local source checks do not count
as that evidence. Keep the ten-minute quiet-page observation, complete-action <1,000 ms and
complete five-page agent cgroup <3% unchanged. Do not mark T-019 complete before
the real drill and independent review verify the producer-backed journeys.

## T-030 — diagnose mobile investigation Escape ownership (XNU-539, XNU-522)

The complete local T-019 run at base `5830d56d` passed all three added Problems
journeys, then failed the existing mobile investigation Escape assertion:
`investigation-drill.ts` expected zero dialogs after Escape and observed one.
This is a concrete failed acceptance observation, not yet an established cause.

Reproduce the desktop/history/refresh/close/mobile sequence in the owned isolated
panel using the normal owner recovery and authentication screens. Observe only
bounded focus/event metadata, dialog count and whether evidence remains selected;
do not capture credentials, private URLs or arbitrary page text. Distinguish a
focus-transfer/listener defect, competing focus restoration and an unmet real
interactive precondition before changing runtime or the test. Do not add retries,
increase timeouts or insert a delay to obtain a green result.

If runtime ownership is wrong, add a failing focused regression before the
smallest correction under FR-022 and NFR-002. Preserve Escape, Tab trapping,
summary/full, history, close focus, nested-dialog ownership and lost-focus
handling. If the test is wrong, prove its missing contractual precondition and
retain the original keyboard acceptance. Independent review and the complete
fresh panel/provider gates remain required.

The natural focal sequence, including all ten screens, passed; it does not
establish the cause of the earlier natural failure. A separate real-browser
control confirmed internal modal focus, moved focus to the outside `h1`, and
sent a real Escape key. Capture and document-bubble observations showed that the
key arrived with one top dialog still selected; it remained open after the
unchanged five-second assertion. The new registered `lostFocus` regression also
failed on that boundary before runtime changed.

The correction widens only the existing document fallback from a body-only
target to a `Node` outside the current dialog box, while retaining the top-dialog
guard. Inside event handling, propagation, focus return, effects, timeouts and
the original natural mobile assertion are unchanged. The registered regressions
then passed against a normally built candidate browser bundle: outside-focus
Escape, outside-focus Tab trapping and a real service Summary with a nested
log-detail Summary closing from two to one to zero while preserving the parent
address and clicked trigger identity. The owned laboratory asset was restored
with matching hashes and no cleanup error. The subsequent complete fresh panel
laboratory 70475 passed all old and new journeys, the unchanged 250.3 ms
million-row first-page action, 2.182% complete service CPU over 60 seconds and
the ten-minute quiet-page proof. Its source-bound receipt is
`evidence/local-panel-problem-keyboard.json`. Final exact-head provider
verification remains required.

## The shared interface kit (FR-023, XNU-547)

Approved by the owner on 2026-12-29. The choice is in decision 0080, and each component is in `design-map.md`.

| Place | Change |
| --- | --- |
| `packages/ui/src/components/kit/` | New: the original components, their stylesheet, and the license |
| `packages/ui/package.json` | The address `./kit/*` and the packages of the components, with exact versions |
| `infra/server/panel/client/package.json`, `bun.lock` | The packages of the components that the panel uses, and Tailwind |
| `infra/server/panel/client/painel.css` | New: the kit, and the rules of what only the panel has; the former `painel.css` is removed |
| `infra/server/panel/client/**/*.tsx` | The controls become the ones of the kit |
| `infra/server/panel/*.html` | The dark theme of the kit; `panel.ts` and its policy do not change |
| `infra/server/setup.sh` | Builds the page from a copy that has the kit, and compiles the styles |

The agent, the outside program, the live connection, the history, and the addresses do not change.

| Risk | Mitigation |
| --- | --- |
| A journey depends on a class or on a role | The names that the journeys use stay in the markup |
| A smaller control is hard to touch | 44 px on touch screens |
| Two versions of one package | A test compares the versions of the panel and of `packages/ui` |
| The styles are not made on the server | The setup stops before it replaces the page in use |
| The open work of XNU-539 touches the same screens | The branch is rebased on `dev` before the pull request |
| The new page has a defect on the server | The former commit is installed again by `setup.sh`; no data changes |

This delivery ends in `dev`. The server changes only with another order of the owner.

## The panel as a finished product (FR-024 to FR-031, XNU-551)

Approved by the owner on 2026-12-29. The choices are in decision 0082.

| Place | Change |
| --- | --- |
| `client/shell/` | New: the frame, the four layouts, the search with actions, the notices with undo and cancel, the address |
| `client/components/charts/`, `drawings/`, `widgets/` | New: the D3 charts, the drawings of the server and of the visits, and the shared widgets |
| `client/screens/` | Each screen is a file or a folder with one file per tab. Firewall is new |
| `client/deeds.ts` | The words, the wait, and the undo of each action |
| `client/painel.tsx`, `panel.ts`, `setup.sh` | One file per screen, named by its content, asked for when the screen opens |
| `passing.ts` | New: which part answered each request of the last five minutes |
| `action-journal.ts`, `job-timers.ts`, `guard-address.ts` | New: the record of the actions, the scheduled jobs, the form of an address |
| `history.ts`, `logs.ts`, `requests.ts`, `asks.ts` | New questions: small lines, form of a log, flows, points, origins |
| `outside.ts` | The jobs of a commit, the commits between two versions, the end of the log of a job |
| `release.sh`, `release.ts` | Each release writes when each part began, for the screen and for the usual times |
| `dev/`, `test/panel-dev.sh`, `test/panel-lab.sh` | The laboratory with hot reload. The setup copies none of it |

| Risk | Mitigation |
| --- | --- |
| Somebody uses the open panel of the owner | The mitigations under the amendment in the spec |
| The page is heavy | One file per screen; a test measures the first screen, and refuses a part of Node in the page |
| GitHub has no key, or refuses | Fewer questions, and the words say what is not known |
| A record of a former release has no parts | The screen says that this version did not measure its parts |
| A release fails while it writes a part | The writing of a part never stops the release |
| The page changes while it is open | A file that is gone loads the page again, once |
| The agent goes over 3% | New measures run on demand or once a minute; the complete laboratory of `dev` measures it |
| The new panel has a defect on the server | The former commit is installed again by `setup.sh`; the new tables stay unused |

The delivery ends in `dev`. The server changes only with another order of the owner.

## The CPU measure on an arm64 laboratory (NFR-001, XNU-585)

The measure of NFR-001 failed on an Apple Silicon computer (5.2% and 3.414% of one CPU) on a tree
that CI measured at 2.127%. The cause is the clock of the processor, not the agent: the agent works
in short bursts, about once a second, and an idle computer runs those on slow or cold cores. One
fixed piece of work took 17 ms of CPU time back to back and 22 to 32 ms once a second, in the
laboratory and natively on macOS. With the same reads replayed against one laboratory, the agent used
2.45% to 2.49% with the machine idle and 1.55% to 1.58% with its processors busy, twice each.

So `panel-budget-proof.ts` keeps the processors of an arm64 laboratory busy during its 60 seconds,
with a unit of its own, outside the group of the agent. The limit stays at 3%. The servers of CI are
x86_64, and their measure does not change.

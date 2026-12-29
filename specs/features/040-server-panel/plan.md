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

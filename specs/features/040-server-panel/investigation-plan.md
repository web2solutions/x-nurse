# Plan 040: Complete panel investigation and reliability

- **Status:** Approved by the owner on 2026-12-29
- **Scope:** XNU-539 and XNU-532–538; coordinates with XNU-500
- **Base inspected:** `3122a2413b87cec9a1687b32fa9fdd1572143a44`

## 1. Outcome and boundaries

Keep every existing function across Overview, Problems, Access, Logs, Server,
PostgreSQL, Data, nginx, Deploy, and Load and CI. Each useful count leads to the
evidence it represents. A side summary preserves the list or chart; a complete
investigation preserves its entity, filters, period and return location. Access
and Server are delivered first.

Preserve the panel/agent/outside boundary, Bun, D3, real SQLite persistence and the
isolated read-only PostgreSQL viewer. Keep product data, the data lake, production
service operations, promotion to main and deployment outside this delivery. New
implementation belongs to Codex's claimed XNU-532–539; coordinate shared files
with the holder of XNU-500 before integrating.

## 2. Execution order

1. Reconcile spec, plan and tasks; inventory existing components, actions and
   states. Save sanitised visual references and editable designs before changing
   interface components. Add failing regressions for the reported defects.
2. Capture the original request path before nginx resolves its internal file.
   Strip query and secrets before persistence or transmission. Keep real probe
   detection, including HTTP 200 responses; do not whitelist extensions or trust
   Referer. Mark legacy rewritten-path evidence as ambiguous.
3. Migrate SQLite additively, with version, verified backup and isolated recovery.
   Keep requests for 180 days without silent count-based deletion. Import only
   recoverable rotated logs incrementally and idempotently. Historical replay
   never executes firewall actions. Retained requests must not disappear through
   a join when their active enforcement state expires.
4. Introduce validated evidence destinations, stable snapshot queries and durable
   detail lookups. Apply the side-summary/full-investigation flow. Preserve focus,
   filters, ordering, period and position through close, back and refresh.
5. Complete Access: every retained request, complete origin/block lists, countries
   and flags, state versus event history, and detail for blocks without HTTP rows.
   Complete Server: every logical CPU and history, separate average, stable CPU
   identity and process identity including start time.
6. Improve common charts and source states, then the remaining eight screens.
   Expose all queried chart values in the table, including differing series times.
   Show stale sources and stop all streams, including logs, when hidden.
7. Run real integrated journeys, security/accessibility/performance checks and
   independent review. Rebase and deliver one PR to dev. Only close the specific
   acceptance criteria supported by real evidence and verified CI.

## 3. Contracts and persistence

Investigation context contains a validated evidence kind and identifier, host or
service where applicable, filters, `from`, `to`, ordering and an opaque cursor.
Intervals are `[from, to)`. The cursor fixes an ingestion high-water mark as well
as filters; equal event times and later ingestion cannot move previously read
pages. Counts, chart, list and detail use the same snapshot. Invalid or expired
cursors and missing evidence produce explicit states rather than unrelated data.

Persist typed problem destinations rather than extracting identifiers from human
messages. Detail lookups do not depend on objects in a recently rendered list.
Process lookup distinguishes a reused PID. Reconnection observes mutation status
before a deliberate retry; it does not automatically repeat an uncertain action.
URLs only read. Existing session, origin and action permission checks remain.

Keep classification and action events separately from current origin state.
Legacy classification, location, paths and per-CPU history are never fabricated.
First coverage, missing periods and recovery limits are visible. Country lookup
is local with a bounded retry and a neutral unknown state; flags are local assets
with text names, and location alone does not establish an attack.

Source freshness is per topic: last valid measurement, current attempt/state and
error. A connected transport is not proof of a current value. Keep one socket per
page, shared collection and lazy details. Hidden pages suspend topics and log
followers; cursor resumption must deduplicate or report a gap.

Storage pressure causes a visible fault, not silent retention reduction. Measure
indexes, ingestion batches and queries with representative 180-day volumes.
Recovery/checkpoint tests interrupt ingestion and resume it without duplicate
requests or operational effects. Preserve recoverable files on corruption.

## 4. Screen and component inventory

| Screen | Layout and preserved functions | Required investigation |
| --- | --- | --- |
| Overview | Service health, incidents, uptime, traffic, resources, backups and existing indicators | Each count and chart point opens its own evidence and period |
| Problems | Active issues, verification progress, past incidents, Linear links | Persisted contextual destination; missing evidence explained |
| Access | Period and filters, traffic chart, requests, origin kinds, countries, attacks and closed origins | Complete snapshot pagination, request trace, origin events, firewall result |
| Server | Service actions, CPU/average, memory, disks, network, process tree and relations | CPU history, process identity, files/connections and relevant logs |
| Logs | Source, period, search, follow/pause, history, context, download, trace | Correct source and recut, hidden/resume cursor, complete sanitised download |
| PostgreSQL | Connections, transactions, slow statements, plans, sizes and backups | Query identifier, expired statistics, actual plan and graph/table agreement |
| Data | Original full-space pg-view with isolated session | Allowed/denied tables, refused write and session recovery preserving navigation |
| nginx | Hosts, traffic, TLS, maintenance, settings, profiles, before/after and files | Concurrent draft detection, validation, confirmation and isolated rollback |
| Deploy | Current/previous/available version, actions, progress, history and logs | Execution/commit details, partial failure and reconnect without duplication |
| Load and CI | Load steps/history, charts, workflows, jobs and steps | Current and older execution details, stop and mutual exclusion |

Reuse the panel's current components, extracting necessary common pieces under
`client/components/UI`: side summary, investigation header, period/filter
context, complete paginated lists, freshness, accessible flag and chart table.
Use the existing identity tokens and do not create another palette. Loading,
empty, stale, forbidden, expired, failed and recovering states are explicit.
Keep keyboard focus, Escape, return focus, reduced motion and mobile readability.

## 5. Acceptance and verification matrix

| Area | Edge cases | Required proof |
| --- | --- | --- |
| Original request/classifier | Public asset resolving internally; real probe; encoding; 200/404; query secrets | Real nginx -> log -> SQLite -> classification -> isolated firewall decision |
| Retention/recovery | 30/90/180-day boundaries; >1M rows; rotated/corrupt logs; interrupted migration/import; low disk | Correct coverage, idempotent recovery, no silent deletion or replayed actions |
| Pagination | >=250 requests; equal timestamps; late arrivals; changed filters; expired cursor | Every snapshot row exactly once; same totals and `[from,to)` interval |
| Origin/firewall | No HTTP row; IPv4/IPv6; owner address; action failure | Usable details, retained events, correct protection and real isolated result |
| Navigation | Deep link, refresh, back, close, expand | Correct entity and period, preserved state and keyboard focus |
| CPU/process | Two CPUs; first read; reset; reboot; topology change; >query limit; reused PID | Correct identities, average, persisted history and absence states |
| Charts | >200 points; unequal timestamps; gaps; zoom; table/export | All queried values exposed, no fake zeros, keyboard and touch parity |
| Live transport | One failed source; disconnected socket; hidden tab; old cursor | Per-source age, stopped followers, no duplicate subscriptions or silent gap |
| Security | Expired/no session; isolated frame; forbidden action; secret-bearing log/URL | Real refusal and no secret in persistence, channel, download or Linear |
| Interface | All ten screens, desktop/mobile, keyboard/focus, contrast | Real Playwright journeys, axe and sanitised before/after references |
| Resource budget | First page, 90-day chart, five pages including logs and detail | <=1 second page/history; agent <3% of one CPU per 040/NFR-001 |

Extend `infra/server/test/panel-drill.ts` and the existing tooling tests. Unit and
integration regressions precede runtime changes. Real acceptance crosses browser,
panel protocol, agent, SQLite and actual laboratory services. PostgreSQL surfaces
use real PostgreSQL in CI; compatible local tests use PGlite. Linux system,
firewall and PostgreSQL statistics are proved in the isolated Linux laboratory,
not by replacing their implementations with mocks.

External contract substitutes only test failure handling. Live Linear/GitHub
proof uses authorised test resources; unavailable real-provider evidence keeps
the corresponding acceptance open. The mandatory e2e gate must include the panel
drill and its redacted evidence. Affected-test prioritisation must not omit it for
infra changes. The final reviewed SHA needs checks/e2e/zap-baseline green from one
provider, plus resolved review threads, before merging to dev.

## 6. Investigation and delivery safety

Identify the actually running release, applied dependencies and configuration
through existing read-only evidence, in coordination with the server owner.
Compare with official advisories. Do not scan, construct exploit payloads or
conclude compromise from the screenshot or package.json alone. A verified
vulnerable version or incident becomes a separate must-fix with the server owner;
a visual correction cannot close it.

Historical paths and per-CPU values may be irrecoverable. Show their actual start
and coverage rather than reconstructing them. Never bulk-unblock origins because
of the classifier defect. Run destructive/release exercises only in the isolated
laboratory and preserve the current service-action confirmations.

Update Linear and ai-memory with reviewed SHA, proof and remaining acceptance.
The release of the panel to production is not implied by its merge to dev.


### Shared nginx quota recovery (040/AC-022.2, NFR-001, T-022)

The real browser and a real-nginx regression reproduced an accepted Data burst
consuming the shared page bucket and causing the next panel document or live
connection to receive HTTP 429. Data, static panel assets and document/live traffic
therefore use separate bounded quotas. Password/code/link/order entry retains its
existing strict quota. The authenticated flag and Data handlers retain their access
checks; no static-file bypass or production change is part of this correction.


### Complete Data-frame accessibility (040/NFR-002, T-021)

The final audit includes the original opaque iframe rather than excluding it.
The existing sandbox adapter adds only missing names for its filter-column and
pagination controls, plus keyboard focus and names for overflowing data panes.
Existing labels, roles, disabled states and vendor code are preserved. Coalesced
mutation/resize handling keeps those semantics after vendor updates. The sandbox,
CSP, authenticated session and PostgreSQL read-only restrictions are unchanged.
Unit jobs verify bundled HTML and security invariants without requiring Chromium;
the required real panel laboratory checks DOM mutation, isolation, actual paging
and complete-frame accessibility after temporary fixtures are removed.

### Retained Data delegation privacy (040/AC-015.1, AC-019.2, T-020–021)

The actual Access capture exposed delegation segments inside retained Data paths.
Decision [0078](../../decisions/0078-panel-delegation-privacy-repair.md) records the
correction: nginx normalizes log paths without changing routing; shared redaction
protects narrative output; one versioned SQLite data transaction repairs requests
and all derived ticket references before serving them or creating schema backups.
Deterministic non-credential surrogates preserve distinct historical identities,
matching request filters, issue identifiers and verification clocks. Preflight
conflicts, malformed structures and injected write failures must roll back every
affected table; repeated startup must be idempotent. Existing schema migrations
retain their verified-backup requirement.

Regenerate the actual affected application captures after the correction and
verify both nginx formats, database records, exports and provider payloads without
publishing a capability. Existing private production files and previously sent
provider evidence remain in XNU-545 for an explicitly authorized rollout,
coordinated with XNU-500. The dev correction does not close that operational task.


## Integration with concurrent site monitoring

The published site-down notice and email remain `040/FR-016`; the contextual
investigation alias is now `040/FR-022`, as recorded in the spec. The independent
source model also applies to the global notice: both uptime and service readings
must be current before the agent sends an outage or recovery observation to the
persisted notice state. A failed collector preserves that state and never invents
a recovery. Real Agent/SiteNotice/SQLite regressions cover the outage, a failed
collector beyond the email threshold, resumed down measurements and confirmed
healthy recovery. Every screen reports the freshness of the global uptime,
service and problem sources alongside its own sources, without duplicate entries.
The Server screen also reports its process-instance source. Existing program/cache
memory and former/current log marks stay intact and remain in the complete drill.


A collector that is still pending beyond one of its existing complete scheduling
intervals (`max(everyMs, quietMs ?? 0)`) is no longer reported as current. The
scheduler publishes the delayed state once, preserving the retained value and
last valid measurement. It records the actual collection start as the attempt,
and a later completion can recover normally. This uses the existing collection
cadence; it neither kills a collector nor introduces a new process timeout.
A real pending Topics read, its dependent source, and resumed completion prove
this boundary before the integrated laboratory is rerun.

The panel's JSX source-state regression belongs to the client TypeScript project.
The general coverage inventory only discovers `apps`, `packages` and `tools`;
therefore `ci-panel.sh` explicitly runs this regression before the privileged
laboratories. Both providers call that same runner, and its success receipt also
requires the source-state step. The dedicated step remains required independently of the coverage inventory.


## Source-address guard and local flag geometry

Keep `035/NFR-004` enforced over every server file, including tests and flag
assets. The existing broad IPv4 text pattern mistakes minified path coordinates
for addresses and rejects reserved addresses in the two isolated privileged
fixtures. The correction recognises only the official [RFC5737 documentation
prefixes](https://www.rfc-editor.org/rfc/rfc5737.html) in those two exact fixture
paths. A real address there, or a documentation address in production, still
fails. It never excludes a directory or asset class.

For SVG address inspection, the existing SAX dependency identifies geometry in
its proper XML element and namespace. Only valid numeric `path` data and
`polygon`/`polyline` points may be treated as geometry according to the
[SVG grammar](https://www.w3.org/TR/SVG/paths.html#PathDataBNF). Invalid markup,
invalid commands or arc flags, non-geometric attributes, URLs, text and comments
remain inspected. Key and email checks always inspect the complete original
file. Regression cases must prove these negative boundaries, and diagnostics
identify only the file and category rather than echoing matched data. No runtime,
asset, dependency, address-obfuscation or production change is part of this fix.


## Native test inventory and coverage receipts

The provider's actual two worker receipts for `e210a2fb` contain 671 distinct test
atoms. The previous selection inventory lists 670; its only omission is the
native client SourceState JSX test under `infra`. There are no duplicated or
missing worker atoms. The aggregate guard correctly rejects that disagreement.

Reconcile current and historical Git inventories with native test discovery by
including `.test.ts` and `.test.tsx` under `infra`, preserving exclusions for
build outputs and dependencies. Historical tree reads include the same root.
Keep duplicate, unexpected, missing and stale-receipt rejection and the 99% line
gate intact. Unknown runtime infrastructure changes still require complete test
discovery. Prove the correction with native two-shard execution and replay of the
unaltered actual provider receipts; do not rewrite receipts to obtain a pass.

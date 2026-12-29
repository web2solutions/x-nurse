# Investigation panel implementation

This note connects the approved drawings and component inventory to the implementation. Linear XNU-535 and XNU-539 remain the task records; this file is not a second backlog. Acceptance is not complete until the isolated real-server Playwright drill passes.

## Components and behavior

- `EvidenceLocation`, `useInvestigation` and `Summary` provide typed destinations, side summaries, full investigations, refreshable addresses, browser history and focus restoration. Confirmation dialogs remain separate from read-only navigation.
- `SourceState` reports each source's freshness independently from WebSocket connectivity. A secondary source failure must not remove valid cards from another source. Overview, Server, PostgreSQL, Load, Problems and Deploy now render independently available data.
- Overview uses explicit destinations for hosts, services, resources, backups and releases. Problems uses the structured destination stored with the occurrence; missing legacy context stays explicit.
- Server details preserve process identity using PID and start time. An address without the historical start time does not silently open the current owner of that PID. CPU and chart components retain their separate implementation and measurements.
- PostgreSQL details read the exact statement identifier. Query, request, load and release details distinguish a missing retained record from a pending request.
- Logs preserve source, search and timestamp in an investigation address. Historical summaries do not add a second live tail. Gap recovery rereads the source and recreates its subscription.
- nginx drafts keep the effective base configuration captured before editing. Apply sends `{expected,next}` to the server's compare-and-set operation. A conflict preserves the draft and requires explicit reconciliation.
- Data reconnection preserves the existing iframe when its delegated address is unchanged. Deploy, load and CI details use execution identifiers rather than the last rendered list object.

## Retention and export

Ticket history pages through all retained causes, including records beyond the former 100-row view. The interval reaches 180 days. The existing store retains the last occurrence per cause, not every earlier state transition; `coverage.transitions` is `false`, and the interface states that limitation. It does not invent a timeline or claim continuous coverage.

The complete log export uses an authenticated same-origin endpoint and a stream through the agent's isolated Unix socket. The source comes from the server allowlist. Search, severity and the captured half-open interval `[from,to)` apply to every exported line. The default interval is the preceding 30 days; a line-context export uses its 60-second interval.

Journal exports stream a finite `journalctl` invocation. File exports include active logs and numeric plain or gzip rotations. Descriptors are opened with `O_NOFOLLOW`; their inode and size are fixed before reading. Backpressure limits queued data, cancellation closes descriptors or stops the journal process, and failures terminate the download rather than emit a completion footer. Excessive rotations, malformed compressed input, truncation and oversized lines fail explicitly. Lines without an attributable timestamp are counted in the footer instead of being silently assigned to an interval. A successful footer states that retained content does not prove continuous coverage.

The existing redactor protects visible and downloaded content. The local download of displayed lines remains available and is labeled separately from complete export.

## Verification

Focused tests exercise typed destinations, exact intervals, flags and their licenses, IPv6 read-only normalization, real SQLite ticket pagination with 212 records, complete export across compressed rotations with more than 500 lines, preservation of a line longer than the old 4,000-character display limit, symlink rejection, authentication, foreign-origin refusal and cancellation. These tests supplement the real-server gate; they do not replace it.

`infra/server/test/investigation-drill.ts` adds real browser journeys to the isolated laboratory after its request and query fixtures exist. It opens all ten screens, exercises request summary/full/refresh/mobile/focus behavior, opens log context, downloads displayed and complete content, checks the export footer, refuses an unauthenticated download, and opens expired query/load identifiers.

The initial real laboratory exposed a global Overview loading guard when the pages source was unavailable. The mitigation renders valid sources independently and shows the failed source explicitly. The final real laboratory must rerun against the integrated commit before any corresponding acceptance item is closed.

The next real run exposed the same coupling in automatic problem detection: a missing pages snapshot prevented unrelated service and disk rules from running. Rule evaluation now accepts a `PartialSnapshot` containing only current successful readings. `observeProblems` returns explicit observed families and `Tickets.observe` persists their observation continuity in the additive `ticket-observation` schema migration. Missing families preserve their last known ticket state and pause verification; they do not count as recovery, repeated disappearance, or healthy elapsed time. Ten fresh continuous minutes are required after evidence returns. SQLite tests cover restart during an outage and continued mail escalation while disk collection is unavailable.

Migration version 2 registers deterministic legacy families from stable machine keys or unambiguous structured destinations, so an older checking ticket can resume verification after its cause is already healthy. Human wording is never parsed. Unknown or contradictory identifiers remain unavailable. Legacy overflow groups without a complete cause ledger stay paused with an explicit reason; retained SQL rows are not assumed to be a complete historical membership list. Newly created groups persist exact membership and require every member's current family before healthy time counts. Adding a cause invalidates the previous clock and restarts verification for a previously resolved group.

Reference artifacts were committed in `865bfda0`; navigation in `62055671`; initial Access detail in `0ebe3608`; all-screen details and source presentation in `41eafa70`; retained ticket history and full log export in `6f1dc22a`. Integration uses reviewed cherry-picks on the coordinating branch.

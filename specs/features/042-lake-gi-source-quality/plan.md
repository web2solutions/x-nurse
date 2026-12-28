# Plan 042: Glycemic-index source quality, row binding, and finished workers

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 042 is Approved before product code |
| II. Spec is source of truth | Pass | This plan implements 042 only |
| III. Testable requirements | Pass | Every FR has Given/When/Then criteria |
| IV. Traceability | Pass | Tasks name FR/AC IDs |
| V. Explicit uncertainty | Pass | No open question remains |
| VI. Health data is sensitive | Pass | Catalog findings only; customer zone unread |
| VII. Simplicity | Pass | Class register, row parser, and worker deadline; no new service |
| VIII. Decisions are recorded | Pass | Decision 0072 |
| IX. Public artifacts stay neutral | Pass | Specs name source class, not a host |

## 2. Approach

The crawler loads `LAKE_GI_SOURCE_CLASS`. A refused host never enters `sources.jsonl` and never writes a finding. Rank is the class of the host. HTML tables become rows. An accepted table or study PDF is read once per run, up to 12 MiB, with a pure Go reader. A finding is written only when a row names the catalog food by the longest key, the glucose-scale mean is in 0 to 100, and the nonsense checks pass.

The console gains two confirmed Portuguese actions: remove community-encyclopedia sources, and reject pending community-encyclopedia indices. Approval of that locator is refused. Snapshot lists page at 50. Findings group by food. The websocket pushes counts and a change notice.

A worker stops with a hard deadline after the job. The console, on start, reaps a worker whose job is already terminal. Playwright kills the worker process group.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Refuse encyclopedia host before write; overview fixture | Go crawl test; Playwright fixture |
| FR-002 | Seed rewrite, source-list purge, data-search refusal | Go sources test; Playwright |
| FR-003 | `LAKE_GI_SOURCE_CLASS`; rank from class | Go crawl test |
| FR-004 | HTML/PDF row parser; source food from row; mean after the name is not a clone; compiled-table name of the same food | Go crawl test |
| FR-005 | End-of-run reused-span check | Go crawl test |
| FR-006 | Bread-scale detector | Go crawl test |
| FR-007 | Carbohydrate load from export nutrients | Go crawl test |
| FR-008 | PDF reader and 12 MiB cap | Go crawl test with local PDF |
| FR-009 | Console reject action; approve refusal | Playwright; console test |
| FR-010 | Judge flags | Go judge test |
| FR-011 | No product database write | Existing lake rule; export unchanged |
| FR-012 | Local HTML and PDF fixtures | Playwright config |
| FR-013 | Longest key; catalog English name kept; generic-key refusal | Go crawl test |
| FR-014 | 8-finding cap; extra-row count | Go crawl test |
| FR-015 | Paged snapshot and list APIs; panel counts stay the full totals after the snapshot cap | Playwright 51-row lists; Go snapshot count test |
| FR-016 | Finding groups by food | Playwright |
| FR-017 | Dialog counts | Playwright |
| FR-018 | Worker deadline; console reap; process-group kill | Go worker test; Playwright teardown |
| FR-019 | Gap key includes run | Playwright or UI unit of the list key |

## 4. Data model

Findings keep the 039 fields. `source_food` and `source_preparation` come from the row. Gaps gain reasons `reused-span`, `bread-scale`, `low-carb`, `host-unreadable`, `unreadable-row`, and `extra-rows`. Source class lives in the private environment, not in a public artifact. Jobs keep pid and terminal state in `manager.sqlite`.

## 5. Interfaces and contracts

- `POST` console actions for source purge and encyclopedia rejection, CSRF, `confirm=yes`.
- `GET /api/findings`, `GET /api/gaps`, `GET /api/sources` with `offset`, `limit`, search, and filter.
- Snapshot: `counts` plus at most 50 rows of each long list, and finding groups.
- Worker: after the job, graceful stop with a deadline, then process exit.

## 6. Security and privacy

Loopback console, cookie, CSRF, and confirmation stay as 039. The customer zone stays unread. Host names stay off public artifacts. New actions do not approve findings.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Encyclopedia URLs remain on the source list | Purge before search; refused host writes nothing; data search refuses a dirty list |
| Potato matches sweet potato | Longest key; AC-013.1 |
| Chocolate matches chocolate cake | Longest key; AC-013.2 |
| PDF row split or over cap | Local fixtures; gap; HTML summary table still read |
| Same PDF fetched once per food | One document cache per run |
| Bread-scale import | Refuse; no conversion |
| Low-carbohydrate meat | `low-carb` unless the row names the food |
| Batch reject becomes batch approve | Reject-only action; approval stays one finding |
| Snapshot dumps a compiled table | Page at 50; 8 findings per food; table rows never enter the console |
| Worker stays after a finished job | Hard deadline; console reap; Playwright kills the process group |
| Duplicate gap keys | Key includes the run |

## 8. Decisions

- [0072](../../decisions/0072-lake-gi-source-class.md)

## 9. Rollout

Local Mac only. Rewrite private seeds and host lists. Rebuild the live console. Reap this worktree's orphan workers. Recrawl. No commit unless the owner asks. Spec 042 becomes Done only after live proof.

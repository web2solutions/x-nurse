# Tasks 040: Server panel, second version

| ID | Task | Covers | Linear | Proof | Done |
| --- | --- | --- | --- | --- | --- |
| T-001 | Live connection by topics, kept history, React screens, charts | FR-001 to FR-003, NFR-001 | XNU-500 | `tools/tooling/src/server-panel*.test.ts`; panel drill, with a page open for ten minutes (AC-001.1) | [x] |
| T-002 | Uptime, processes, PostgreSQL, nginx | FR-004 to FR-007 | XNU-500 | Panel drill | [x] |
| T-003 | pg-view behind the session | FR-008 | XNU-500 | Panel drill | [x] |
| T-004 | Requests, origin, attacks, firewall | FR-009 to FR-011 | XNU-500 | Panel drill | [x] |
| T-005 | Logs of the services, and the errors and traces of spec 038 | FR-015, 038 | XNU-500 | Panel drill, API suite | [x] |
| T-006 | Problems, issues, and the new check | FR-012, FR-013 | XNU-500 | Unit; panel drill against a stand-in of Linear | [x] |
| T-007 | CI window | FR-014 | XNU-500 | Panel drill | [x] |
| T-008 | A notice when the public site is down, on every screen and by e-mail | FR-016 | XNU-500 | `server-panel-live.test.ts`; panel drill | [x] |
| T-009 | Two numbers for the memory of a service, and a mark between the lines of a former program and of the one in use | FR-005, FR-015 / AC-005.2, AC-015.2 | XNU-500 | `server-panel-live.test.ts`; panel drill | [x] |

## Investigation amendment approved 2026-12-29

Published T-008 and T-009 retain the site notice and memory/log work. The
unmerged investigation branch used those same two labels for reconciliation and
regressions; those tasks are newly allocated T-027 and T-028 below. T-010–026
keep their existing labels. No published task is renamed or removed.

The original rows retain their historical evidence. Their checked status does not
prove the added acceptance criteria below. These rows remain open until their own
real proof is recorded. Linear is the source of task ownership and coordination.

| ID | Task | Covers | Linear | Proof | Done |
| --- | --- | --- | --- | --- | --- |
| T-027 | Reconcile spec, plan, visual/component inventory and coordination | FR-001–022, NFR-001–004 | XNU-539 | Approved amendment; complete inventory and sanitised visual sources | [ ] |
| T-028 | Add failing regressions and mandatory real panel drill coverage | FR-001–022 | XNU-539 | Regression failure before correction; real drill report | [ ] |
| T-010 | Original redacted nginx request path | FR-009–010, AC-010.3, AC-015.1 | XNU-532 | Real nginx log and classification regression | [ ] |
| T-011 | Migration, 180-day retention and idempotent recovery | FR-002, FR-009, FR-019 | XNU-533 | SQLite, interrupted import/recovery and retained rows | [ ] |
| T-012 | Classifier, historical events and firewall protection | FR-010–011, FR-019 | XNU-532, XNU-533 | Browser/agent plus isolated firewall | [ ] |
| T-013 | Durable evidence lookups, interval and snapshot pagination | FR-009, FR-022 | XNU-533, XNU-535 | Equal-time/late-arrival pagination and deep-link drill | [ ] |
| T-014 | Shared side summary and full investigation | FR-022, NFR-002 | XNU-535, XNU-539 | Browser back/refresh/focus/mobile journey | [ ] |
| T-015 | Complete Access, blocked origins and country flags | FR-009–011, FR-020 | XNU-533, XNU-539 | All pages, no-HTTP block, IPv6 and accessible local flags | [ ] |
| T-016 | Identified per-CPU measurement, persistence and UI | FR-002–003, FR-018 | XNU-534 | Two-CPU browser/history/restart proof | [ ] |
| T-017 | Complete chart data, table and accessibility | FR-003, NFR-002 | XNU-538 | >200-point unequal-series table and keyboard/touch proof | [ ] |
| T-018 | Source freshness and hidden-log suspension/resumption | FR-001, FR-015, FR-017 | XNU-536, XNU-537 | Failed source and hidden-tab follower/cursor drill | [ ] |
| T-019 | Overview and Problems evidence destinations | FR-004, FR-012–013, FR-022 | XNU-535, XNU-539 | Two distinct services plus real query, request interval and failed-job source Problems links; identity/context, summary/full/back/refresh where applicable; `evidence/local-panel-problem-keyboard.json` | [x] |
| T-020 | Logs, trace and complete redacted export | FR-015, AC-015.1 | XNU-539 | Real source/context/search/download journey | [ ] |
| T-021 | PostgreSQL and Data recovery and durable detail | FR-006, FR-008, FR-022 | XNU-539 | Real Postgres/pg-view permissions and recovery drill | [ ] |
| T-022 | nginx drafts, confirmation and isolated rollback | FR-007, FR-022 | XNU-539 | Concurrent/invalid settings and actual isolated rollback | [ ] |
| T-023 | Deploy, Load and CI execution investigations | FR-014, FR-022, FR-021 | XNU-539 | Current/old execution, reconnect and exclusion drill | [ ] |
| T-024 | Security, accessibility and resource budget | NFR-001–004, AC-001.1–3 | XNU-539 | Ten screens; five pages; redacted traces and measured budget | [ ] |
| T-025 | Integrated journeys against actual services | FR-001–022 | XNU-539 | Mandatory panel e2e and real-provider evidence where applicable | [ ] |
| T-026 | Independent review, verified dev PR and records | FR-001–022 | XNU-539 | Latest-SHA review; one-provider three green gates; Linear/memory | [ ] |
| T-029 | Diagnose and reduce retained investigation first-page work without changing its budget | FR-001, FR-009, AC-009.2–3, NFR-001 | XNU-539, XNU-522 | Read-only real query/RPC/browser phases; regression before correction; unchanged <1000 ms action interval and <3% complete cgroup; fresh full panel gate | [ ] |
| T-030 | Diagnose and mitigate the observed mobile investigation Escape failure | FR-022, NFR-002 | XNU-539, XNU-522 | Real authenticated focal sequence; controlled regression RED before the top-dialog fix, focal/complete-panel GREEN; `evidence/local-panel-problem-keyboard.json`; final provider verification pending | [ ] |


### T-019 acceptance-proof completion — XNU-535, XNU-539

The current Linear task requires service, query, request and source destinations.
The existing service journey remains. Add actual producer-backed query and request
interval links plus an isolated installed job-template failure observed by the
real agent. Prove IDs, host/path/cause/[from,to), source/search/time and navigation
context; clean only the owned failed unit. No runtime, performance threshold,
retention, approval or synthetic Problem/ticket change is part of this task.
Source checks passed for the new helper and integration: focal ESLint exit 0,
strict TypeScript with ES2024/DOM exit 0, and diff check exit 0. Independent static
review found no open must-fix. T-019 was subsequently verified by the complete
fresh panel laboratory 70475 and
independent receipt/source review; see `evidence/local-panel-problem-keyboard.json`.
Final provider verification and integration remain T-026 and are not claimed by
the local receipt.

T-030 local proof is complete in that same fresh run: the unchanged natural
mobile assertion, controlled lost-focus Escape/Tab and real stacked Summary
ownership passed. The controlled defect is distinguished from the earlier
unattributed natural observation. Full canonical lint/types and the native
shared-UI check (3 tests, 15 assertions) also passed. Its final provider
verification remains open; no local receipt substitutes for T-026.

## The shared interface kit (XNU-547)

FR-023 was approved on 2026-12-29.

| ID | Task | Covers | Linear | Proof | Done |
| --- | --- | --- | --- | --- | --- |
| T-031 | Import the kit, with its styles, license, and packages | AC-023.6 | XNU-547 | `server-panel-kit.test.ts` | [x] |
| T-032 | Styles and page made by the setup, with no style that the policy refuses | AC-023.4 | XNU-547 | `server-panel-kit.test.ts`; panel drill | [x] |
| T-033 | Frame, shared parts, and ten screens with the kit | AC-023.1, AC-023.2 | XNU-547 | Panel drill at 1440 px and 390 px, with the accessibility check | [x] |
| T-034 | Complete panel drill and measured size | AC-023.3, AC-023.5 | XNU-547 | Panel drill | [x] |

T-034 closed on 2026-12-29 with the complete panel laboratory of CI/CD on `dev` at `6f028505` (run 52571537833): the ten
screens and every journey passed in one run, with five first screens of 545 to 642 ms (limit 1000 ms) and the agent at
2.626% of one CPU (limit 3%). The size of the page is 203 KB with gzip. The new panel has been in use on the server since
the same day, from `main` at `4b9fb5f8`.

## The panel as a finished product (XNU-551)

FR-024 to FR-031 were approved on 2026-12-29.

| ID | Task | Covers | Linear | Proof | Done |
| --- | --- | --- | --- | --- | --- |
| T-035 | Frame, layouts, addresses, search, and notices | FR-024, FR-026 | XNU-551 | Panel drill at 1440 × 900 and 390 px | [x] |
| T-036 | Actions without a code, with undo, cancel, and record | FR-027 | XNU-551 | `server-panel-product.test.ts`; panel drill with the real nftables and PM2 | [x] |
| T-037 | New measures of the agent | FR-025, FR-029 | XNU-551 | `server-panel-product.test.ts`, `server-panel-passing.test.ts` | [x] |
| T-038 | Visão geral, Servidor, and Problemas | FR-024 to FR-026 | XNU-551 | Panel drill | [x] |
| T-039 | Acessos, Firewall, and Logs | FR-026, FR-027, FR-029 | XNU-551 | Panel drill | [x] |
| T-040 | nginx, PostgreSQL, and Dados | FR-025, FR-028 | XNU-551 | Panel drill | [x] |
| T-041 | Deploy with live jobs, parts of the release, and versions | FR-031 | XNU-551 | `server-panel-deploy.test.ts`; panel drill; release drill | [ ] |
| T-042 | Carga e CI | FR-025, FR-028 | XNU-551 | Panel drill | [x] |
| T-043 | Laboratory with hot reload | FR-030 | XNU-551 | Setup drill: no file of `dev/` on the server | [x] |
| T-044 | Size, accessibility, and the complete laboratory of `dev` | NFR-001, NFR-002, AC-023.5 | XNU-551 | `server-panel-kit.test.ts`; panel drill | [x] |
| T-045 | Every link, button, filter, and period has an effect, and every filter is named and leaves | FR-032, FR-033 | XNU-560 | `server-panel-periods.test.ts`; panel drill | [x] |
| T-046 | The CPU measure does not depend on the clock of an idle arm64 laboratory | NFR-001 | XNU-585 | Panel drill, complete, on Apple Silicon | [x] |

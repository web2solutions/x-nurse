# Plan 039: Lake gap crawlers, finding judgment, and the lake console

- **Spec:** [spec.md](spec.md) (`Approved`)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Owner approved 039 on 2026-12-27 |
| II. Spec is source of truth | Pass | This plan adds no behavior beyond 039 |
| III. Testable requirements | Pass | Each AC has a Go test or a Playwright test |
| IV. Traceability | Pass | Tasks and tests name 039/FR and 039/AC |
| V. Explicit uncertainty | Pass | Spec section 11 has no open marker |
| VI. Health data is sensitive | Pass | Catalog only; customer zone refused |
| VII. Simplicity | Pass | SQLite is manager state only; lake evidence stays files |
| VIII. Decisions are recorded | Pass | 0066, 0067, 0068 |
| IX. Public artifacts stay neutral | Pass | Host lists stay in the environment |

## 2. Approach

x-extract already builds immutable lake runs and collects quoted pages in `cmd/lake`. Spec 039 adds three commands to the same binary: `crawl-gaps`, `judge`, and `console`. Each command is its own process. The console never calls the crawler. The existing `collect` stays.

The crawler reads a lake **export** directory (`foods.jsonl`, `food_aliases.jsonl`, `food_ingredient_scientific_names.jsonl`, `food_confirmations.jsonl`, `food_index_sources.jsonl`). It never opens Postgres. It writes `out/gaps/<run>/` with `findings.jsonl`, `gaps.jsonl`, `judgments.jsonl` after the judge, `manifest.json`, and `complete.json`. Directory name is the manifest digest, same rule as `verify`.

Search does not start from a caller-supplied quote. For each queued food the crawler:

1. Builds keys from `name`, `name_pt`, aliases, and scientific names.
2. Parses preparation from a comma in the English or Portuguese name (`White rice, boiled`). If the name has no comma, catalog preparation is empty.
3. Loads start URLs from `LAKE_GI_SEEDS`, a private file of HTTPS URLs and optional `search:` templates with `{q}`. Host names never enter the repository. Source search writes each crawl-safe URL it finds to the lake source list beside the lake root. Data search reads that list and does not add a host.
4. Fetches accepted hosts with the existing collector: HTTPS, robots, 2 s throttle, 15 s timeout, 2 MiB cap, no redirect, no form, no login path.
5. Discovers further public HTTPS URLs from page links, including hosts that are not yet accepted. A discovered host still needs robots allow, no login, no account. The finding stays pending. The host is not appended to `LAKE_PUBLIC_HOSTS`.
6. Extracts a glycemic number only when a span on the page contains the number and the food name. Rank comes from page class cues: a compiled table is `table`, one experimental paper is `study`, any other public page is `community`.
7. Continues after the first hit until the per-food page budget (12) or the run page budget (400) is spent.
8. Writes a gap when the food ends with no finding.

The judge reads a complete crawl run and writes `judgments.jsonl` into a new immutable judge run that copies the findings. Each row is a flag: `accept-candidate`, `flagged`, or `hold`. It never changes `state`. It never writes `approved` or `rejected`. A person still decides on the console.

The console is `lake console ROOT GUARD`. It serves a React single-page application from `apps/lake-console`, a JSON API, and a websocket on `127.0.0.1`. The React app uses `@x-nurse/ui` shadcn controls. Visible text is Portuguese. Each lake action is a named button beside the run, finding, food, export, collect request, or release already on the screen. The console also serves read-only catalog viewers: `GET /api/catalog` lists the loaded export families, complete build runs, and releases; family, silver, quality, gold, and seed routes return the real rows. The customer zone is refused. The lake files stay immutable. `LAKE_CONSOLE_UI` points at the built assets. `LAKE_CONSOLE_ADDR` may set the port; a non-loopback host is refused. `LAKE_CONSOLE_SECRET` is required in the process environment. Spec 045 issues the `HttpOnly` cookie on the loopback console without a typed secret. Writes carry a CSRF token. Approve and reject ask for confirmation. Reject refuses an empty reason. The console launches detached workers and returns at once. The crawler writes `findings.jsonl` as each finding is accepted, before `complete.json`. The console watches those files and `manager.sqlite`, and pushes a snapshot on the websocket.

Playwright lives in x-nurse `e2e/lake-console.spec.ts` and starts the built lake binary against a fixture lake. x-extract CI runs `go test`. Local proof runs Playwright. A later CI change can install the lake binary in the product workflow; this slice proves the pages locally and in Go HTTP tests that assert the same HTML.

x-nurse holds spec 039, plan, tasks, decision 0063, the README index, and the Playwright spec. `/alimentos` is unchanged.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `crawl-gaps`, finding writer, name guard | `TestCrawlWritesPendingFinding` AC-001.1; product DB untouched by construction AC-001.2 |
| FR-002 | per-food search loop, no early stop | `TestCrawlKeepsSecondSource` AC-002.1 |
| FR-003 | discovery fetch, robots/login/account gaps | `TestCrawlPendingNewHost`, `TestCrawlRobotsGap` AC-003.1–2 |
| FR-004 | `judge` writes flags only | `TestJudgeNoSpan`, `TestJudgeWrongPreparation`, `TestJudgeHold`, `TestJudgeDoesNotDecide` AC-004.1–4 |
| FR-005 | console POST approve/reject | Playwright + `TestConsoleRejectNeedsReason` AC-005.1–3 |
| FR-006 | queue order, identity, rank | `TestCrawlTableRank`, `TestCrawlCommunityRank`, `TestCrawlSkipsRetired` AC-006.1–3 |
| FR-007 | gap writer | `TestCrawlNoSourceGap` AC-007.1 |
| FR-008 | console routes | Playwright AC-008.1 |
| FR-009 | `evidence.jsonl` of approved findings | `TestEvidenceOnlyApproved` AC-009.1 |
| FR-010 | crawler/judge/console refuse `customer-zone` | `TestRefuseCustomerZone` AC-010.1 |
| FR-011 | `console` loopback | `TestConsoleLoopbackOnly` AC-011.1 |
| FR-012 | food page hides replace when confirmed | Playwright AC-012.1 |
| FR-013 | `collect` unchanged | existing collect tests AC-013.1 |
| FR-014 | complete manifest, quarantine, decided-id skip | `TestCrawlQuarantine`, `TestCrawlSkipsDecided` AC-014.1–2 |
| FR-015 | detached worker; live file read | `TestConsoleStartsDetachedCrawl`, `TestConsoleServesDuringCrawl`, `TestConsoleShowsLiveFinding` AC-015.1–3 |
| FR-016 | React SPA, shadcn controls, websocket snapshot | Playwright AC-016.1–3; `TestConsoleWebsocketPushes` |
| FR-017 | jobs API and evidence view | `TestConsoleJobsNeedConfirm`, Playwright AC-017.1–3 |
| FR-018 | `manager.sqlite` jobs and index | `TestManagerSQLiteJobs` AC-018.1–2 |
| FR-019 | worker gRPC on loopback; manager client | `TestWorkerGRPCLoopback`, `TestManagerStartsCrawlOverGRPC` AC-019.1–3 |
| FR-020 | Portuguese console; named actions on the visible lake object | Playwright AC-020.1–3 |
| FR-021 | Read-only catalog viewers for export, bronze, silver, quality, gold, and release seeds | `TestConsoleCatalogViewers` AC-021.1–6; Playwright AC-021.1–4, AC-021.6–7 |
| FR-022 | Panel starts and stops the glycemic-index crawler and shows live progress | Playwright AC-022.1–6; Go stop and progress tests |
| FR-023 | Every screen names the lake object and uses Portuguese a stakeholder can read | Playwright AC-023.1–6 |
| FR-024 | Panel and data charts, indicators, and named action buttons | Playwright AC-024.1–6 |
| FR-025 | Shared operator shell, page header, statistic cards, and panels | Playwright AC-025.1–3 |
| FR-026 | Crawler controls on every screen, families with rows first, catalog quality gaps listed, Portuguese food names | Playwright AC-026.1–4; Go snapshot catalog gaps |
| FR-027 | Local console shows search host and URL; web-search button; crawl run named as a crawl; named crawl gaps; run-kind buttons; live console refuses local-only seeds; catalog gaps name domain and record; family lists use a Name column | Playwright AC-027.1–10; Go snapshot and live-seed refusal |
| FR-028 | Source search adds crawl-safe sources that name a queued food; talk and other navigation paths stay off the list; a search redirect adds the landed page; data search reads only added sources; two named console buttons; empty source list refuses data search | Go source-search and data-search tests; Playwright AC-028.1 and AC-028.5 |
| FR-029 | Sources screen groups search sources and finding sources by host; host once with URL count; URLs visible under the host on the sources screen; panel shows host and count; findings queue stays one row per finding; snapshot JSON stays a flat list | Playwright AC-029.1–4; AC-027.1 and AC-028.5 |
| FR-030 | Compact strip on every signed-in screen; names source search, data search, or translation; progress indicators and bar; snapshot recounts findings and gaps from the working run | Playwright AC-030.1–3; Go snapshot crawl kind and recount |
| FR-031 | Page size 50, shown-of-total, search and filter on findings, foods, and sources | Playwright AC-031.1–3; bun list-page tests |
| FR-032 | Finding page span, URL, catalog GI, judge sentence; refuse GI outside 0–100; mark repeated translation; food findings table; previous and next | Playwright AC-032.1–4; Go approve refusal |
| FR-033 | Run complete flag; newest-first runs and crawl gaps; Portuguese gap reason; job history times and Portuguese error | Playwright AC-033.1–2; Go AC-033.3–4 |
| FR-034 | Evidence source and span; catalog record name; Portuguese record labels; seed array as table; back control; named release | Playwright AC-034.1–4; Go catalog name |
| FR-035 | Restore sentence on reload while the cookie is checked | Playwright AC-035.1 |
| FR-036 | Portuguese decision refusals | Go console tests AC-036.1 and AC-032.1 |
| FR-037 | Sources screen marks a URL that does not name a queued food | Playwright AC-037.1 |
| NFR-001 | tokens, labels, focus | Playwright |
| NFR-002 | bind check | `TestConsoleLoopbackOnly` |
| NFR-003 | `guard` on every write | `TestCrawlGuard` |
| NFR-004 | existing `main` limits | process already capped |
| NFR-005 | `httptest` fixtures | CI `go test` |
| NFR-006 | confirm + cookie session | Playwright + console tests |

## 4. Data model

Crawl run directory:

- `findings.jsonl` — one finding object per line
- `gaps.jsonl` — `{food_id, field, reason}`
- `manifest.json` — SHA-256 of each file
- `complete.json` — `{export, domain, started}`

Judge run directory: copy of findings plus `judgments.jsonl` `{finding_id, relevance, rank_ok, flag, reason}`. The flag is not a decision.

Decision directory: `decisions.jsonl` `{finding_id, state, operator, at, reason}` written by rename. Evidence file `evidence.jsonl` rebuilt from approved decisions.

Decided finding ids live in `ROOT/decisions/` so a later crawl can skip them.

Finding JSON uses opaque `source` keys (`gi-table-1`), never a host. `locator` is SHA-256 of the URL. The URL itself stays in a private sidecar `locators.json` mode 0600, outside public artifacts. The authenticated local console reads `locators.json` and shows the host and the URL. The panel and the sources screen group those rows by host. The snapshot still sends a flat list of `{host,url}`. It does not write the host into `findings.jsonl`. A live console refuses crawl when every seed is loopback or `LAKE_CRAWL_LOCAL=1`. Playwright keeps the local fixture and declares that mode in the spawn.

## 5. Interfaces and contracts

```
lake crawl-sources EXPORT ROOT GUARD
lake crawl-gaps EXPORT ROOT GUARD food-gi
lake judge RUN ROOT GUARD
lake console ROOT GUARD
```

Environment:

- `LAKE_PUBLIC_HOSTS` — accepted hosts, whitespace-separated
- `LAKE_GI_SEEDS` — path to private start URL list
- `LAKE_CONSOLE_SECRET` — local session secret
- `LAKE_CONSOLE_ADDR` — optional `127.0.0.1:port`, default `127.0.0.1:8741`
- `LAKE_CONSOLE_OPERATOR` — operator id stored on a decision, default `owner`

Console routes:

- `GET /` and other app paths — SPA shell
- `POST /api/session`
- `GET /api/snapshot`
- `GET /ws` — websocket snapshot stream
- `POST /api/findings/{id}/approve` `POST /api/findings/{id}/reject`
- `POST /api/jobs` — start a detached lake worker
- `GET /api/evidence`

The console launches a detached worker. The worker serves gRPC on loopback. The manager starts the job through that gRPC API. The console does not run the worker in the console process.

```
lake worker ROOT GUARD
```

## 6. Security and privacy

Loopback only. Session cookie `HttpOnly`, `SameSite=Strict`. CSRF on every POST. No customer zone. No product database credential. Name guard on findings, judgments, and decisions. Private locator sidecar is not served as a download. Guard file required, same as `collect`.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Live web in CI | Tests use `httptest`; `LAKE_GI_SEEDS` points at the fixture |
| Discovery opens the whole web | Per-food 12 pages, run 400 pages, HTTPS only, robots, no login |
| Host leak in JSONL | Public rows store locator hash and opaque key only |
| Console on all interfaces | Refuse any bind host other than `127.0.0.1` or `::1` |
| Playwright missing from x-extract CI | Go HTTP tests cover HTML contracts; Playwright proves the real browser locally in this slice |
| Spec 038 collision | Number 039; decision 0063 |
| origin/dev extract lake lacks later 034 fixes | Branch starts from origin/dev as required; crawler reads export JSONL, not silver |

## 8. Decisions

[0068](../../decisions/0068-lake-console-react-shadcn.md), [0067](../../decisions/0067-lake-manager-sqlite.md), [0066](../../decisions/0066-lake-console-control-plane.md), [0053](../../decisions/0053-catalog-data-lake.md).

## 9. Rollout

No product migration. No hosted deploy. Owner runs `lake crawl-gaps`, `lake judge`, `lake console` on the Mac. Product seed stays on the 19 committed glycemic rows until a later spec.

## 10. File list

x-extract:

- `cmd/lake/main.go` — new commands
- `cmd/lake/finding.go` — types, queue, identity, rank cues, run IO
- `cmd/lake/crawl.go` — gap crawl
- `cmd/lake/judge.go` — finding judge
- `cmd/lake/console.go` — HTTP console
- `cmd/lake/console/index.html` — fallback shell when the React build is absent
- `cmd/lake/ws.go` — websocket
- `cmd/lake/crawl_test.go` `judge_test.go` `console_test.go`
- `LAKE.md` — operator commands

x-nurse:

- `specs/features/039-lake-gap-crawlers/{spec,plan,tasks}.md`
- `specs/decisions/0063-lake-console-go-html.md`
- `specs/decisions/0064-lake-console-crawler-separate-processes.md`
- `specs/decisions/0065-lake-console-spa-websocket.md`
- `specs/README.md`
- `apps/lake-console/` — React SPA with `@x-nurse/ui`
- `e2e/lake-console.spec.ts`

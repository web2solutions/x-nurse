# Tasks 039: Lake gap crawlers, finding judgment, and the lake console

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write failing Go tests for crawl findings, second source, new host, robots, ranks, retired food, gaps, guard, customer zone, quarantine, decided skip | FR-001–003, 006, 007, 010, 014 / AC-001.1, 002.1, 003.1–2, 006.1–3, 007.1, 010.1, 014.1–2 | — | tests fail without crawler |
| T-002 | Implement `crawl-gaps` for `food-gi` | FR-001–003, 006, 007, 010, 013, 014 | T-001 | T-001 tests pass |
| T-003 | Write failing judge tests for span, preparation, hold, and no decision | FR-004 / AC-004.1–4 | T-002 | tests fail without judge |
| T-004 | Implement `judge` so it only flags and never approves or rejects | FR-004 | T-003 | T-003 tests pass |
| T-005 | Write failing console tests for loopback, reject reason, approve evidence | FR-005, 008, 009, 011, 012 / AC-005.1–3, 008.1, 009.1, 011.1, 012.1 | T-004 | tests fail without console |
| T-006 | Implement `console` HTML, session, decisions, evidence | FR-005, 008, 009, 011, 012, NFR-001–003, 006 | T-005 | T-005 tests pass |
| T-007 | Playwright drives panel, queue, approve, reject, confirmed food | FR-005, 008, 012, NFR-001, 006 / AC-005.1–3, 008.1, 012.1 | T-006 | `e2e/lake-console.spec.ts` |
| T-008 | Document commands in `LAKE.md`; keep `collect` | FR-013 / AC-013.1 | T-002 | collect tests still pass |
| T-009 | Owner correction: judge flags only; console shows the flag; finding stays pending | FR-004 / AC-004.1–4 | T-004 | judge tests and console flag label |
| T-010 | Split console and crawler into separate processes; console reads live findings | FR-011, FR-015 / AC-015.1–3 | T-006 | console stays up during crawl; live finding visible |
| T-011 | Replace HTML pages with a React SPA, shared shadcn controls, and a websocket snapshot stream | FR-016 / AC-016.1–3 | T-010 | Playwright SPA navigation, shared controls, and live finding |
| T-012 | Console manages lake jobs, evidence, and data changes | FR-017 / AC-017.1–3 | T-011 | jobs need confirm; evidence listed |
| T-013 | Lake Manager SQLite for jobs and console index; lake store stays files | FR-018 / AC-018.1–2 | T-012 | manager.sqlite exists; crawl job recorded |
| T-014 | Lake Manager talks to crawler and other workers through loopback gRPC | FR-019 / AC-019.1–3 | T-013 | worker refuses public bind; console starts crawl over gRPC |
| T-015 | Portuguese console; named actions on the visible run, finding, food, or export | FR-020 / AC-020.1–3 | T-011 | Playwright Portuguese navigation; no action menu |
| T-016 | Write failing Go tests for catalog viewers, empty family, and customer-zone refusal | FR-021 / AC-021.1–6 | T-015 | tests fail without viewer API |
| T-017 | Implement read-only catalog viewers on the Portuguese console | FR-021 / AC-021.1–7 | T-016 | Go tests and Playwright Dados screens |
| T-018 | Panel starts and stops the glycemic-index crawler and shows live progress in Portuguese | FR-022 / AC-022.1–6 | T-017 | Go stop and progress tests; Playwright panel |
| T-019 | Every console screen names the lake object and uses Portuguese a stakeholder can read | FR-023 / AC-023.1–6 | T-018 | Playwright readable screens |
| T-020 | Panel and data charts, indicators, and named action buttons | FR-024 / AC-024.1–6 | T-019 | Playwright charts and indicators |
| T-021 | Console uses the shared operator shell, page header, statistic cards, and panels | FR-025 / AC-025.1–3 | T-020 | Playwright operator shell |
| T-022 | Every screen shows crawler control; data lists families with rows first, catalog quality gaps, and Portuguese food names | FR-026 / AC-026.1–4 | T-021 | Playwright and Go snapshot catalog gaps |
| T-023 | Write failing tests for web-search button, source URL, crawl run kind, named crawl gaps, live local-seed refusal, domain catalog gaps, and Name column | FR-027 / AC-027.1–10 | T-022 | tests fail without the console and crawler changes |
| T-024 | Implement FR-027 on the crawler, snapshot, and Portuguese console | FR-027 | T-023 | T-023 tests pass |
| T-025 | Write failing tests for source search, data search, empty source list, added-source listing, and the two console buttons | FR-028 / AC-028.1–8 | T-024 | tests fail without the two crawler functions |
| T-026 | Implement source search, data search, and the two Portuguese console buttons | FR-028 | T-025 | T-025 tests pass; Playwright panel and sources |
| T-027 | Write failing tests for host grouping, visible URLs, finding-source rows, and a URL that arrives later | FR-029 / AC-029.1–4, AC-027.1, AC-028.5 | T-026 | tests fail without grouping |
| T-028 | Group search sources and finding sources by host on the panel and the sources screen | FR-029 | T-027 | T-027 tests pass; Playwright panel and sources |
| T-029 | Write failing tests for the compact strip, named working function, progress recount, list paging, GI refusal, catalog names, restore sentence, and non-food source mark | FR-030–037 / AC-030.1–037.1, AC-027.1, AC-028.5, AC-029.1–4 | T-028 | tests fail without the amendment |
| T-030 | Implement the enterprise console mitigations on the snapshot, the decision API, the catalog viewers, and the React screens | FR-026, FR-027, FR-029–037 | T-029 | T-029 tests pass; live browser proof |
| T-031 | Runs list and crawl-gap list show the newest crawl first; gap reasons stay Portuguese | FR-033 / AC-033.3–4 | T-030 | Go snapshot test |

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
- [x] T-019
- [x] T-020
- [x] T-021
- [x] T-022
- [x] T-023
- [x] T-024
- [x] T-025
- [x] T-026
- [x] T-027
- [x] T-028
- [x] T-029
- [x] T-030
- [ ] T-031

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

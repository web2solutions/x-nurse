# Tasks 039: Static public site and read cache

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | `ReadCache` and `RedisCacheStore` (XNU-498) | FR-006, FR-008 / AC-006.1, AC-006.2, AC-007.2, AC-008.1 | — | Unit tests; a real Redis |
| T-002 | `ContentEvents`, and the group of every content write (XNU-498) | FR-007 / AC-007.1, AC-007.3 | T-001 | Test over every route |
| T-003 | Search index as a file; lists filtered in the browser (XNU-499) | FR-005 / AC-005.1 | — | Present browser suites |
| T-004 | `StaticPages` and its events (XNU-499) | FR-001, FR-002, FR-004 / AC-001.1, AC-001.2, AC-001.3, AC-002.1, AC-002.3, AC-004.1, AC-004.2 | T-002, T-003 | Unit; browser suite |
| T-005 | Screen Site of the backoffice (XNU-499) | FR-003 / AC-003.1 | T-004 | Browser suite |
| T-006 | Redis, nginx, release, and panel (035) | FR-001, FR-002 / AC-002.2, NFR-001 | T-004 | Setup, release, and panel drills |
| T-006.1 | Slow statements of the catalog and of the foods: a guide is opened once for each row (XNU-497) | NFR-001 | T-001 | Store tests; `EXPLAIN` before and after: 294 ms to 50 ms over 503 products |
| T-007 | Stress test before and after | NFR-001 | T-006 | Numbers in this file |

## Findings

| Finding | Mitigation |
| --- | --- |
| A page made inside the call that forgets the tags showed the former content (AC-002.1) | Two calls, `{ tags }` and then `{ changed }`; `e2e/site-cache/static-pages.spec.ts` publishes and reads the page |
| A site that was told to stop went on with its run over every page, so a return took 37 s and not 30 (035/NFR-002) | A stop leaves the run and ends only the pages that somebody waits for; the next start makes every page |
| The comparison tray kept its choice in the storage of the tab, against 005/FR-024 | It lives on its page and on the entry of the history, which the Back button brings back; another page starts empty |
| Next also wrote each cached read into the release, which is read-only for the site (035/FR-016): 21,170 errors in four hours hid any other one in the log | `isrFlushToDisk: false` keeps those reads in memory only; `apps/site/src/next-config.test.ts` and the release drill, which fails on such an error |

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

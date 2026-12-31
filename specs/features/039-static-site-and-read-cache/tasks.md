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

- [x] T-008 — Deliver the owner-approved no-script filter exception (FR-001, FR-005, AC-005.2; 023/AC-002.11, 005/AC-029.8). Verify shared selection rendering, narrow nginx bypass, no-store headers, and Playwright native forms.

- [x] T-009 — Register the public diets read in the shared nutrition group, with API
  cache/invalidation and site-tag regression tests (FR-006, FR-007, AC-008.1; XNU-445).

PR 351 verification (2026-12-28): 121 focused tests across 14 files passed;
production Playwright passed all 28 food, peptide and language cases against the
real API and isolated PostgreSQL. After the final locale ordering correction,
the rebuilt production English food browser case passed again. Real nginx
syntax and generated-file/native-POST routing checks passed. A fresh PostgreSQL
database applied the final migration sequence and passed the 28-case suite in
49.9 seconds. The latest-head
independent review and CI remain the merge gates.

- [x] XNU-522 maintenance of FR-001 / AC-001.1 / AC-001.3: prove the current
  peptide opening and its lazy published readings work from generated files in
  both languages, including search, table, reload, Back and publication changes.
  Use the real production UI/API/PostgreSQL/Redis suite; preserve every baseline
  title, native filter exception boundary and complete gate.

Validation: 27 focused tests passed, including the initially failing page-list
and dotted-locale cases. The complete real production site-cache suite passed
all five cases (1.4m), retaining missing[] and proving JSON reads in both
languages, republication and archive cleanup. An actual nginx configuration
smoke served both language files as application/json with no-store and noindex,
returned 404 for a missing file without an upstream, and passed nginx -t. These
are local proofs; same-SHA CI remains required.

- [x] XNU-522 integration with PR 350: make explicit operator sign-in fixture
  independent of a renewal cookie left by page.request setup; retain the actual
  renewal acceptance and rerun all five production cache cases.

After these fixture corrections, all five combined production site-cache cases
passed (1.4m), including the stopped-program PT/EN JSON proof, cache permissions,
the missed-write time bound and two instances with OwnSite from PR 359. Runtime
renewal and every existing acceptance assertion remain unchanged. This is local
proof; the final PR 350 correction and provider gate are still pending.

## XNU-571: no site process for visitors

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-010 | Comparison in the browser, and its shell files | AC-001.2; 005/FR-007 | — | Unit; browser suite against the real API and PostgreSQL |
| T-011 | Remove the no-script filter path | 023/AC-002.11 withdrawn | — | Unit; browser suite |
| T-012 | `404.html` for each language | FR-001 | — | Unit |
| T-013 | nginx answers every address without the site process | FR-001 / AC-001.1, AC-001.3 | T-010, T-012 | Unit of the maps; nginx drill; browser suite with the program stopped |
| T-014 | Socket activation and end when idle | FR-002 / AC-002.1, AC-002.5 | T-013 | Unit; browser suite of publication; setup drill |
| T-015 | Release reuses unchanged pages | FR-002 / AC-002.2, AC-002.4 | T-014 | Unit of the fingerprint; release drill with two versions |
| T-016 | Panel, and memory before and after | 035/FR-016 | T-014 | Panel drill; numbers in this file |

T-016 also takes what T-013 left in the panel: the upstream `xnurse_site` and its two settings no longer serve
anything and leave, and the limits of `/v1/` in `x-coach.app.conf` follow the API settings of the panel.

- [x] T-010, T-011, T-012 — Proved by `e2e/static-comparison.spec.ts` and the food, peptide, language, list and
  session suites against the production build of the site, the real API and PostgreSQL (68 local cases; CI remains
  the gate).

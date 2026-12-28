# Tasks 032: Language English and Portuguese

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-28

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Account language preference: store, API, unknown value reads as `pt` | FR-002, NFR-003 | — | API test |
| T-002 | Customer locale provider, shell selector, formatters, `html lang` | FR-001, FR-003, FR-008 | T-001 | Playwright AC-001.1 to AC-003.2, AC-008.1 |
| T-003 | Move customer and professional fixed copy into `en`/`pt` tables | FR-003, FR-007 | T-002 | Playwright AC-007.1, AC-015.1 of 033 |
| T-004 | Site `/en` and `/pt` routes, header switch, first visit, hreflang | FR-004, FR-005, FR-006 | — | Playwright AC-004.1 to AC-006.1 |
| T-005 | Playwright: selector, reload, sign-in restore, site switch | NFR-001, NFR-002 | T-002, T-004 | `e2e/language.spec.ts` |
| T-006 | Correct the reconstitution guide filesystem/public path round trip and retain canonical, alternate and sitemap proof (XNU-522) | FR-004, FR-006, AC-006.1 | T-004 | Mapper regression plus `e2e/public-layout-v3-w7.spec.ts` against the real site |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006 — CI run 52381126087 exposed the runtime mapper typo after the independent browser helper was corrected. The regression failed before the fix; the mapper suite now passes 3 tests/13 assertions. A production Next build and both real-site layout cases pass (7.3 s) on isolated Postgres, including both language guide responses, canonical/alternate links and the sitemap. Complete same-SHA CI remains the PR merge gate.

  Run 52384623801 passed every browser shard, checks and ZAP, but the aggregate
  correctly refused the renamed guide case because 024/AC-001.1 pins original
  test identities. The original title is restored with the stronger assertions
  retained; requirement IDs stay in the adjacent comment. No baseline case is
  removed or redefined. Unfiltered discovery retains all 539 required baseline
  cases among 780 discovered cases before the next complete same-SHA run.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

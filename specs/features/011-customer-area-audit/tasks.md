# Tasks 011: Customer area audit and demo data density

- **Spec:** [spec.md](spec.md) — **Plan:** [plan.md](plan.md)
- **Created:** 2026-12-12
- **Last updated:** 2026-12-28 (XNU-223 evidence reconciliation)

The specification is Implementing. The tables describe required work, not a claim
that every row is complete. Portuguese screen assertions follow the account-language
rule of 032/FR-001–003. Demo count and production exceptions follow 006/FR-023 and
035/FR-004. XNU-223 retains the unproved criteria below.

| ID | Task | Requirements | Verification |
| --- | --- | --- | --- |
| T-001 | `apps/web/src/format.ts` pt-BR formatters; apply to nutrition pages, measurements, weight line | FR-002, AC-002.1 | unit test + e2e |
| T-002 | `apps/web/src/nutrients.ts` label/unit map; diary disclosure, non-zero-only detail | FR-001, AC-001.1 | e2e `customer-area-audit.spec.ts` |
| T-003 | Bottom navigation: Hoje, Agenda, Treinos, Nutrição | FR-003, AC-003.1 | e2e mobile viewport |
| T-004 | Agenda and Estoque tables: horizontal scroll inside the page at 375 px | FR-004, AC-004.1 | e2e mobile viewport |
| T-005 | Estimate placeholders in Portuguese | FR-005, AC-005.1 | e2e |
| T-006 | Inventory row: no stray underscore without subcategory | FR-006, AC-006.1 | e2e |
| T-007 | Seed: schedules with dose/time for stocked items | FR-007 | seed test |
| T-008 | Seed: usage history, low item, archived item | FR-007 | seed test |
| T-009 | Seed: 90 days of weight, 8 measurement days, 30 diary days | FR-007, AC-007.1 | seed test |
| T-010 | Seed: 12 completed sessions with sets; follows, reactions, comments | FR-007, AC-007.1 | seed test |
| T-011 | Seed: group name + dependent member; writing entries | FR-007 | seed test |
| T-012 | Seed: two published catalog programs | FR-008, AC-008.1 | seed test |
| T-013 | `e2e/customer-area-audit.spec.ts` | NFR-003, AC-001.1–AC-006.1 | Playwright run |
| T-014 | Re-audit (pass 2): full screenshot sweep over the new seed; fix what it finds | all | audit report in the PR |
| T-015 | Suites green: `bun run test`, typecheck, lint | all | local run |

## Pass 2 findings (screenshot sweep over the seeded demo account)

| ID | Task | Requirements | Verification |
| --- | --- | --- | --- |
| T-016 | Medidas gained a measurement-history section (member's own export, last 8 days) | AC-007.1 | sweep pass 3 |
| T-017 | Treinos › Histórico renders the session day as day/month/year | FR-002 | sweep pass 3 |
| T-018 | Colegas de treino masks the raw account ids (`Seguidor ····8046`, full id on the tooltip) | FR-009 adjacent | sweep pass 3 |
| T-019 | `GET /v1/app/posts` scoped to the requester: the sweep showed every account's texts on Blogs and Aparência | privacy finding, pass 2 | `coach-routes.test.ts` outsider assertion |
| T-020 | Seed backfills the planned consumption on items an older seed stocked untouched | FR-007 | seed test + Hoje low-stock alert |

## Evidence and remaining acceptance

| Tasks / criteria | Evidence in the current source | Remaining verification under XNU-223 |
| --- | --- | --- |
| T-001–T-006, T-013; 011/AC-001.1–AC-006.1 | `e2e/customer-area-audit.spec.ts` drives the diary disclosure, Portuguese rate/date formatting, mobile navigation, estimate copy, inventory row and viewport with real API/database records | Retain same-commit CI proof when these screens change; this file does not run the demo seed |
| T-007–T-011, T-020; 011/FR-007 | `tools/seed/src/usage-demo.test.ts` exercises the seed with PGlite and checks aggregate weight, measurement, diary, session, social, writing and group counts plus a second-run result | Keep partial: prove each customer's required dose times, low-stock threshold, histories and sets, and the freshly seeded history/ranking/measurement screens of 011/AC-007.1; aggregate counts are insufficient |
| T-012; 011/FR-008, 011/AC-008.1 | The same seed integration test counts four `demo-seed` programs | Keep partial: prove at least two published catalog programs appear on the freshly seeded Treinos screen |
| T-014, T-016–T-018 | The pass-2 table records findings and intended corrections | Keep open until the linked PR records the full re-audit evidence; the table is not a passing browser report |
| T-019; 011/FR-010, 011/AC-009.1 | `apps/api/src/coach-routes.test.ts` contains the outsider/requester API regression | Keep partial until two real accounts prove writing isolation through the screen, API and database |
| T-015; 011/NFR-003 | Quality commands remain `bun run test`, `bun run typecheck` and `bun run lint` | Passing tooling or seed integration tests do not replace the outstanding browser acceptance above |

### Bounds of the original screen criteria

The current diary test deliberately checks that secondary nutrient labels are absent
from the entry row and that zero-valued details remain absent after opening it. That
is narrower than the original wording of 011/AC-001.1 about a complete list. The empty
state is a sentence rather than the em dash in spec section 10. Keep that wording/
implementation reconciliation open under XNU-223; do not claim the original criterion
fully verified from the test name alone. Likewise, the audit suite is not a complete
formatting or authorization audit of every customer route. The accessibility requirement
011/FR-009 still needs a dedicated acceptance mapping and proof; the legacy identifier
011/AC-009.1 belongs to requester-only writing (011/FR-010) and is not renumbered here.

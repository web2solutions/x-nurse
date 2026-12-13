# Tasks 011: Customer area audit and demo data density

- **Spec:** [spec.md](spec.md) — **Plan:** [plan.md](plan.md)
- **Created:** 2026-12-12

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

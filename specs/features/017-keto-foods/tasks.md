# Tasks 017: Ketogenic foods in the catalog

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Commit the batch and the provenance built from SR Legacy, with the gate applied and no invented number | FR-001–FR-008 | — | `keto batch file` passes |
| T-002 | Migration inserts published nutrients and measures for the batch | FR-006, FR-009 | T-001 | `keto import` sees fiber from the published table |
| T-003 | Seed reads the sibling file after the committed catalog | FR-009 | T-001 | Seed test still passes and the second import does not erase a published value |
| T-004 | Re-import keeps a published value and a value an operator confirmed from the food's own row. The 2026-12-18 proof. The 2026-12-25 AC-009.1 rule that a confirmed nearest-row copy is cleared is T-006 | FR-009, AC-009.1 | T-002 | `keto import` passes; 015 catalog-corrections test still passes |
| T-005 | Playwright imports Limão and Truta, then the member sheet and diary show the published carbohydrate and fiber. The 2026-12-18 proof. The 2026-12-25 AC-009.1 rule that a confirmed nearest-row copy is cleared is T-006 | Scenario 1, AC-009.1, NFR-002 | T-003 | `e2e/nutrition-keto-foods.spec.ts` passes on the real screen, API, and Postgres |
| T-006 | Nearest-row values leave the working catalog. Look up the food's own row in another published table, including when a listed row does not publish carbohydrate or fiber. With no own row, the field stays empty. A food whose carbohydrate or fiber is empty does not enter the batch. A later migration clears only already-stored nearest-row copies and keeps an own-row value, including an operator-confirmed own-row value. After that clear, FR-003 is applied again. A stored batch food whose carbohydrate or fiber is empty, or whose rewritten values fail FR-003, leaves the batch. If that stored food survived an exact-twin collapse of 008/FR-011, the batch source id leaves the batch. The surviving food stays only when it still holds another source id that itself remains. A source id that is itself leaving does not keep the surviving food. If every remaining source id is leaving, the surviving food leaves. A meal already saved from a removed food still opens | FR-003, FR-005, FR-006, FR-009, AC-003.1, AC-005.1, AC-005.2, AC-006.1, AC-007.1, AC-009.1, 008/FR-011 | — | batch-file test and Playwright on the real screen, API, and Postgres in CI |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006 — `e2e/nutrition-keto-foods.spec.ts` covers removal of both ineligible identifiers from one food, the saved meal and the next import. See also the upgrade scenarios in `keto-foods.test.ts`.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
- [x] Owner approved the 2026-12-25 amendment. Track implementation and acceptance under XNU-358. Local Playwright used the real API and PostgreSQL. Keep the amendment open until integrated CI passes.

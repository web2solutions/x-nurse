# Tasks: Public home, catalog and utility presentation

- **Spec:** [005 public website](../../../specs/features/005-public-site/spec.md), [009 interface experience](../../../specs/features/009-interface-experience/spec.md)
- **Plan:** [plan.md](plan.md)
- **Linear:** XNU-53 (public route lane), coordinated with XNU-52/XNU-45
- **Last updated:** 2026-12-09

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Add real browser assertions for home search, catalog filter/count, utility recovery and 390/1024/1440 route snapshots | 005/AC-001.1, 005/AC-002.1–002.4, 005/FR-015, 005/FR-022, 009/AC-012.1 | — | Playwright against real site/API/Postgres; fails before visual slice |
| T-002 | Implement public X-Coach header/footer and responsive route composition without changing globals/layout owner files | 005/FR-001, 005/FR-015, 009/FR-001–003 | T-001 | Focus/keyboard and route tests pass |
| T-003 | Implement richer home hero, search, categories, explanatory process art and real published product/card states | 005/FR-001–002, 005/AC-001.1, 009/FR-009 | T-001 | Real home/catalog tests and image/text alternatives pass |
| T-004 | Implement catalog card/filter/count composition and no-result/empty recovery without fake metrics | 005/FR-002, 005/AC-002.1–002.4, 009/FR-012 | T-001 | Populated and isolated-empty Playwright flows pass |
| T-005 | Polish terms, privacy, not-found and coming-soon utility layouts while preserving content/status semantics | 005/FR-015, 005/FR-022, 009/FR-008, 009/FR-012 | T-001 | Utility route Playwright proof at all required widths |
| T-006 | Run focused real browser proof, accessibility checks and 200% zoom review; record evidence | 005/NFR-002–005, 009/NFR-001–003 | T-002–T-005 | Green focused tests and evidence manifest |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005
- [ ] T-006

## Done when

- [ ] Every changed route retains its approved action and real API state.
- [ ] Home/catalog/utility Playwright proof passes at 390/1024/1440 against real API/Postgres.
- [ ] No fake metrics, fixtures, ownership disclosure or runtime storage added.
- [ ] Review and CI green before integration.

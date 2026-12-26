# Tasks 032: Language English and Portuguese

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Account language preference: store, API, unknown value reads as `pt` | FR-002, NFR-003 | — | API test |
| T-002 | Customer locale provider, shell selector, formatters, `html lang` | FR-001, FR-003, FR-008 | T-001 | Playwright AC-001.1 to AC-003.2, AC-008.1 |
| T-003 | Move customer and professional fixed copy into `en`/`pt` tables | FR-003, FR-007 | T-002 | Playwright AC-007.1, AC-015.1 of 033 |
| T-004 | Site `/en` and `/pt` routes, header switch, first visit, hreflang | FR-004, FR-005, FR-006 | — | Playwright AC-004.1 to AC-006.1 |
| T-005 | Playwright: selector, reload, sign-in restore, site switch | NFR-001, NFR-002 | T-002, T-004 | `e2e/language.spec.ts` |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

# Tasks 021: Food explorer, harm control, and professional attendance

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-19

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Unit test: grain filter keeps rankings inside Grãos | FR-001, AC-001.1 | — | food list test fails without the filter |
| T-002 | Food list controls, group-scoped rankings, current count | FR-001, FR-002 | T-001 | unit and Playwright |
| T-003 | Glycemic filter absent without published values; card shows a published value | FR-003 | T-002 | unit and Playwright |
| T-004 | Diet marks only from published membership | FR-004 | T-002 | unit |
| T-005 | Hero fit and one-row desktop header | FR-005, AC-005.1 | — | Playwright |
| T-006 | Rename public supplies surfaces and redirect former addresses | FR-006 | — | Playwright |
| T-007 | Harm-control list from post-cycle mark, ancillary mark, and marked stacks | FR-007 | T-006 | unit and Playwright |
| T-008 | Collateral page invents no mitigation and no post-cycle link | FR-008, FR-009 | T-007 | unit |
| T-009 | Scientific name field, Serenoa repens only with a source, unnamed community label | FR-010, FR-011, FR-012 | — | unit |
| T-010 | Remove the fixed notice and keep dose ranges from becoming a personal dose | FR-013, AC-013.1 | — | Playwright |
| T-011 | Professional attendance with dual consent; harm-control page stays open without it | FR-014, FR-015 | — | unit and Playwright |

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

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

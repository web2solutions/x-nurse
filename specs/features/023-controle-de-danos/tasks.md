# Tasks 023: Food explorer, harm control, and professional attendance

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-24

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Unit test: grain filter keeps rankings inside Grãos | FR-001, AC-001.1 | — | food list test fails without the filter |
| T-002 | Food list controls, group-scoped rankings, current count | FR-001, FR-002, AC-001.2, AC-002.1 | T-001 | unit and Playwright |
| T-003 | Glycemic filter absent without published values; card shows a published value | FR-003, AC-003.1, AC-003.2, NFR-003 | T-002 | unit and Playwright |
| T-004 | Diet marks only from published membership | FR-004, AC-004.1 | T-002 | unit |
| T-005 | Hero fit and one-row desktop header | FR-005, AC-005.1 | — | Playwright |
| T-006 | Rename public supplies surfaces and redirect former addresses | FR-006, AC-006.1, AC-006.2 | — | Playwright |
| T-007 | Harm-control list from post-cycle mark, ancillary mark, and marked stacks | FR-007, AC-007.1, AC-007.2 | T-006 | unit and Playwright. The 2026-12-24 amendment replaces this list with supplies only; T-018 covers the new rule. |
| T-008 | Collateral page invents no mitigation and no post-cycle link | FR-008, FR-009, AC-008.1, AC-009.1 | T-007 | unit |
| T-009 | Scientific name field, Serenoa repens only with a source, unnamed community label | FR-010, FR-011, FR-012, AC-010.1, AC-011.1, AC-012.1 | — | unit |
| T-010 | Remove the fixed notice and keep dose ranges from becoming a personal dose | FR-013, AC-013.1 | — | Playwright |
| T-011 | Professional attendance with dual consent; harm-control page stays open without it | FR-014, FR-015, AC-014.1, AC-014.3, AC-014.4, AC-015.1, NFR-001, NFR-002 | — | unit and Playwright |
| T-012 | Patient deletes a stored recording; professional delete is refused; account deletion removes it | FR-015, AC-015.2, NFR-001 | T-011 | unit and Playwright |
| T-013 | Operator starts an identity-check session and a test session | FR-014, AC-014.5, AC-014.6 | T-011 | unit and Playwright |
| T-014 | Prepared food stores ingredient scientific names only when a source named them | FR-011, AC-011.2 | T-009 | unit and Playwright |
| T-015 | Supplement-name seed leaves an operator-owned or operator-edited product unchanged | FR-011 | T-009 | seed-to-page acceptance |
| T-016 | Rollback of operator attendance refuses before any drop, or completes when no operator row exists (XNU-282) | FR-015, 002/NFR-008 | T-013 | `approved-023-rollback.test.ts` |
| T-017 | Remaining food strip shows each name in full and pages a cut with more than six foods | FR-002, AC-002.2 | T-002 | Playwright |
| T-018 | Harm-control list holds published supplies, and each peptide or supplement that a record or a source ties to a collateral; a marked steroid and a SARM are absent; a steroid collateral stays on the steroid sheet; the collateral section follows the class filter and is absent when empty | FR-007, FR-008, AC-007.1, AC-007.2, AC-007.3, AC-008.2, AC-008.3 | — | Playwright in `e2e/*.spec.ts` on the real screen, API, and Postgres in CI |
| T-019 | Seed publishes pharmacopoeia items as supplements only. Public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap omit them by the leftover food row's stored `sourceId` in `food_source_ids.source_id`. An upgraded database that already holds the earlier dual import follows the same exclusion. Diary meals already saved stay. Diary search `/v1/app/nutrition/foods` omits that leftover row. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it. Ordinary nutrient rows stay. The supplement remains listed after a second seed. The exclusion does not use the pharmacopoeia `identifier` stored on the supplement, does not filter the whole Suplementos category, and does not match by name | FR-001, FR-012, AC-001.3, AC-012.2, AC-012.3 | — | seed test on PGlite from a clean install and from the earlier dual import; Playwright on `/alimentos`, the leftover food address, the sitemap, `/suplementos`, and diary search `/v1/app/nutrition/foods` |
| T-020 | Serenoa repens stays a supplement and is absent from the public food list | FR-010, AC-010.1, AC-010.2 | — | seed test and Playwright |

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
- [x] T-021 — Collaterals with evidence, paths, limits, and care; reading from the compound in use (FR-016, FR-017, AC-008.5, AC-016.1 to AC-017.3, decision 0047, XNU-329). Verified by `e2e/harm-control-signals.spec.ts` and `e2e/guide-seed/harm-collaterals.spec.ts`.
- [x] T-022 — Sourced product facts (FR-018, AC-018.1, decision 0047, XNU-329). Verified by `e2e/guide-seed/harm-collaterals.spec.ts`.
- [x] T-023 — Places of the body and published classes as stored records, without class rules in the site (FR-019, AC-019.1 to AC-019.3, decision 0047, XNU-329). Verified by `collateral-seed.test.ts`, `compound-scenes.test.ts`, and `e2e/harm-control-signals.spec.ts`.
- [x] T-024 — Where and how each collateral acts, in men and in women, as sourced records, shown on the body (FR-022, AC-022.1 to AC-022.3, decision 0047, XNU-329). Verified by `collateral-seed.test.ts`, `harm-map.test.ts`, `e2e/harm-control-signals.spec.ts`, and `e2e/guide-seed/harm-collaterals.spec.ts`.
- [x] T-025 — A point for each sex, the look of outer effects, and both shown on the right body (FR-019, FR-022, FR-023, AC-022.4, AC-023.1, decisions 0043 and 0047, XNU-329). Verified by `collateral-seed.test.ts`, `harm-map.test.ts`, and `e2e/harm-control-signals.spec.ts`.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
- [x] Owner approved the 2026-12-24 amendment. Product implementation is on the pull request to `dev`.

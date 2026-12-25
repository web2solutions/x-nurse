# Plan 023: Food explorer, harm control, and professional attendance

- **Spec:** [spec.md](spec.md) (Approved; the owner approved the amendment of 2026-12-24)
- **Status:** Approved
- **Author:** Grok for Eduardo Almeida
- **Last updated:** 2026-12-24

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the amendment of 2026-12-24. Product implementation is on the pull request to `dev`. |
| II. Spec is source of truth | Pass | Behavior below follows spec 023 |
| III. Testable requirements | Pass | Each FR has an acceptance criterion |
| IV. Traceability | Pass | Tasks name FR and AC |
| V. Explicit uncertainty | Pass | The owner answered section 11 on 2026-12-21 |
| VI. Health data is sensitive | Pass | Recordings stay sealed. The patient may delete a recording kept while the account exists. |
| VII. Simplicity | Pass | Existing catalog flags and food list are extended |
| VIII. Decisions are recorded | Pass | No new architecture decision beyond this plan |
| IX. Public artifacts stay neutral | Pass | Community sources stay unnamed |

## 2. Approach

The food list keeps its current query and adds group-scoped rankings, searchable
controls, and cards that show a glycemic value or a diet mark only when the public
record has one. The owner approved the 2026-12-24 amendment. Product implementation is on the pull request to `dev`. The seed stops
importing pharmacopoeia items as foods and keeps publishing them as supplements.
A database that already holds the earlier dual import excludes those earlier food
rows by the leftover food row's stored `sourceId` in `food_source_ids.source_id`.
That key is not the pharmacopoeia `identifier` stored on the supplement. The public food list, rankings, search,
title count, home food count, public food page, and nutrition sitemap omit them.
The exclusion does not drop the whole Suplementos category and does not match by
name. Diary meals already saved stay.
Diary search `/v1/app/nutrition/foods` omits that leftover row. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it.
Ordinary nutrient rows stay. A second seed leaves each supplement listed. The
supplies routes redirect to the harm-control address. The harm-control
list crosses the catalogs (FR-007): each item stays on its own sheet. Steroid and SARM stay on their own
lists; a collateral of those types stays on that type's sheet. The page opens on a body
with one signal for each class group (005/FR-028), the signal filters both the list and the
collaterals, and the collateral section is absent when nothing is published. Scientific names
and community citations are stored fields. Serenoa is stored as a supplement, not
as a food. The attendance screen signals through the API and carries media between
the two browsers. Recording waits for both consents.

Later verification follows spec 024 and decision 0039: local Bun tests on PGlite,
Playwright on the real screen and API, CI on real Postgres with the four browser
slices, and the 99% coverage gate on CI. A new Playwright case belongs in
`e2e/*.spec.ts` unless it is an isolated catalog suite.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Food query, rankings, search, list title, home count, public food page, and sitemap; pharmacopoeia items excluded by the leftover food row's stored `sourceId` in `food_source_ids.source_id` | Unit and Playwright |
| FR-002 | Searchable group and diet controls; remaining strip shows full names and pages | Playwright |
| FR-003 | Glycemic filter hidden without published values | Unit and Playwright |
| FR-004 | Food card diet marks | Unit |
| FR-005 | Hero fit and one-row header | Playwright |
| FR-006 | Public labels and redirect | Playwright |
| FR-007 | One list of supplies, and of peptides, supplements, and plants that a record or a source ties to a collateral (`harm-items.ts`) | Unit and Playwright |
| FR-008 | Reading by collateral without invented mitigation; the published effects of a sheet stay on it; the section follows the filter and is absent when empty | Unit and Playwright |
| FR-016 | `uso` filter: `harmOf` keeps the collaterals of the compound and drops what a limit leaves out | Unit and Playwright |
| FR-017 | `collaterals`, `collateral_evidence`, `collateral_paths`; read by `/v1/public/collaterals` | Unit and Playwright |
| FR-023 | `collateral_effects.look`; `atlas-person.ts` draws it on the body with skin | Unit and Playwright |
| FR-019 | `body_places`, `body_place_points` (one point for each sex), `product_classes`, `collaterals.place`; read by `/v1/public/collaterals`; the points are written by `tools/anatomy` into `seed/body-places.json` | Unit and Playwright |
| FR-022 | `collateral_effects`; read by `/v1/public/collaterals`; `effectsIn` and `pointsOf` in `harm-map.ts`; `SignalBoard` and `CollateralGroups` | Unit and Playwright |
| FR-018 | `product_facts`; read by `/v1/public/product-facts` | Unit and Playwright |
| FR-009 | No invented post-cycle link | Unit |
| FR-010 | Serenoa repens as a supplement only, with a source | Seed test and Playwright |
| FR-011 | Scientific name field, ingredient names from a source, unnamed community label | Unit and Playwright |
| FR-012 | Pharmacopoeia item as supplement only; upgraded database and second seed; identifier stored; monograph not copied; public page does not link | Seed test and Playwright |
| FR-013 | Notice removed; dose range stays a range | Playwright |
| FR-014 | Spec 021 attendance, operator identity-check and test sessions, ungated harm-control page | Playwright |
| FR-015 | Dual consent before recording; patient may delete a stored recording | Unit and Playwright |

## 4. Data model

- Food: optional scientific name, scientific-name source, glycemic index, glycemic source.
- Prepared food: scientific names of ingredients a source named. The dish itself stays unnamed.
- Supplement and other products: optional scientific name and source.
- Stack: boolean control-stack mark, default false.
- Harm-control context: item slug, collateral label, cycle compound slugs, complaint, sex.
- Attendance: professional or operator, patient member, both consents, sealed recording. An operator session names the purpose identity check or test.

## 5. Interfaces and contracts

- Public food summary may include glycemic index and diet slugs when present.
- Public harm-control list returns published supplies, and each peptide or supplement that a
  stored context or public evidence ties to a collateral.
- Public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap omit pharmacopoeia supplements by the leftover food row's stored `sourceId` in `food_source_ids.source_id`.
- Former `/insumos` and `/guia/insumos` redirect.
- Attendance signaling stays on the API. Media stays between the two browsers.

## 6. Security and privacy

Attendance consent and recordings follow the sealed health-field store. A professional
session cannot read a patient record before the release. Public pages return no source
key and no community source name.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Invented glycemic values | Store a glucose-scale value only when a published table states it for that food. The owner accepts a copyrighted source and will credit it later. The public page shows the value and not the source. |
| Invented scientific names | Store a name only when USDA, FoodOn with NCBI Taxonomy, NCBI, or PubChem states it |
| Copied pharmacopoeia text | Store name, identifier, and source only |
| Pharmacopoeia item still listed as food | Seed writes the item as a supplement only. An upgraded database excludes the earlier food row by the leftover food row's stored `sourceId` in `food_source_ids.source_id`. Playwright checks list, rankings, search, title count, home count, public food page, sitemap, and `/suplementos`, including after a second seed. |
| Exclusion drops ordinary nutrient rows | Match the leftover food row's stored `sourceId` in `food_source_ids.source_id` only. Do not match the pharmacopoeia `identifier` stored on the supplement, the whole Suplementos category, or the name. |
| Marked steroid still listed on Controle de danos | `harm-items.ts` never lists a steroid or a SARM; Playwright checks the list and the steroid list |
| A sentence says more than its source | One sentence per source, the kind of source and class scope in view, the link beside it; a health professional reviews the Portuguese text before launch (default: the text stays as descriptive, never as advice or dose) |
| An item is offered where it does not act | `limit` evidence removes it from the path for that compound |
| Attendance blocking urgent reading | Harm-control page opens without the call |
| Recording without consent | Both consents required before capture starts |

## 8. Decisions

None beyond this plan. The owner approved the spec on 2026-12-21.

## 9. Rollout

The owner approved the amendment on 2026-12-24. The pull request to `dev` carries the code. No hosted seed of invented rows. Rollback is the revert of that pull request.

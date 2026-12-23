# Plan 023: Food explorer, harm control, and professional attendance

- **Spec:** [spec.md](spec.md) (Done; the owner approved the spec on 2026-12-21)
- **Status:** Approved
- **Author:** Grok for Eduardo Almeida
- **Last updated:** 2026-12-22

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec approved by the owner on 2026-12-21 |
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
record has one. The supplies routes redirect to the harm-control address. The list
reads published products and keeps those with a post-cycle mark, an ancillary mark,
or a marked control stack. Scientific names and community citations are stored fields.
The attendance screen signals through the API and carries media between the two
browsers. Recording waits for both consents.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Food query, rankings, list title | Unit and Playwright |
| FR-002 | Searchable group and diet controls; remaining strip shows full names and pages | Playwright |
| FR-003 | Glycemic filter hidden without published values | Unit and Playwright |
| FR-004 | Food card diet marks | Unit |
| FR-005 | Hero fit and one-row header | Playwright |
| FR-006 | Public labels and redirect | Playwright |
| FR-007 | Harm-control list from stored marks | Unit and Playwright |
| FR-008 | Collateral reading without invented mitigation | Unit |
| FR-009 | No invented post-cycle link | Unit |
| FR-010 | Serenoa repens record only with a source | Seed test |
| FR-011 | Scientific name field, ingredient names from a source, unnamed community label | Unit and Playwright |
| FR-012 | Source identifier stored, monograph not copied | Seed test |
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
- Public harm-control list returns mixed product types.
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
| Attendance blocking urgent reading | Harm-control page opens without the call |
| Recording without consent | Both consents required before capture starts |

## 8. Decisions

None beyond this plan. The owner approved the spec on 2026-12-21.

## 9. Rollout

Draft pull request to `dev`. No hosted seed of invented rows. Rollback is the revert of that pull request.

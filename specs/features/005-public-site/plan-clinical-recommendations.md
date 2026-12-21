# Plan 005: Clinical recommendations

- **Spec:** [spec.md](spec.md) (FR-026 approved 2026-12-19)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-20

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved FR-026 as written. |
| II. Spec is source of truth | Pass | A recommendation is shown only with its stored scientific publication. |
| III. Testable requirements | Pass | AC-026.1 to AC-026.6 have an automated proof. |
| IV. Traceability | Pass | Tasks and the pull request name FR-026. |
| V. Explicit uncertainty | Pass | No open question remains. |
| VI. Health data is sensitive | Pass | The text reports what a study found. It is not a dose for the visitor. |
| VII. Simplicity | Pass | One table, the existing citation rows, and the existing publish refusal. |
| VIII. Decisions are recorded | Pass | No new architecture decision. |
| IX. Public artifacts stay neutral | Pass | The public read returns the publication fields and never a commercial source name. |

## 2. Approach

A recommendation belongs to one product or one guide article. It stores the Portuguese and
English text, the studied population, and the kind of evidence, and it points at one
`product_citations` row. The citation qualifies only when it is a scientific publication
with title, journal, year, and public identifier.

Publishing refuses while any recommendation lacks that link. The refusal names
`recommendation.publication`. The public pages show the recommendation with the citation
fields. The calculator page is not written from the recommendation.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-026 / AC-026.1 | Public product and article reads | e2e reads the citation fields |
| AC-026.2 | Public payload has no source name beyond the publication | e2e |
| AC-026.3 | Product page keeps the former notice absent | e2e |
| AC-026.4 | Catalog and article publish | e2e publish refusal names the missing link |
| AC-026.5 | Population and evidence kind on the page | e2e |
| AC-026.6 | Calculator fields stay empty | e2e |

## 4. Data model

`guide_recommendations` stores the owner, the texts, and `citation_id`.

## 5. Interfaces and contracts

Operator routes save a recommendation. Public routes return only recommendations whose
owner is published and whose citation still qualifies.

## 6. Security and privacy

Operator writes require `catalog:write`. The public role reads only published owners.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A community report is linked as a publication | The domain accepts only a scientific citation with the four publication fields. |
| A recommendation is published without a link | Publish refuses and names `recommendation.publication`. |
| The recommendation prefills a calculator | The public pages do not write calculator fields, and the e2e opens the calculator. |

## 8. Decisions

None.

## 9. Rollout

The migration creates the table. Existing products publish as they do today when they have
no recommendation.

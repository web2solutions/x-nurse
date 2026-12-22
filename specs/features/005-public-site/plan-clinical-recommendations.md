# Plan 005: Clinical recommendations

- **Spec:** [spec.md](spec.md) (FR-026 approved 2026-12-19)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-21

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
`recommendation.publication`. The operator can remove a recommendation, so a draft without
a publication does not block publish forever. The public pages show the recommendation with
the citation fields and the public link of the identifier. The calculator page is not
written from the recommendation.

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

`guide_recommendations` stores the working copy: the owner, the texts, and `citation_id`.
Each publish writes `guide_recommendation_sets` and `guide_recommendation_publications`
for that owner version, including the citation fields shown with the recommendation.
The public role reads only that published set. Restore copies the chosen version's set
back into the working copy; the public set changes only after the next publish.

## 5. Interfaces and contracts

Operator routes save and remove a recommendation. Public routes return the recommendation
set captured with the owner's current publication, and only while that owner is published.

## 6. Security and privacy

Operator writes require `catalog:write`. The public role cannot read the working copy.
It reads a published recommendation set only while its owner is published.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A community report is linked as a publication | The domain accepts only a scientific citation with the four publication fields. |
| A recommendation is published without a link | Publish refuses and names `recommendation.publication`. |
| An unlinked draft blocks publish with no way out | The operator removes that recommendation, and publish then proceeds. |
| A later draft or a restore changes the public page early | Publish captures the validated set under the owner lock. The public role reads that set. Restore copies the set into the working copy and waits for republish. A concurrent unlinked draft waits on the same lock; a publish that cannot capture the set drops that publication row. |
| The recommendation prefills a calculator | The public pages do not write calculator fields, and the e2e opens the calculator. |
| The browser suite hits the 30 minute CI cap | The main end-to-end step allows 40 minutes, so the suite can finish. |

## 8. Decisions

None.

## 9. Rollout

The migration creates the table. Existing products publish as they do today when they have
no recommendation.

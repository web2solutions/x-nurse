# Tasks 005: Clinical recommendations

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan-clinical-recommendations.md](plan-clinical-recommendations.md)
- **Last updated:** 2026-12-21

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-056 | Domain tests of a recommendation and its publication link | FR-026 | — | `guide-recommendation.test.ts` |
| T-057 | Store, publish refusal, and public read | FR-026 / AC-026.4 | T-056 | API and publish tests |
| T-058 | Product page, article page, and backoffice forms | AC-026.1 / AC-026.5 | T-057 | Screens show the citation fields |
| T-059 | Playwright proof of AC-026.1 to AC-026.6 | AC-026.1–AC-026.6 | T-058 | `e2e/clinical-recommendations.spec.ts` |
| T-060 | Remove a recommendation so a missing publication can stop blocking publish | AC-026.4 | T-057 | Flow test and `e2e/clinical-recommendations.spec.ts` |
| T-061 | Capture, restore, and publish one recommendation set with its owner | FR-026 | T-057 | `recommendation-flow.test.ts` |
| T-062 | Show the stored English recommendation in the English backoffice | FR-026 | T-058 | `e2e/clinical-recommendations.spec.ts` |
| T-063 | Keep a concurrent unlinked draft off the published recommendation set | FR-026 | T-061 | `e2e/clinical-recommendations.spec.ts` |

## Progress

- [x] T-056
- [x] T-057
- [x] T-058
- [x] T-059
- [x] T-060
- [x] T-061
- [x] T-062
- [x] T-063

## Done when

- [x] Every FR/NFR in the plan is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Traceability records the publication link and the removal that lifts a stuck refusal

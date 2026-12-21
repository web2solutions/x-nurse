# Tasks 005: Clinical recommendations

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan-clinical-recommendations.md](plan-clinical-recommendations.md)
- **Last updated:** 2026-12-20

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-053 | Domain tests of a recommendation and its publication link | FR-026 | — | `guide-recommendation.test.ts` |
| T-054 | Store, publish refusal, and public read | FR-026 / AC-026.4 | T-053 | API and publish tests |
| T-055 | Product page, article page, and backoffice forms | AC-026.1 / AC-026.5 | T-054 | Screens show the citation fields |
| T-056 | Playwright proof of AC-026.1 to AC-026.6 | AC-026.1–AC-026.6 | T-055 | `e2e/clinical-recommendations.spec.ts` |

## Progress

- [x] T-053
- [x] T-054
- [x] T-055
- [x] T-056

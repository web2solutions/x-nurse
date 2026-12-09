# Public illustration and interaction wave

Scope: 009/FR-003, FR-008, FR-009, FR-012; 005/FR-011. Linear XNU-103. Owner requested richer illustrations and interactions per public route.

| Route | Added interaction or illustration | Data basis |
| --- | --- | --- |
| Home | Four-tab feature explorer with keyboard controls and contextual process diagrams | Explanatory content; no member records |
| Peptides and supplements | Expandable distribution by category; click a category to filter | Actual published product counts |
| Product pages | Section anchors to description, evidence, calculation and related products | Sections only when their content exists |
| Calculators | Live concentration diagram, syringe scale, formula disclosure, invalid-input state | User-entered values, local arithmetic |
| Food | Plate illustration, gram bars, review-label disclosure | Existing API-labeled values per 100 g |
| Exercises | Responsive training illustration | Generic equipment illustration, not exercise instruction |
| Programs | Day disclosures, numbered exercises, day/exercise/set counts | Returned program structure |
| Terms and privacy | Section index and document illustration | Complete existing legal text |
| Coming soon and 404 | Existing illustrations and recovery navigation retained | No invented availability |

## Browser evidence

Images in `evidence/` were captured from the running production build against the actual local API and Postgres. Food/program examples are pre-existing test records in that database; they are verification data, not launch content. No database writes were made by the read-only review.

`public-route-interactions.spec.ts` passed 5 tests, including existing food/exercise/program records, keyboard tabs, local arithmetic, invalid input, legal anchors and 390px checks across eight public paths. `playwright.public-review.config.ts` uses already-running services and never starts the old shared-database seeding harness.

Runtime product-detail and populated category-map proof still needs a published catalog in an isolated environment. The current API returns no published products; neither the artwork nor this report claims that the full peptide guide has been delivered. Data consistency remains assigned to another agent.

Build and TypeScript pass. Root lint excludes site TSX; XNU-136 tracks the missing gate. Modified test/config files have a dedicated ESLint check. Screenshots and the current preview are for owner review, not a claim of final visual approval.

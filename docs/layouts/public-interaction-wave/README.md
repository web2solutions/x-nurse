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

The original read-only review used already-running services through `playwright.public-review.config.ts`. Its food/program screenshots show pre-existing verification records, not launch content. That review made no database writes.

The integrated regression run uses the production site build, the real API and the isolated Postgres database `xnurse_e2e_1801`. All 35 selected public tests passed. `public-route-interactions.spec.ts` covers keyboard tabs, arithmetic, invalid input, legal anchors, font loading and 390px layouts without creating records.

`public-populated-visual.spec.ts` covers the published category map and product detail with records created and published through the real editor API, checks their persisted lifecycle in Postgres, and archives them afterward. It also creates food/exercise/program verification records in the isolated database and checks zero versus absent values and program day disclosures. The suite refuses the shared development database. Images named `catalog-published-*` and `product-published-*` come from this populated run. All these records are test data, not imported X-Synth products or launch content.

Build, root and site TypeScript, and repository-wide lint passed. XNU-136 includes site TSX in the lint gate and site TypeScript in the pre-push hook. The full unit suite passed: 198 files, 678 tests, 99% line coverage. The optional `E2E_SITE_PRODUCTION=1` runs either Playwright harness against the prebuilt site with the same real API and isolated Postgres; this avoids a cold development compiler timeout on a busy machine.

The runtime retains the current published catalog contract. The full peptide-guide prototype remains separately documented under `guide-approval-v2`; these screenshots do not claim that its entire molecular explorer and clinical guide are already in production. Data consistency remains assigned to another agent. Screenshots and this report are review evidence, not a new claim of owner approval.

Additional integration checks passed: both empty-catalog tests on `xnurse_e2e_1802`, and both populated visual tests repeated on `xnurse_e2e_1803` to capture the final screenshots at scroll position zero. The empty-catalog config ran through `pnpm e2e -c playwright.empty-catalog.config.ts` with `E2E_SUITE=empty-catalog`; the local wrapper created and migrated that separate database without modifying the shared development catalog.

All 30 commits from the prior design branch were replayed on current `dev`. `git range-diff` accounts for every original commit: changed patches preserve the newer empty-catalog contract, lint configuration and the existing ADRs 0013 and 0014. The molecular ADR is now 0015; previous screenshots, source assets, DSIP data, internal-page references and audits remain versioned. The prototype projection uses the supplied SDF coordinates without artificial depth displacement.

The subsequent rebase includes PR #58 on `dev`: published product citations and exercise video availability remain intact. The video component currently reports file metadata or its absence; it is not a playback feature. Final integration results are recorded on PR #75 and in ai-memory after the exact-head checks complete.

The owner also requested every earlier Codex change in `dev`. The audit found local commit `4fe1a68` (XNU-97) had not landed. Its decorative sign-in artwork and authentication regression checks are restored alongside the current code, without changing authentication. The calculator now rejects non-finite or underflowed derived values, and the mobile menu exposes its expanded state and controlled navigation. Their regressions run with the public and authentication real-stack suites.

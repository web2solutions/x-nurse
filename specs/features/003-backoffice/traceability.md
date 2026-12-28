# Traceability 003: Backoffice

- **Spec:** [spec.md](spec.md)
- **Tasks:** [tasks.md](tasks.md)
- **Compiled:** 2026-12-16 (XNU-15), against `origin/main` at 696563ea
- **Updated:** 2026-12-26 (XNU-229, XNU-357, XNU-360), integrated verification on `origin/dev` at 75b54530.

This map distinguishes domain checks from acceptance tests on the running product.
Levels: **unit** (in-process), **integration** (real Postgres engine, PGlite locally,
PostgreSQL with row-level security in CI), **e2e** (Playwright: real screen, real API,
real Postgres).

Spot-checked on 2026-12-16 in this worktree: `apps/backoffice/src/resend.test.ts` passes
and the repository-wide `bun run typecheck` is green — the resend typecheck failure that
blocked XNU-15 is resolved on current main. T-019's browser gate is recorded in
[browser-review.md](browser-review.md): the two latest desktop Chrome releases
(158.0.8127.107 and 157.0.8103.78) both rendered the backoffice shell; Firefox, Safari,
and Edge stay in NFR-003 after the MVP per the owner's 2026-12-03 decision.

## Acceptance criteria

| AC | Test | Level | Status |
| --- | --- | --- | --- |
| AC-001.1 | `e2e/operator-boundaries.spec.ts` (a confirmed customer has a working session, cannot use it on `/v1/admin/me` and cannot sign in on the separate noindex operator page). `apps/backoffice/src/origin.test.ts` › "denies a customer session and stays off the customer domain"; `packages/adapters/src/operator-auth-flow.test.ts` › "rejects wrong passwords, unknown and disabled operators, and expired tickets" (a customer account is an unknown operator) | unit, integration, e2e | Covered |
| AC-002.1 | `e2e/operator-session.spec.ts` (catalog editor, password only, idle expiry). `packages/adapters/src/operator-auth-flow.test.ts` (003/FR-002, AC-002.1..AC-002.4: a catalog editor signs in without a second factor); `packages/adapters/src/operator-auth-flow.test.ts` › "keeps a session alive while used, ends it after 30 idle minutes, and signs out" | integration, e2e | Covered |
| AC-002.2 | `e2e/catalog-provenance.spec.ts` (support must enroll before reaching the operator shell or opening a product). `packages/adapters/src/operator-auth-flow.test.ts` › "enrolls a super admin, then accepts each code once, and audits every outcome"; `e2e/operator-auth.spec.ts` (enrollment before any other screen) | integration, e2e | Covered |
| AC-002.3 | `e2e/operator-session.spec.ts` (XNU-143: idle does not renew itself, real activity renews, the server ends an expired session); `packages/adapters/src/operator-auth-flow.test.ts` (30 idle minutes) | integration, e2e | Covered |
| AC-002.4 | `packages/adapters/src/operator-auth-flow.test.ts` (each code accepted once); `e2e/operator-auth.spec.ts` (a reused code is refused) | integration, e2e | Covered |
| AC-003.1 | `e2e/operator-areas.spec.ts` covers the 19 area routes for each of the four roles. XNU-359 also verifies context and stack permissions and audit decisions. `e2e/catalog-provenance.spec.ts` (catalog editor denied the account menu, guarded URL and direct API). `e2e/catalog-publish.spec.ts` › "an affiliate finance operator is denied the catalog, and the API audits the attempt"; `packages/adapters/src/catalog-flow.test.ts` › "denies a wrong role before reading, and audits every attempt" | integration, e2e | Covered |
| AC-004.1 | `packages/adapters/src/operator-admin-flow.test.ts` › "the single super admin cannot remove their own role or be deactivated" (database trigger); `apps/api/src/api-routes.test.ts` (003/FR-004, AC-004.1); `e2e/operators.spec.ts` | integration, e2e | Covered |
| AC-006.1 | `e2e/catalog-versions.spec.ts` checks that the form names and focuses the missing type, cannot publish, and the API returns 400 with `type` for an invalid draft. All six valid types persist. `packages/domain/src/catalog-publication.test.ts` verifies the publication rule names `type` even if the texts are complete. The API and database keep the field mandatory, so no invalid persisted draft was fabricated. | unit, e2e | Covered at the earliest reachable boundary and at the publication rule |
| AC-006.2 (half-life) | `e2e/catalog-versions.spec.ts` checks the public value before and after the edit and after restoration, and the exact before and after values in the editor's Postgres audit events. `e2e/catalog-provenance.spec.ts` imports a published seed with no versions, checks the live API and page after a draft save and a failed audit, then verifies version 1 and the exact audit delta after retry. It also clears an imported half-life, verifies the chart stays interactive until publication without hydration errors, and then checks the API and page no longer show the old value or chart while the private source survives. `packages/adapters/src/catalog-flow.test.ts` checks household and public reads, draft permissions, cleared and unchanged values, refusals, concurrent edits and stale activation. `packages/adapters/src/postgres-product-provenance-store.test.ts` checks that confirming a changed half-life does not publish it. | integration, e2e | Covered |
| AC-006.2 (shelf life days; duplicate ID in the spec) | `packages/domain/src/catalog-publication.test.ts` › "names missing shelf-life days when the text has no days"; `apps/api/src/api-routes.test.ts`; `e2e/catalog-provenance.spec.ts` › "publishing a product with shelf-life text and no days is refused" | unit, integration, e2e | Covered. The spec still lists this ID twice; both meanings stay until the owner renumbers. |
| AC-007.1 | `packages/domain/src/catalog-publication.test.ts` › "names the missing language of a guide section written in one language only"; `packages/adapters/src/catalog-flow.test.ts` (003/FR-007, XNU-155); `e2e/guide-editor.spec.ts` | unit, integration, e2e | Covered |
| AC-008.1 | `e2e/catalog-provenance.spec.ts` creates stock, archives the product through a separate editor session, reloads the stored item and checks the new-item list against a second active product. | e2e | Covered |
| AC-009.1 | `packages/adapters/src/catalog-flow.test.ts` › "003/FR-009, AC-009.1 (XNU-171): publish versions, history lists snapshots, and restore copies a version back as a draft"; `apps/api/src/api-routes.test.ts`; `e2e/catalog-versions.spec.ts` | integration, e2e | Covered |
| AC-010.1 | `packages/adapters/src/editorial-flow.test.ts` › "shows scheduled news only when its time arrives"; `e2e/editorial.spec.ts` (XNU-173: the stored state flips without a job; XNU-300: a scheduled revision stays pending while its previous version is public, in both files) | integration, e2e | Covered |
| AC-010.2 | `packages/adapters/src/editorial-flow.test.ts` › "keeps a withdrawn version private when a later one is scheduled"; `e2e/editorial.spec.ts` (XNU-323) | integration, e2e | Covered |
| AC-011.1 | `packages/adapters/src/backoffice-account-search.test.ts` (literal wildcard, account isolation, group count and identifier search). `packages/adapters/src/health-reveal-flow.test.ts` (the list is masked); `e2e/health-reveal.spec.ts` (linked name search with no health value in the response). `e2e/backoffice-real-reads.spec.ts` (no health value in the first payload) | integration, e2e | Covered |
| AC-012.1 | `packages/adapters/src/health-reveal-flow.test.ts` › "lists masked items, reveals one with a justification, and masks it after expiry"; `e2e/health-reveal.spec.ts` | integration, e2e | Covered |
| AC-013.1 | `packages/adapters/src/deletion-request-flow.test.ts`; `e2e/deletion-requests.spec.ts` (XNU-67, XNU-153: the account leaves the search and the audit keeps who asked and why) | integration, e2e | Covered |
| AC-015.1 | `packages/adapters/src/feedback-flow.test.ts` › "a customer sends, support resolves with a note, and both are saved"; `e2e/feedback.spec.ts` | integration, e2e | Covered |
| AC-017.1 | `packages/adapters/src/affiliate-flow.test.ts` › "lists the balance and decides commissions and payouts with their required fields"; `e2e/affiliates.spec.ts` (no reason, no rejection) | integration, e2e | Covered |
| AC-018.1 | `packages/adapters/src/audit-query-flow.test.ts`; `apps/api/src/api-routes.test.ts` (003/FR-018, AC-018.1); `e2e/audit.spec.ts` | integration, e2e | Covered |
| AC-019.1 | `packages/adapters/src/operations-flow.test.ts` › "reads stale runs as failed and records a re-run with its result"; `e2e/operations.spec.ts` | integration, e2e | Covered |
| AC-021.1 | `e2e/backoffice-real-reads.spec.ts` › "support searches a real account and the dashboard shows aggregates only" (no name, e-mail, or health datum) | e2e | Covered |
| AC-022.1 | `apps/backoffice/src/confirm.test.ts` › "proceeds only when the typed value equals the target"; `e2e/deletion-requests.spec.ts` (completion refuses a different or padded e-mail and an incorrect member name). `e2e/catalog-provenance.spec.ts` checks the archive target, cancellation and reopening. `e2e/categories.spec.ts` checks cancel, one request per decision and retry after a refusal. `e2e/comparison-pairs.spec.ts` checks an exact pair name | unit, e2e | Covered |
| AC-023.1 | `e2e/operator-areas.spec.ts` checks the heading and an independent fixed label in each of 19 areas, switching from Portuguese to English and back. `e2e/catalog-provenance.spec.ts` (product origin and both conflict labels in both languages). `e2e/backoffice-language.spec.ts` (XNU-67: the operator switches the backoffice to English and back, including the invitation form and errors). `e2e/categories.spec.ts` covers the English confirmation and refusal flow | e2e | Covered |
| AC-025.1 | `packages/adapters/src/editorial-flow.test.ts` › "refuses a glossary draft without definitions, then versions and restores it"; `e2e/editorial.spec.ts` | integration, e2e | Covered |
| AC-026.1 | `packages/adapters/src/editorial-flow.test.ts` › "names the missing Portuguese body of an article"; `e2e/editorial.spec.ts` | integration, e2e | Covered |
| AC-027.1 | `packages/adapters/src/content-categories-flow.test.ts` › "creates, renames, and refuses to delete a category in use"; `e2e/categories.spec.ts` | integration, e2e | Covered |
| AC-028.1 | `packages/adapters/src/comparison-pairs-flow.test.ts` › "refuses a seventh pair, a repeat, a draft product, and the same product"; `e2e/comparison-pairs.spec.ts` | integration, e2e | Covered |
| AC-029.1 | `packages/adapters/src/site-refresh-flow.test.ts`; `e2e/site-refresh.spec.ts` (XNU-156: pending after the timeout, success on the retry sweep) | integration, e2e | Covered |
| AC-030.1 | `e2e/catalog-provenance.spec.ts` › "the catalog lists import runs for a catalog editor"; imported origin and date on the product, editor access and support refusal for import runs | e2e | Covered |
| AC-031.1 | `e2e/catalog-provenance.spec.ts` › "the editor sees both contributing values and a later confirm keeps the choice"; both source classes and opaque keys on the matching rows; catalog open-issues list; distinct half-life only when one value names plasma and tissue; a semicolon inside one half-life note stays agreement; CID and publication fields; snapshot and guide contributions stay on separate source keys; `apps/api/src/api-routes.test.ts`; `packages/domain/src/field-consistency.test.ts`; `packages/adapters/src/peptide-guide-seed.test.ts` | e2e, integration, unit | Covered |
| AC-031.2 | `packages/adapters/src/postgres-catalog-snapshot-store.test.ts` › "records an import run and keeps a confirmed field on the next import"; conflict hold and unchanged provenance rewrite; `packages/adapters/src/peptide-guide-seed.test.ts` › "keeps a confirmed peptide value when the guide seed runs again"; `e2e/catalog-provenance.spec.ts` (after the third import, the original and latest alternatives both remain visible as not chosen) | integration, e2e | Covered |
| AC-031.3 | `e2e/catalog-provenance.spec.ts` › "a catalog editor cannot open a member account search from the provenance screen" (same editor token gets 200 for provenance, 401 for member sessions, training history, diary and measurements, and 403 for accounts. Support can open the product but gets 403 for provenance, issues and import runs). `packages/application/src/backoffice-food-editor.test.ts` AC-016.2; `packages/application/src/backoffice-training.test.ts` AC-013.3; `packages/domain/src/diary-access.test.ts` AC-016.2 | e2e, unit | Covered |
| AC-033.1 | `e2e/operator-auth.spec.ts` reloads a signed-in operator and stays on the dashboard | e2e | Covered |
| AC-033.2 | `apps/api/src/api-routes.test.ts` sets an HttpOnly renewal cookie and returns the access token in the body; the backoffice keeps that token in memory | integration | Covered |
| AC-033.3 | `packages/adapters/src/operator-auth-flow.test.ts` refuses renewal after 30 idle minutes | integration | Covered |
| AC-033.4 | `apps/api/src/api-routes.test.ts` clears the renewal cookie on sign-out and refuses the next renewal | integration | Covered |
| AC-033.5 | `e2e/operator-auth.spec.ts` still requires second-factor enrollment before the dashboard | e2e | Covered |

## Decision boundaries (XNU-229, XNU-360)

| Area | Decision before writing | Verification |
| --- | --- | --- |
| Catalog, categories, editorial and legal | Confirm the draft or publication separately. Removing a category, recommendation, pair or published product requires its exact target. | `catalog-versions`, `categories`, `editorial`, `clinical-recommendations`, `comparison-pairs`, `catalog-provenance`, `legal-acceptance`, `group-products` |
| Support | Distinguish feedback transitions from notes, reveal from its duration setting, and consent from a decision to record. Deletion completion still requires the exact name or address. | `feedback`, `health-reveal`, `session-023-approved`, `deletion-requests`, `office-desk.test.ts`, `office-workflows.test.ts` |
| Access and professional review | Confirm invitation, resend, activation and role changes. Type the email for deactivation, revocation, refusal, suspension or a second-factor reset. | `operators`, `nutrition-professional`, `office-operations.test.ts` |
| Food and training | Confirm edit, value, estimate and launch changes. Type the name to retire an item. | `nutrition-operator`, `nutrition-glycemic-index`, `training-programs`, `training-public`, `office-workflows.test.ts` |
| Operations, finance and harm control | Confirm jobs, rates, affiliate amounts, the stack mark and context entry. | `operations`, `exchange-rate`, `affiliate-side`, `affiliates`, `harm-control-admin` |

Test names without an extension refer to `e2e/<name>.spec.ts`. The office tests
exercise the isolated API. Authentication, automatic session activity, read
audits, and the signaling messages of a confirmed call are not separate edits.
A request to start a deletion never completes it.

## Integrated verification

On 2026-12-26 UTC, the following Chromium checks ran against the Bun API and
an isolated PostgreSQL database on `75b54530`, with one worker and zero retries.

- T-103 and T-106. All 34 cases in `operator-areas`, `backoffice-language`,
  `categories`, `deletion-requests`, `catalog-provenance` and `comparison-pairs`
  passed in 1.8 minutes. Exact-target checks include padded input, cancellation,
  retry after rejection and reopening the dialog.
- T-103. After strengthening `operator-areas`, all four role cases passed again
  in 52.2 seconds. Super admin verifies a translated label in each area and
  the disappearance of the previous label, even when the heading is identical.
  These are repeated cases, not four additional workflows. XNU-349 owns the
  wider localization work.
- T-121. The [checks job](https://github.com/web2solutions/x-nurse/actions/runs/51967394415/job/160677936162)
  produced the merged `coverage-report`. Applying `CoveragePolicy` and `LcovReport`
  to that inventory gave 8,367 of 8,437 lines (99.17%) in the two backoffice
  apps, including 7,730 of 7,800 (99.10%) in the web app and 637 of 637 in
  the other app. Global coverage was 101,053 of 102,016.

Both AC-006.2 rows retain their distinct meanings until the owner renumbers
them. The full suite on the proposed revision remains a merge gate.

Integrated local proof on 2026-12-26 UTC. The production site, Bun API,
Mailpit and isolated PostgreSQL passed all nine targeted Chromium cases
without retries (51.8 s). This includes the publication history reload and
the two competing confirmations of a single enrollment ticket. Only one
enrollment returned 200. An authenticated denial logged an opaque principal.
Removal for a role with an optional factor required fresh authentication and
revoked the other session. The full suite and coverage still gate integration.

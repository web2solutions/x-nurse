# Tasks 009: Interface experience across product surfaces

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

Linear is the task source of truth. These tasks trace the specification; do not duplicate the
existing S0–S5 and training/nutrition milestones. Write meaningful acceptance tests before the
implementation they exercise. A task is complete only after its applicable Playwright path
uses the real UI, API, and Postgres, per AGENTS.md section 9. No runtime fixtures or demo data.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Audit every page family and existing shared component against 009 and its governing spec; record each missing component and state in the implementation review. | FR-003, FR-012; AC-003.1, AC-012.1, AC-012.2 | Linear ownership and current specs | Inventory maps each page family to its existing component or delivery slice. |
| T-002 | Specify and test shared tokens, responsive shells, keyboard interaction, dialogs, fields, and translated feedback. | FR-001 to FR-003, FR-008; NFR-001, NFR-002 | T-001, real stack | Failing e2e and accessibility cases for AC-001.1, AC-002.1, AC-003.1, AC-008.1. |
| T-003 | Implement and integrate shared UI components with compatibility exports and the approved visual direction. | FR-001 to FR-003, FR-008, FR-012 | T-002, decision 0008 | T-002 passes against real surfaces; no public attribution. |
| T-004 | Test and implement public catalog, guide, comparison, articles, and calculators with 005 milestones. | FR-004, FR-009, FR-010; NFR-003 | T-003, XNU-80 and 005 prerequisites | AC-004.1, AC-009.1, AC-009.2, AC-010.1 and applicable 005 e2e pass. |
| T-005 | Test and implement customer page families with their 001 milestones. | FR-005, FR-008, FR-010 | T-003, XNU-79, XNU-81, XNU-82 | AC-005.1, AC-008.1 and applicable 001 real-stack e2e pass. |
| T-006 | Test and implement role-aware backoffice compositions with 003 milestones. | FR-006, FR-008, FR-010; NFR-004 | T-003, XNU-79, XNU-80, XNU-83 | AC-006.1 and applicable 003 allowed/denied e2e pass. |
| T-007 | Test and implement training and nutrition compositions with their approved domain milestones. | FR-007, FR-009, FR-010; NFR-004 | Current integrated 007/008 baseline, XNU-84, XNU-85 and current domain owners | AC-007.1, AC-007.2, AC-009.1, AC-009.2 and governing e2e pass. |
| T-008 | Verify model canvas behavior and retain any changed shared presentation without altering 004 behavior. | FR-011 | T-003 | AC-011.1 and 004 canvas regression checks pass. |
| T-009 | Complete bilingual, responsive, keyboard, screen-reader, media-rights, SSR, and visual reviews across delivered surfaces. | FR-001 to FR-012; NFR-001 to NFR-005 | T-004 to T-008 | Real-stack e2e and documented manual reviews pass; each 009 AC maps to proof. |
| T-010 | Give each catalog domain its own menu, list, sheet, and form from the stored record the member uses. | FR-019; AC-019.1 to AC-019.15 | Owner approval of the domain sheets, XNU-444 | Domain desk, sheet, and form checks pass; unshown facts survive save. |
| T-011 | Group the operator menu by Nutrição, Farmacologia, Medicina esportiva, and Controle de danos, with a specialized desk per subdomain, and redirect the previous addresses. | FR-019; AC-019.1, AC-019.12, AC-019.16 to AC-019.19 | Owner approval of the domain groups, XNU-444 | Menu, trail, redirect, training split, and harm-control split checks pass. |
| T-012 | Give each product domain a BI dashboard that opens with the catalog records the household already uses, then the catalog outside that use, and open the record or the filtered desk from the dashboard. | FR-020; AC-020.1 to AC-020.14 | Owner approval of the domain BI dashboards, XNU-447 | Domain BI, role, in-use record, gap, filter, illustration, and privacy checks pass. |
| T-013 | Add an Error Provider so a screen failure shows a clear message and leaves the rest of the backoffice usable. | FR-021; AC-021.1, AC-021.2 | Owner request for an Error Provider | Render failure keeps the menu; the message names the failure and the next action. |
| T-014 | Divide long backoffice screens into tabs, and group provenance issues under the product instead of a raw list under the catalog. | FR-022; AC-022.1 to AC-022.6 | Owner request for tabs and against magic widgets | Desk, dashboard, product sheet, and harm-control tab checks pass; provenance and import runs stay reachable. |
| T-015 | List the catalog records outside household use on each domain dashboard. A count alone does not stand in for that list. | FR-020; AC-020.15 | Owner rejection of outside-stock counts with no record | Outside-use tab lists named records; the name opens the record. |
| T-016 | List the catalog records behind each dashboard gap. A count alone does not stand in for that list. A monograph is not a gap. | FR-020, FR-022; AC-020.16 | Owner rejection of the gap panel with no record, XNU-457 | Lacunas tab lists named records; the name opens the record. |
| T-017 | Show the peptide vial use on the peptide list, and split pharmacology stock by the use of each type. | FR-019, FR-020; AC-019.20, AC-020.17 | Owner score 40/100, XNU-458 | Peptide list shows reconstitution; stock tables do not mix unused columns. |
| T-018 | Show the stored provenance values, name each domain form by the use, and give exercises, programs, and contexts the rich grid. | FR-023; AC-023.1 to AC-023.8 | Owner audit of every domain, XNU-460 | Provenance values, example dose, food fiber, exercise labels, program days, and context product name checks pass. |
| T-019 | Give each desk one work shell, one rich grid, and plain Portuguese for the fact, the route, the gap, and the provenance value. | FR-024; AC-024.1 to AC-024.6 | Owner approval of the desk shell and language, XNU-463 | BPC-157 route, Abacate gap, provenance wording, exercise launch tab, and context table checks pass. |
| T-020 | Give each desk list the approved cell: unit, short gap, stored key on the open row, and no normal state on the list. | FR-025; AC-025.1 to AC-025.6 | Owner approval of the desk cells, XNU-468 | Abacate, BPC-157, Oxandrolone, Levantamento terra, and Atorvastatin cell checks pass. |
| T-021 | Fit each desk table to the work area: food use columns on the screen, open row on Dados, class and half-life on one line. | FR-026; AC-026.1 to AC-026.5 | Owner approval of the fitted table, XNU-470 | Abacate fit, Dados, Oxandrolone line, and BPC-157 half-life checks pass. |
| T-022 | Show every stored text in full and the state of each use datum. A click on the state opens provenance. | FR-027; AC-027.1 to AC-027.5 | Owner approval that no datum is hidden, XNU-471 | Abacate state, provenance click, Oxandrolone full text, and BPC-157 half-life checks pass. |
| T-023 | Open the panel of the clicked fact, outside the scrolling table. The catalog provenance tab lists products. The product sheet shows one fact at a time. | FR-028; AC-028.1 to AC-028.7 | Owner approval of the one-fact provenance panel, XNU-475 | Abacate glycemic and calorie panels, BPC-157 route and half-life panels, catalog product list, and sheet fact checks pass. |
| T-024 | Show the skeleton of the coming layout and a progress bar that names the read, with no invented percent. | FR-029; AC-029.1 to AC-029.6 | Owner approval of the loading skeleton and progress bar, XNU-482 | Food, peptide, provenance, sheet, and session loading checks pass. |
| T-025 | Show the stored record of each backoffice desk: named gaps, full text, context facts, stack facts, and the open provenance fact. | FR-030; AC-030.1 to AC-030.10 | Owner approval of the domain redesign, XNU-489 | Atorvastatin, stack, Clascoterone, Abacate, BPC-157, Agachamento, and uncut list checks pass. |

## Progress

### XNU-232 · Integrated theme review

XNU-330 delivered spec 030. The owner declined the earlier public appearance on
2026-12-25. Keep T-009 open until the owner reviews the integrated result and the
remaining manual checks are recorded. CI results alone cannot grant that approval.

T-004/T-009, 009/AC-017.2 and AC-018.1: extend the production site browser checks
for invalid geometry and graphics failure before changing the shared explorer. Verify
that each state offers only usable actions, preserves the published sequence and
recovers the viewport without duplicate controls.

#### Acceptance evidence

Use these checks with the [page matrix](page-state-matrix.md). Names in the table are
files under `e2e/` with the suffix `.spec.ts`, unless a path is given. They identify
which checks to run. A file reference alone does not certify a pass.

| Acceptance | Check and scope |
| --- | --- |
| AC-001.1, AC-002.1, AC-003.1 | `appearance` covers six appearances across four origins. `public-identity`, `visual-foundation` and `today-mobile` check legibility, repeated actions and reachable navigation. `public-guide-read` checks the public source boundary. |
| AC-004.1, AC-010.1 | `public-guide-content`, `product-citations`, `public-route-interactions` and `public-site-session` cover published sections, source classes, the notice, separation of cited amounts from the calculator and inventory handoff. |
| AC-005.1, AC-008.1 | `schedule` checks confirmation, stock, undo and persistence. `change-password` checks that a refused save reports the error and leaves the credential unchanged. |
| AC-006.1 | `operator-areas` checks each role through menu, direct URL and API. |
| AC-007.1, AC-007.2 | `training-history` checks prior load and volume. Apply 007/AC-004.1 as amended by 016/FR-012: the stepper starts at the prior load but nothing is recorded without confirmation. `public-populated-visual` separates zero from missing nutrients. |
| AC-009.1, AC-009.2 | `public-populated-visual`, `public-guide-insights` and `training-visual` cover published counts, missing sections and empty history. |
| AC-011.1 | [Spec 004](../004-modelo-dados/tasks.md), `apps/model/src/read-schemas.test.ts` and `apps/model/src/render.test.ts` cover a bad file alongside readable data. `appearance` checks viewer controls without introducing a test-only schema into the running product. |
| AC-012.1, AC-012.2 | `public-design-wave`, `public-home-catalog-brand`, `visual-foundation`, `appearance` and `ui-components-a11y` check page families, shared controls, keyboard feedback and accessibility. |
| AC-013.1–013.2 | `public-molecular-explorer` checks calculated origin. `public-guide-read` and `public-guide-content` check invalid and absent geometry. T-004 / XNU-232 exercises keyboard switching between a calculated model and a PDB citation without local coordinates. Check visible residue codes in accessible names and verify no stale geometry or measurement and a single restored renderer. Two independently usable structures are outside the current single-geometry contract. |
| AC-014.1–014.3, AC-015.1–015.2 | `public-molecular-explorer` checks camera, displayed pixels, focus return, atom identity across representations, bond detail and explicit unmapped residues. |
| AC-016.1–016.2, AC-017.1–017.2 | `public-molecular-explorer` checks partial and cleared selections, measurement invariance, keyboard access, graphics failure and retry. `public-guide-read` checks sequence access without usable coordinates. |
| AC-018.1–018.2 | The same two files cover invalid geometry, actual context loss, measured FPS, pause, scroll re-entry and recovery. |

For T-009, `public-guide-content` checks the inline vial drawing alongside the published step for an unspecified route. `guide-media.test` checks the local photo credit and license gate. Retain manual keyboard and screen-reader review, authorized media checks,
representative English and Portuguese flows and the owner's visual review. Use the
governing specs for remaining SSR, privacy and domain checks.

Local verification from `b7cc5ad6` on 2026-12-25 used the webpack production site,
Chromium, the API and isolated PostgreSQL. The two new failure assertions failed
before the fix. The invalid-input, rendering and context-recovery cases then passed.
The keyboard case timed out waiting for the renderer during the combined run. It
passed in isolation with the same assertions and timeouts. The eight companion
files (`public-guide-content`, `public-identity`, `public-design-wave`,
`public-route-interactions`, `public-populated-visual`, `product-citations`,
`visual-foundation`, `public-pages`) passed 26 tests. Require the integrated run
before closing this slice.

### Historical integration notes

Current-baseline planning (2026-12-09): XNU-139 tracks the Draft
[complete delivery amendment](../../../docs/plans/design-delivery-2026-12-09/plan.md).
Historical XNU-103 is Done; that status does not prove the complete current visual audit or
guide implementation. Revalidate T-001–T-003 foundations per changed slice using the new
page/widget/state matrices. Keep T-004–T-009 open. The owner approved the
[explorer amendment](amendment-molecular-explorer.md) on 2026-12-09. See
[the guide tasks](public-guide-tasks.md) for the implementation evidence.

Execution trace for the amendment (unchecked; not a second backlog):

| Step | Existing task | Verification before implementation/completion |
| --- | --- | --- |
| Current head/ownership/seed and visual audit | T-001, XNU-139 | Existing exporter artifact version recorded; live route evidence and preservation manifest complete. |
| Full page/state images and shared identity references | T-002/T-003/T-009, XNU-45 | Image manifest, contrast/type/keyboard review and owner review of remaining designs. |
| Guide + molecular requirements | T-004, XNU-52; data XNU-48/49/50 | Approved applicable amendment; failing acceptance tests first, then actual imported DSIP/blend/sparse-record UI/API/Postgres proof. |
| Other public routes/calculators/SEO | T-004, XNU-53/54/55 | Applicable 005 ACs with real published data and local-only calculator input checks. |
| Customer pages and preserved operations | T-005, existing 001 issues | Save/reload/undo/denied/failure flows; no ComingSoon counted as delivered. |
| Training/nutrition | T-007, current 007/008 owners | Eligible sets, accepted suggestions, zero/absent, persistence and privacy proof. |
| Operator/model | T-006/T-008, existing 003/004 issues | Allowed/denied/audit/publication and complete canvas regression. |
| Final experience | T-009 | Every qualified AC linked to passing evidence, owner visual review, peer review and green latest-head CI. |

Public wave follow-up (T-004/T-007/T-009): implement and verify the home feature explorer,
input-driven calculator illustration, real category distribution, product/legal section
navigation, and labeled training/nutrition visuals. Keep these tasks open until the applicable
real-stack browser proof and owner visual review are complete. Linear XNU-103 tracks ownership;
PR #75 targets dev on the owner's explicit 2026-12-08 request.

Integration proof for this slice: 35 selected public Playwright tests passed against the
production site, real API and isolated Postgres. `public-populated-visual.spec.ts` creates
and publishes catalog records through the editor API, verifies persistence, category counts,
product sections, unchanged local calculator defaults, inventory links and mobile layout.
It also verifies food zero/absent values and program day disclosures with isolated records.
`public-route-interactions.spec.ts` covers keyboard navigation, local arithmetic, invalid
inputs, legal anchors and fonts. These test records are not imported launch content. The
full guide and other page families remain open under their existing tasks; this slice does
not close T-004, T-007 or T-009. XNU-136 adds site TSX lint and site TypeScript to the gates.

Integration mitigation XNU-137 (T-009; 008/FR-011, AC-016.1): the current-base calorie
correction regression creates a manual food but expects an imported snapshot. Keep the
manual snapshot-empty rule and every correction assertion; make only the test fixture
explicitly represent an imported record. Reproduce the focused failure first, then require
the focused test, full coverage suite and existing real food-provenance UI flow to pass.

CI validation follow-up (XNU-52, T-004/T-009; FR-001, FR-013, FR-018,
NFR-001 and NFR-005): run public identity and molecular acceptance against the
webpack-built production site with matching build-time origins. Rebuild for the
empty-catalog suite's existing +40 port offset and preserve its separate database.
Compare CSS font names independently of single/double quote serialization without
relaxing loaded-face, weight, contrast or molecular pixel/FPS/re-entry assertions.
Verify focused real-stack production browser cases, workflow structure and the
empty-catalog server mode; latest-head CI remains the completion gate.

- [x] T-001
- [x] T-002
- [x] T-003
- [ ] T-004
- [ ] T-005 — partial: the add-item and new-protocol forms state their missing prerequisite (no published product; no item in use) with a next step and no submit (XNU-102, `e2e/form-prerequisites.spec.ts`; the no-published-product state runs on the isolated empty catalog database in `e2e/empty-catalog/empty-catalog.spec.ts`, XNU-112). The Today screen fits a 375 px phone with no horizontal scroll, empty and with a dose, every action on screen (XNU-107, `e2e/today-mobile.spec.ts`).
- [ ] T-006
- [ ] T-007
- [ ] T-008
- [ ] T-009

## Done when

- [ ] Every 009 requirement and acceptance criterion is mapped to a passing verification.
- [ ] Applicable real UI, API, and Postgres Playwright paths pass without runtime fixtures.
- [ ] The owner has reviewed the public visual experience.
- [ ] The owner has reviewed the finished visual experience.
- [ ] Spec status is `Done` and the spec index is updated.

## PR 350 review completion (XNU-522)

- [x] T-026 — Reconcile the approved FR-027 and spec 037 rules, integrate the current dev baseline, and retain static-site operator controls. Verify type checks and desk navigation.
- [x] T-027 — Repair explicit false and omission-preserving saves, single frequency input, stored fact panels, complete domain record views, and finite paging (009/FR-019, FR-020, FR-023, FR-028, FR-030). Verify unit regressions plus real-screen writes, reloads, and stored reads.
- [ ] T-028 — Replace weak desk acceptance assertions with named real-API/Postgres records, verify operator renewal and errors, and rerun required checks (009/NFR-005, 003/FR-033, 002/FR-026). CI retains the 99% gate and complete real-Postgres browser coverage.

PR 350 local verification (2026-12-28): 114 tests passed across the fourteen selected
operator/API/store suites. The one dashboard readiness race was corrected and its
real-API test then passed independently. The desk browser run passed thirteen existing
acceptance cases; the three added regressions passed after the row-save fix. They drive
the real API and the isolated Postgres database. The local focused runner starts only
the API and backoffice; the committed CI configuration and its full browser lanes stay
unchanged. T-028 remains open until the final same-provider CI gates and independent
review confirm this commit. Spec 009 stays Implementing pending owner acceptance.

- [x] T-029 (FR-019, FR-020, FR-025, FR-028, FR-030): close current-head review regressions with stored serving units, domain-valid unused categories in new/edit forms, localized cycle units, monograph stock cells, type-specific outside-stock detail, and noninteractive read-only states; verify real API/Postgres browser acceptance.

- [x] T-030 (FR-019; 003/FR-006, FR-023): preserve an unsaved category when the interface language changes. Read category usage independently of translated labels; render any read failure in the current language. Prove create/edit selection through the real screen/API/Postgres.

- [x] T-031 (NFR-005): close the reproduced coverage failure in the new nutrition-day/recipe-card test by following the current Cozinha → Receitas → Catálogo controls. Keep the real API-backed meal write, both occasion cards, original timeout and browser baseline identities. The existing product-creation proof chooses Tipo before expecting that domain’s used category (FR-019). The public-food component test supplies the real server-request header contract after the 039 integration, while keeping API/Postgres reads intact.

- [x] T-032 (003/FR-006, FR-009, FR-023; 009/FR-019): keep domain-preset peptide preparation and steroid/SARM cycles in create payloads; replace controlled preparation/syringe and their dirty flags from the accepted saved/restored record; keep in-flight provenance/citation/history reads alive across a locale change without overwriting unsaved fields. Add real preset-create, restore/repeated-save and delayed-read browser regressions. Preserve disabled writes, omitted fields, existing titles, timeouts and CI gates.

- [x] T-033 (003/FR-006; 009/FR-019): bind editor working state to record identity. A cancelled leave keeps the current draft; confirmed discard followed by another record loads that record with no editable stale sheet. Verify native SPA history A→B, cancel/discard, delayed product load and next write against real Postgres. Keep query/hash/language changes within the same draft.

- [x] T-034 (003/FR-006; 009/FR-019): a completed create may finish in Postgres after confirmed navigation away, but the old editor cannot navigate the operator back. Reproduce with a delayed real POST and verify disabled fields, discard, destination and stored write.
- [x] T-035 (009/AC-022.2): give the provenance browser criterion its own real snapshot/guide contributions, retaining SubQ/subcutaneous, import source classes/keys and conflict state. Preserve its baseline title; verify after preceding catalog-mutating browser suites.

- [x] T-036 (009/FR-019; 003/FR-006): preserve omitted stored syringe keys when updating a partial syringe object; keep explicit syringe:null clearing. Prove targetUnit/dosesPerVial survive a visible units edit with raw database, typed contract and real browser/API reload/restore checks.

T-032 to T-036 evidence (2026-12-28): five new browser cases use the real UI/API/Postgres for preset peptide/steroid/SARM creates, typed guide GET/reload, rich-guide edit/restore plus a following omission-preserving write, delayed evidence across locale/save, native SPA cancel/discard, and a completed delayed create after leaving. Real red failures were captured for omitted preset preparation, stale restored rows, stranded locale/citation reads, old-record fields and stale create navigation. The partial-syringe regression also failed on lost targetUnit/dosesPerVial before the adapter fix; 92 focused Bun cases across six files then passed with 578 assertions. The ordered browser run passed the seven catalog cases, all 13 preceding cycle-board cases and both provenance/read-only behavior before exposing an undocumented-q test assumption; driving the real search fixed it and all five final desk cases passed in 14.7s. Existing baseline titles and all assertions remain. Integration must retain later dev changes and receive new same-SHA provider checks/e2e/zap; T-028 and owner acceptance remain open.

- [x] T-037 (003/FR-006; 009/FR-019, FR-029): preserve the successful create receipt across the new→saved-id editor boundary. Carry only a success marker bound to the returned id; load the real record before showing it, consume route state once with replace, and do not replay it on reload/history. Keep old-instance write/navigation guards. Prove cold creation with its real GET delayed, then restore/repeated-save behavior unchanged.

T-037 final cold proof (2026-12-28): the old published head fails the delayed destination-GET create receipt assertion. With the record-bound, once-consumed receipt, all 38 cases pass in one complete 2.5-minute run: catalog versions/preset/restore/lifetimes, all 13 preceding cycle-board cases, provenance/loading/error desks and the final stored-value edits. The cold case requires the initial loading skeleton with zero success/alert, then the actual stored name and success notice only after releasing the real GET, consumed navigation state, and no replay on reload. Timeouts, existing titles and baseline remain unchanged. New same-SHA provider gates and final independent review remain required.

- [x] T-038 (003/FR-006; 009/FR-022, FR-030): retain native required/pattern validation across mounted tabs, reveal the invalid control's tab and focus/report the control before a draft save. Real browser proof retains validation, entered values and first-invalid ownership in visible and hidden tabs.
- [x] T-039 (009/FR-029; 003/FR-006): identify sheet read failures by channel. Clear only the matching failure after that guarded read succeeds, including accepted snapshot/history reloads. Preserve still-failed categories/citations across a successful write. Prove repaired provenance disappears while real refused citations remain separately identified beside a persisted successful save.

T-038/T-039 final proof (2026-12-28): 123 focused Bun cases passed across 10 files with 872 assertions in 19.12s. The complete 40-case real UI/API/Postgres run passed in 2.2 minutes, including the preceding cycle-board suite and every earlier editor/desk regression. Native validation covers all four required controls, visible Type/Category ordering, hidden shelf3651 feedback with zero POST/dialog, and a corrected 30-day value in the typed API and saved record. Read-channel recovery uses actual role-denied API responses and verifies the persisted successful edit while only the repaired provenance error disappears; citations remain correctly identified until their real reload succeeds. The old pending-publication/history retry assertions retain both the pending notice and versions while requiring a genuinely failed history read to remain labelled, then clear on recovery. Existing titles, constraints, baseline and timeouts are unchanged. Global 99% verification remains the new complete provider CI gate; T-028 and owner acceptance remain open.

- [x] T-040 (009/FR-019, FR-022, FR-029): bind domain catalog reads to the active domain, operator session and refresh generation. Ignore stale product/category/usage/BI successes, failures and completion flags after navigation or a newer refresh. Reproduce the observed peptide-to-blend response race with delayed real API reads and verify the destination UI and persisted records without changing filters, constraints, timeouts or the browser baseline.

- [x] T-041 (003/FR-006; 009/FR-019): invalidate write-result UI/navigation at the operator's confirmed discard, before the destination transition finishes. Keep cancelled navigation active. Prove the old editor remains mounted behind a pending destination loader while its real create response arrives, and cannot cancel that accepted destination. Preserve real browser delayed-create assertions and diagnose the original CI failure independently.

T-041 focused proof (2026-12-28): with the real create response held and the destination loader pending, Cancel passed while Discard failed because the obsolete editor cancelled the destination transition. Invalidating the write-result lifetime in the confirmed-discard handler makes both cases pass (2 tests, 14 assertions, 1.65s). The original browser case also passed in a fresh migrated database with the production site and Bun: all 31 cases in the preceding nine-file shard prefix passed in 2.7 minutes. That replay made 19 operator sign-in requests, all HTTP 200. These results reproduce and mitigate the lifetime boundary but do not establish the hidden assertion from the failed CI run. New complete provider gates remain required.

T-041 real browser follow-up: the unchanged delayed-create case passed all 10 repetitions under two concurrent workers against the production site, real Bun API and isolated Postgres (10.7s). This supplements the deterministic pending-loader regression and does not replace the final provider gate or prove which assertion failed in the privacy-safe CI artifact.

- [x] T-042 (003/FR-006, FR-033; 005/AC-019.1, AC-019.2): reconcile the existing site-cache browser fixture with the current operator renewal and category dialog. When explicitly signing in as another operator after page.request API setup, clear that test context's prior renewal cookie. Use the real create-category dialog and wait for its actual saved notice. Preserve all cache assertions and production-instance checks.

T-040 response-order proof (2026-12-28): the two delayed real API local regressions fail before the guard, then pass (2 cases, 6 assertions, 1.74s). The real browser likewise fails after releasing the actual peptide response over an already visible blend. The inactive scope and refresh generation prevent obsolete results, errors, usage/BI updates or completion flags crossing the destination boundary. T-040 also binds the displayed snapshot to its domain so the destination loading state never exposes foreign editable rows. The follow-up regression is recorded below; final provider CI remains required.

T-042 final proof (2026-12-28): the production site-cache suite passes all 5 cases in 1.4 minutes on the combined current tree, using two instances of the actual production build, real API, Redis and isolated Postgres. The prior helper's diagnostic was interrupted while waiting for E-mail after automatic renewal (not counted as a completed RED); the independently captured complete failure from the 351 worker identifies that same helper/cookie boundary. Only explicit test-session switching and the current category UI steps changed. The original cache, self-revalidation, stopped-instance and publication assertions remain intact.

T-040 follow-up REDs are independently captured: with the real blend read held, the destination still displayed the prior domain's grid; with a real row PUT held before delivery, a language switch invalidated its completion refresh and the stored update never appeared in the visible row. Bind product/stock/loading/failure snapshots to domain and operator identity, keep translation/token renewal within that lifetime, and use the latest session token when starting a valid refresh. Both follow-ups pass against the typed owned snapshots; final browser and combined focused results are recorded below.

T-040 final real browser proof: the original title and prior response-order assertions remain. One complete flow now also holds the next blend read and requires no foreign grid, then holds a real row PUT before API delivery, switches the UI to English, releases the write, and requires the updated row plus its actual saved name in Postgres. It passes in 3.1s. The real API/PGlite locale/write regression separately fails before the correction and passes afterward. Domain/session generation, displayed snapshot ownership and same-operator locale/renewal continuity are all part of this mitigation.

Final focused verification for T-040/T-041/T-042: 140 Bun tests across 12 files pass in two sequential isolated invocations (127 tests/824 assertions in 39.40s, plus the 13 catalog-flow tests/97 assertions in 10.02s). This includes the incoming OwnSite tests from dev 3122a241, operator/API/store regressions and all new domain/editor lifetime cases. The completed domain browser flow passes against the real API and Postgres. The original failed CI assertion remains unavailable in the sanitised artifact; the fresh production prefix and repeated original case passed locally, while the two independently reproduced runtime races were fixed with RED/GREEN proof. Global coverage and complete checks/e2e/zap still require the new exact-head provider run.

- [x] T-043 (009/FR-029; 003/FR-006): recover an initially refused product read through an explicit retry. Keep the sheet skeleton while the retry is pending, retain per-channel errors until their actual successful reads and load the real saved record without leaving the route. Extend the existing real API/Postgres read-recovery browser flow.
- [x] T-044 (003/FR-009 and role matrix §6.1; 009/FR-022): keep stored citations and publication history reachable for support through an existing read-only sheet section. Do not expose imported-field provenance, import runs, confirmation or restore controls. Prove the real support screen/API/Postgres permissions and unchanged writer provenance behavior.

- [x] T-045 (009/FR-019, FR-029): keep global category-usage failures visible by their own domain/operator-owned channel, including a separate metadata retry in the full product sheet. Continue offering only the saved category while metadata is unavailable; retry the actual read without discarding the inline draft or table snapshot, and clear the warning only after that read succeeds.
- [x] T-046 (009/NFR-005; 003/FR-007): retain both legitimate publication-refusal errors in the provenance browser fixture. Target the global named missing-fact alert, assert the field's existing aria-invalid and inline error, and verify the record stays unpublished in Postgres. Preserve the original title, timeout and validation behavior; the 351 worker reproduced the former strict-locator failure against two actual alerts.


T-043/T-044 focused proof: the real browser first fails because initial refusal has no retry, and support's successful citation/history reads remain hidden. After the correction, both cases pass together (2 cases, 7.3s), including a real financial-role 403 followed by an in-place pending skeleton and successful GET, a persisted edit with independently failed citations retained, and actual support two-factor enrollment followed by visible stored citation/version, no private provenance request, private API 403 and SQL proof. Two local API/PGlite regressions also pass (9 assertions).

T-045 RED proof: the local wait for catalog-category-error fails after the real usage transport refusal, and the browser receives the actual HTTP 403 from the financial role but cannot see the warning. The own-channel recovery guard then passes its focused local test while preserving the exact table element. The combined real browser proof and final checks follow.

T-045 final real category flow passes: an actual metadata403 keeps only the saved category and displays its own warning despite a successful BI read; retry preserves the unsaved name, current category and table, then offers the unused category while excluding a steroid-only category, and the accepted save persists both name and chosen category in Postgres. The combined API/office-only diagnostic passed all three new read/recovery cases; seven unrelated public-page cases in that broad command failed because Site/Web were not started. A correctly configured four-service production replay is required and recorded next; those setup failures are not runtime findings or green proof.

Correctly configured production replay: all 25 cases passed in 2.5 minutes with API, backoffice, customer app and production site running. This includes all 22 catalog-provenance cases, the original publication-refusal fixture correction, and the three new read/recovery flows. A further T-045 sheet-metadata retry is verified separately below; it retains this complete-run evidence without representing it as final provider CI.

T-045 sheet metadata final proof: the existing real category flow is extended through the full sheet. Before the correction it fails because Recarregar categorias is absent. With its independent metadata counter/loading state, the complete case passes (1 case, 7.3s): a held real GET shows progress, keeps the failure until success, preserves the unsaved name, controlled preparation and selected stored category, restores valid unused choices without foreign-domain choices, and only the subsequent explicit save persists the new name/preparation in Postgres. The first GREEN attempt exposed an overly exact save selector that excluded its existing product-name aria-label; correcting only that selector retained the original timeout and every assertion. Independent review confirms the source boundary.

The final frontend comparison passes all 523 cases across 56 files with the CI JUnit reporter, isolate and four parallel workers (3275 assertions, 215.97s). No further full local replay is substituted for provider CI. The reviewed privacy-safe diagnostic receipt preserves the original failure status and will identify any next failing testcase without exposing its text or payload.

T-045 retry-readiness follow-up: a real BI response can still be pending when the category failure banner appears, so the native retry remains disabled. The local fixture now holds that real response, proves the disabled state, releases it and waits for the existing control to become enabled before clicking. This preserves the runtime loading boundary, original timeout and table/error recovery assertions; the complete affected file passes locally (9 tests, 28 assertions, 2.60s). This fixture correction requires a new exact-head provider run; previous CI remains historical evidence.

- [x] T-049 (009/FR-029; 003/FR-009): give history reads an independent revision and start history refresh for every accepted existing-record write. Reproduce a held real history GET followed by an accepted save and refused product reload; finish loading without discarding stored rows or other read errors, and prove actual retry and persisted identity through the real browser/API/Postgres.

- [x] T-047 (009/FR-019, FR-024): store catalog search in the current address, preserving unrelated parameters. Prove another domain starts without the prior search and Back/Forward restores each entry with its actual real catalog rows.

T-048 vocabulary adjudication (009/FR-025, FR-027, FR-030): retain the named Sem frequência gap for an absent steroid/SARM use fact. FR-027 requires each use fact to show its value or named gap, and FR-030 forbids a bare dash as a missing-fact state. The older short-gap enumeration does not reverse those later requirements; no runtime change is appropriate. Independent review confirms this reading.

T-047 final proof: the real browser first reproduces a peptide destination retaining the previous blend search. With address-owned search, the complete existing domain navigation case passes (30.1s total, 17.8s case), retaining the request/snapshot race, accepted PUT, language switch and SQL assertions and adding Back/Forward restoration of each actual search. Existing row checks remain after explicit search so pagination does not determine readiness. The worker also verifies all nine domain tests (28 assertions) and focal lint; the applied files are byte-identical to that proof.

T-049 RED proof: after holding every initial real history response (including StrictMode requests), the browser saves through the real API, receives an actual product-read 403 using the financial role and releases the old histories. The history skeleton remains present instead of finishing. Earlier setup attempts held only the first StrictMode request and do not establish the runtime failure. The correction gives history its own revision and starts its refresh before the snapshot read. The complete three-case real editor-read suite passes in 21.1s (new history case 5.7s), retaining product retry, channel-specific failures and support access. Actual retry reads the persisted identity, and SQL verifies the accepted name. The affected editor/domain local files pass all 42 tests (198 assertions, 15.50s). These scoped receipts do not replace the new exact-head provider gates.

- [x] T-050 (003/FR-004, FR-033): correct the two-operator browser fixture to use independent browser sessions while retaining real same-actor renewal, invitation/reused-link, regrant and deactivation proof. RED is the actual invitee sign-in waiting for E-mail after inheriting the administrator renewal cookie; confirm the complete real flow and Postgres-backed permissions after the fixture correction.

T-050 initial fixture proof: the original real flow times out at the invitee sign-in (operators.spec.ts:95 → signIn:21), waiting for E-mail because the shared context renews the administrator instead. The captured trace summary shows successful renewal, invite acceptance and another renewal/dashboard read without an invitee sign-in. The fixture now gives the invitee and the anonymous reused-link attempt independent contexts, closing them in finally. Another tab of the administrator's own context proves real renewal and identity; the original tab then reloads the current rotating credential, as 003/FR-033 requires. That first separated-context run passes both cases in 22.1s and proves the context/renewal correction while retaining the original assertions. It does not establish the cause of the later refusal: the MFA precondition gap and its final correction are recorded below. No timeout, runtime or cookie-clearing change is made.

- [x] T-051 (005/FR-015; 009/AC-012.1): make the public utility browser criterion validate the actual API-selected legal state, retaining the real 404 recovery and draft hierarchy while verifying the official published version and every paragraph when a publication exists. Preserve its title and timeout; reproduce both stored states through the real site/API/Postgres.
- [x] T-052 (009/FR-019, FR-024): preserve the existing same-desk search when a gap count or clear-filter control changes its other filters. Keep cross-domain links unfiltered and retain all original request/snapshot/save/language/SQL/Back/Forward assertions in the real navigation flow.

T-051 terms proof: on the identical shared legal flow, the 351 worker reproduces the draft-only navigation failure when a real official terms version exists. The 350 backport includes only the legal schema import and that utility case; it does not import the separate 351 compact-catalog assertions. A current canonical 350 production build passes all three public-home/catalog cases in 4.9s with zero published terms. A uniquely owned published terms version then passes the utility case in 2.9s (564ms case), verifying the API schema, version and every paragraph; cleanup removes exactly that owned row. No existing legal row is removed. The matching privacy-anchor case is covered by the addendum recorded below.

T-052 final proof: the real navigation case first reproduces the same-desk gap link discarding the typed product search. The scoped helper composes only that search into the existing count/clear-filter destinations. With the correction, the complete case passes (9.0s total, 6.8s case), preserving every prior request-race, save, language, SQL and Back/Forward assertion and adding gap/clear preservation. The applied runtime and browser file are byte-identical to that proof. The affected 350 domain file also passes all nine local tests (28 assertions, 2.66s). No API query, timeout, baseline identity or cross-domain search behavior is changed.

T-051 privacy addendum: the same draft-only assumption is independently reproduced with a real published privacy version (the draft anchor is absent, as 005/FR-015 requires). The legal-only correction keeps the original title and every section-index/anchor/text assertion when no official version exists; with a publication, it verifies HTTP 200, the typed API state, heading, exact version and every body paragraph. On the current 350 production build, the draft case passes in 1.7s (330ms case) and an individually owned official privacy version passes in 1.7s (278ms case). Both terms and privacy fixtures begin with zero published rows, and cleanup removes exactly each uniquely owned row without deleting any other record. The 351 worker also proves both privacy states, and independent review confirms the common delta. Existing legal tests were audited: the remaining visual/identity cases already support official and draft documents or only check the shared page family/status, so no further legal assertion change is justified.

T-050 causal precondition follow-up: the initial separated-context run is insufficient deactivation evidence. Granting support makes MFA mandatory; the server correctly ends the factor-less session on its next use, even without deactivation. The acceptance fixture must reauthenticate and enroll the real invited operator after that grant, then prove a protected GET succeeds with the exact credential later refused after deactivation. Retain the original Audit navigation/redirect and do not expose that credential in diagnostic output. Until this positive control passes, 54168c11 is diagnostic rather than a final candidate.

T-050 final causal proof: adding the positive control first fails before deactivation (the protected GET expects 200 but receives 401). The corrected fixture signs the invited operator in again after the support grant and completes the actual UI second-factor enrollment. It requires enrollment HTTP 200 and the typed session with the invited identity and support role, then uses one unchanged Authorization credential for the same audit GET: 200 before deactivation and 401 afterward. The original Audit navigation/redirect and every other assertion remain. The complete real browser file passes both cases in 7.8s (5.5s invitation/regrant/deactivation, 813ms authorization). Independent review confirms that this closes the MFA confounder. The earlier 22.1s run remains context-only evidence; the new exact-head review and provider gates are still required.

- [x] T-053 (009/FR-019, FR-029): preserve an unsaved verified category/label across failed or now-ineligible usage refreshes. Keep it visible and block save until validation recovers, including a failure during the confirmation await. Keep initial saved-only fallback and all earlier T-045 assertions. Reconcile only the exact saved draft id, preserving a newer edit; prove row identity/preparation/table and actual persistence, and check the sheet for a reachable equivalent.

- [x] T-054 (003/FR-006, 009/FR-019): correct the preset-create browser response lifetime after an ordered-prefix reproduction of an unread response being discarded by navigation. Await the actual saved sheet, observe the fresh reload request and consume its typed body before another navigation; retain all existing assertions, titles and timeouts, with no product runtime change.

T-053 final proof: the initial local row-opening setup failure is not the regression receipt. The corrected local reproduction and the real browser both show an unused category draft falling back to the saved id after metadata fails. The nullable controlled category preserves its real identity/label, displays a field error and blocks save while the choice is unverified or a successful new read makes it ineligible. A live ref revalidates the exact submitted category after confirmation; empty FormData no longer silently restores the saved category. Functional reconciliation only clears the matching saved draft. The new local cases pass 3/3 (53 assertions, 2.33s), including a confirmation already open when the read fails (zero PUT) and a newer category/name typed during a held real PUT; the late first result retains the newer draft and the next explicit save persists it. The existing T-045 browser plus the appended real 403/recovery/save case pass 2/2 in 6.2s, retaining all original assertions and independently checking Postgres before and after the write.

The analogous in-place-renewal concern on the sheet was not a reachable current flow: runtime start() is used at initial restoration or login/enrollment, which navigates; check() calls adminMe and activity changes expiresAt without replacing session. A real adminMe activity unit passes (1 case, 3 assertions, 1.57s) with no new metadata read or lost selection. The sheet runtime is therefore unchanged. All twelve frontend files that use CatalogDomain pass together in isolate/four-worker mode: 149 tests, 709 assertions, 33.84s. This includes the new transition/activity cases; the counts are not added together as separate suites. Focal lint passes.

T-054 final proof: the production ordered prefix first passes two cases and fails the preset case with a discarded response resource. The corrected fixture waits for the actual created-product heading, observes the new reload request and consumes HTTP 200 plus the typed GET body before another navigation. The same three-case prefix passes in 15.4s; existing preparation/syringe/cycle/SQL assertions, title and timeout remain. The independent reviewer confirmed the final test-only patch. The distinct catalog-provenance CI failure at line 299 remains unreproduced locally; its isolated and five-case prefix passes do not establish a root cause or provider success. Bounded failure locations under 024/T-055 improve the next diagnosis without weakening its gate.

- [x] T-055 (009/FR-030, AC-030.7, XNU-522): prove the partial-guide SQL/API/UI
  readiness failure, then isolate the desk's BPC criterion with unique real
  id/slug and a complete contract-valid committed guide. Assert the exact
  typed API/stored sequence, four preparation rows and syringe units in the
  intended record, preserving actor/title/budget and every other assertion.
  Restore controlled RED data and clean up only owned fixture rows; keep the
  actual CI writer qualified unless demonstrated.

T-055 complete-file precondition: also make the owned monograph's asserted oral
route explicit (AC-020.3, AC-020.7). A failed real trace must establish the
arbitrary inherited route before the fixture-only correction, and the complete
file must pass without removing its scientific-name/no-reconstitution checks.

T-055 structural proof: the original isolated criterion passes against a complete
shared seed. A controlled partial guide then preserves the exact SQL sequence
and the legacy readiness shortcut, while the real HTTP 200 product collection
passes productSchema with the invalid guide omitted. The original sequence
visibility assertion fails with element-not-found. The prior database guide is
restored exactly in finally. This establishes the fixture boundary, not the
historical CI writer; the cycle fixture had finished before the office case.

With the same partial shared-guide precondition, the corrected real criterion
passes 1/1 in 5.8 seconds (3.8-second case). It creates a uniquely identified
draft BPC row, validates the complete committed guide and persisted copy with
peptideGuideSchema, consumes its real typed HTTP 200 read, and checks the named
sequence fact, all four stored preparation lines and syringe units within that
record. Finally removes exactly its id/slug. The draft does not enter the public
projection. All original non-peptide criteria, actor, title and budgets remain.

The complete-file follow-up first records an actual monograph response with
primaryRoute null and the UI reading Planta de revisão · Sem via; the inherited
assertion requires Oral. The owned clone now explicitly stores oral. The final
complete office file passes 10/10 in 26.0 seconds, including the unchanged
scientific-name/no-reconstitution, units and monograph assertions. Focal lint
and canonical typecheck pass. Runtime/controller/schema and the browser baseline
identities are preserved. These local proofs do not replace the new exact-head
provider gates and independent integration review.

T-055 name-isolation regression: the new draft must not duplicate the shared
record's visible name. Prove both rows coexist and the shared exact-name locator
is unambiguous; then require the unique owned name on the id-bound row before
the original sequence, preparation and syringe assertions. Capture the old
cardinality-two RED and a complete-file GREEN, preserving contract/API/SQL
checks, cleanup, actor, title and budget. The observed consumer in office-desk-021
uses the shared exact-name locator; no historical overlap or writer is claimed.

T-055 name-isolation proof: the unchanged owned name produces two exact BPC-157
links while both real records coexist; the new cardinality-one expectation fails
with received two through the existing 15000ms assertion budget. The unique
Guia da mesa name contains the owned UUID and no shared BPC-157 substring. SQL
RETURNING and the typed GET verify that name, the original shared search retains
one exact link, and the owned row requires its real exact name on its stored-id
link. The focal criterion passes 1/1 in 6.8s; the complete affected file passes
10/10 in 1.1m against the owned database upgraded through the canonical runner
to the current dev migrations. All original guide facts, actor, assertions,
cleanup, titles and budgets remain. The deterministic interference finding is
closed technically; no historical concurrent overlap or writer is attributed.

T-055 expanded-row identity: also assert the summary row has cardinality one
after opening the facts. The detail has a separate open-sheet link to the same
id, so retain the actual owned name inside the href filter as well as the
explicit exact-name assertion. Reproduce the id-only filter's cardinality two
before this selector correction; keep every stored fact and budget unchanged.

The expanded-row regression receives two rows with the id-only filter. Keeping
the actual owned name inside that href filter restores cardinality one before
and after expansion. The final complete office file passes 10/10 in 24.6s,
including both cardinality protections, the typed name/guide read, all original
stored facts and fixture cleanup. This final proof supersedes the earlier
name-only 10/10 run; the overlapping runs are not added together. The distinct
T-056 runtime mitigation and a new exact-head provider gate remain required.

- [x] T-056 (009/FR-029, AC-029.6, XNU-522): diagnose the exact coverage failure
  in office-desk-029's later-food-read criterion, reproduce its actual failing
  selector/state boundary, and mitigate the demonstrated cause. Preserve the
  initial stored rows, visible later-read bar, real API/Postgres boundary,
  strict assertions, canonical timeout and retry budgets. Record controlled
  RED/GREEN and the affected regression group; no cause is assigned before
  reproduction, and a new exact-head provider gate remains required.

T-056 controlled RED: with the second real foods GET held, releasing the older
real BI response makes load-bar disappear while the newer read is pending.
The isolated original case passes, so it does not explain the historical
provider timing. Mitigate the demonstrated stale-read ownership defect with
per-read scoped generation/lifetime guards after each foods/BI await and in
catch/finally. Retain rows throughout refresh and all real calls/budgets. Require
the controlled API-unit ordering and real screen/API/Postgres acceptance before
marking this task technically complete; provider gates still apply afterward.

T-056 accepted-write boundary: keep the lifetime scoped to operator email, with
the current session/token, translator and usage filter read through a ref.
Stable callbacks for that operator must reload the current view after an
accepted write crosses an input change; old operator/unmounted callbacks remain
invalid. Prove a held real POST plus language change and its successful current
reload in browser/API/Postgres, in addition to the older-BI/newer-foods ordering.
No policy, API behavior, stored facts or timeout/retry budget changes.

T-056 final local proof: releasing the older real BI result while the new foods
GET is held first fails the current-bar expectation (received null; controlled
RED in 109.51ms). The generation/lifetime guard keeps that bar owned by the
newer read, and the complete unit file passes 12/12 with 39 assertions in 3.96s.
The dedicated real-browser case also fails the original bar assertion before
the correction and then passes 1/1 in 6.9s. It creates its own food through the
real UI/POST, checks its Postgres row, crosses language changes while that write
is held, verifies the accepted-write refresh, releases the older BI response
while the new foods GET remains held, and retains the row/bar until the current
typed GET settles. Cleanup removes only the owned food. No fake response,
policy change or budget increase is used. Focal lint and canonical typecheck
pass in the frozen proof; the applied three files match its hashes exactly.
Independent source/proof review confirms the mitigation without identifying
the historical CI request ordering. The combined commit still requires its
new exact-head provider gates and independent integration review.


- [x] T-057 (009/FR-030, AC-030.9; 003/FR-015; XNU-522): demonstrate the
  feedback acceptance's unverified global new-state precondition with a real
  controlled RED and exact restoration. Replace only that feedback precondition
  with a uniquely named owned API-created message, typed support read and exact
  SQL identity/cleanup; retain all original criteria and budgets. Prove the
  complete office-desk-030 browser file before technical completion.


T-057 technical proof: the unmodified focal passed 1/1 in 4.3s. Changing only
the expected local seed feedback from new to read reproduced the exact original
353:77 missing-text assertion after its unchanged 15000ms budget; finally restored
the original state exactly. The owned API fixture then passed its focal 1/1 in
4.0s. Keeping that shared seed in read for the entire corrected file passed
10/10 in 28.3s, including typed HTTP200 support reads, SQL identity/message/new
equality, full text in the id-scoped row and exact owned cleanup. Finally again
restored the shared state exactly. Lint and browser types passed. This proves
the precondition boundary without attributing an unobserved historical writer;
provider verification remains required on the eventual combined head.

- [ ] T-058 (009/FR-028, AC-028.3; XNU-522, XNU-489): audit all ten
  office-desk-030 preconditions and reproduce the selected-route failure with
  real SQL/typed API/UI in the owned isolated database, restoring any controlled
  shared data exactly. Establish both route contributions through the real
  importers under a unique visible identity; retain SubQ/subcutaneous, classes,
  source keys, conflict/chosen state, list-mounted behavior, title and budgets.
  Verify exact owned cleanup, focal RED/GREEN and complete-file GREEN before
  technical completion. Do not attribute an unobserved writer or change runtime
  without a demonstrated runtime defect.

T-058 controlled evidence: the unchanged original focal passes 1/1 in 4.6 s
when SQL contains SubQ in use and subcutaneous from the other source. In the
owned 8351 database, changing only the product route and snapshot contribution
to subcutaneous reproduces the same 515:56 missing-SubQ assertion. The real
HTTP 200 product/provenance bodies pass their schemas and show subcutaneous plus
agreement; the UI displays exactly that stored state. Finally restores the
complete product and route-contribution snapshots exactly. This establishes
the missing precondition without identifying the historical writer or a
rendering defect.

The owned two-import fixture passes 1/1 in 4.1 s while that controlled shared
state remains, with exact restoration afterward. An initial fixture preparation
used the old q address, which does not filter this desk; that diagnostic is
retained and corrected to busca without changing runtime or the 120000 ms
budget. The first complete controlled file passes 10/10 in 27.7 s. The final
explicit search and exact-target assertions also pass all ten cases in the
controlled full-file run (10/10 in 30.2 s). Both runs restore the complete shared product and
route-contribution snapshots exactly; the owned fixture checks its own product,
contribution and category cleanup. The ten-case audit and family-specific
URL/field/API matrix are in the plan. Browser TypeScript and file ESLint checks
pass. Exact-head provider verification and integration remain required before
T-058 closes.

T-058 also verifies the writer-isolation dependency 022/T-008 in the same
isolated harness. Canonical product, contribution and stack snapshots must stay
equal across the complete 022/030 run. The approved route-conflict assertions,
exact sequence fact and original browser identities remain unchanged.

The combined 022/030 proof passes 23/23 in 1.1m with complete canonical product,
import-profile, contribution and stack SQL equality. All ten desk criteria pass
after the estimate writer runs in the same database; the 030 source is unchanged
from its independent T-058 review. This local evidence supplements, and does not
replace, the exact-head provider gates and dev integration.

XNU-440 (009/FR-008, AC-008.1) keeps the attendance page honest about a failed
action. The consultation attendance screen (`apps/web/src/pages/attendance.tsx`)
announces each refused consent, release, recording store, and recording deletion
in a `role="alert"` message instead of staying silent or reading as a persisted
success, and a refused store keeps the take in memory with a Guardar de novo /
Store again retry while the page stays open. The browser test refuses each
action once with a 503 and expects the announced failure, the unchanged stored
state, and a working retry; it passes 1/1 in the isolated harness with the
existing FR-015 call contract untouched.

The review round on the same branch closes the two recording-lifecycle findings
left open after the first delivery. Finding 4 (a repeated Gravar constructed a
second MediaRecorder and orphaned the first): `record()` now refuses a new take
while any recorder is active, Gravar is disabled for the whole recording, Parar
is enabled only while a recorder is active, and each recorder clears the shared
state only when it is still the current one — one recorder, one take, one store.
Regression: `a repeated Gravar keeps one recorder and one stored take` counts
recorder constructions through a wrapping constructor and holds a second
activation, expecting exactly one construction and one persisted take. Finding
5 (a Store again click during an open store advanced the attempt, discarded the
in-flight success as stale, and could announce a false failure after the
auto-resend): the retry handler returns before touching the attempt while a
store is in flight, Store again is disabled behind a storeBusy flag that the
store releases only when no newer take takes the chain over. Regression: `a
Store again click during an open store never discards its success` holds the
first store open, attempts the refused mid-flight click, resolves the held
request through the real server, and expects the single persisted success with
no resend and no failure alert. All five 009/FR-008 DOM tests pass, as do the
023/FR-014–015 call-contract tests in the same file; the Playwright proof
remains `e2e/attendance-failure.spec.ts`.

XNU-568 (009/FR-008) closes the two findings left open when PR 386 was promoted.
Finding 1 (a failure stayed silent when another action followed): the
attendance screen gave `consent`, `release`, and `removeRecording` one shared
attempt sequence, so a refusal that arrived after another action had started
returned early and announced nothing. Each action now keeps its own attempt
sequence: a late failure of one action still announces itself in the shared
`role="alert"` while a newer attempt of the same action still owns its state.
Regression: `a failure that lands after another action still announces itself`
holds the consent request, stores the release through the real server, refuses
the held consent, and expects the announced consent failure, the standing
release success, and a working retry; `the latest attempt of an action still
owns its state` now expects the late consent failure to be announced instead of
swallowed. Finding 2 (an unreadable take locked Record): the `FileReader` of a
stopped take had no `onerror`, so a read error left `takePending` and
`preparing` on and disabled Record until the page was loaded again. `onerror`
now releases the take, announces that nothing was stored, and leaves Record
usable for a new take. Regression: `an unreadable take releases Record and
announces that nothing was stored` makes `readAsDataURL` dispatch `error`,
expects the announced failure, the empty stored state, the unlocked Record, and
a following stored take once the reader works again. The Playwright proof
grows the same two cases in `e2e/attendance-failure.spec.ts` against the real
API on real Postgres; all seven 009/FR-008 DOM tests pass, as do the
023/FR-014–015 call-contract tests in the same file.

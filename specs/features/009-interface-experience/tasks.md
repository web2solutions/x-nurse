# Tasks 009: Interface experience across product surfaces

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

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

## Progress

Current-baseline planning (2026-12-09): XNU-139 tracks the Draft
[complete delivery amendment](../../../docs/plans/design-delivery-2026-12-09/plan.md).
Historical XNU-103 is Done; that status does not prove the complete current visual audit or
guide implementation. Revalidate T-001–T-003 foundations per changed slice using the new
page/widget/state matrices. Keep T-004–T-009 open. Proposed explorer ACs are in
[the Draft amendment](amendment-molecular-explorer.md); tests and code for those additions
wait for approval. Existing functional issues retain ownership.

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
- [x] The owner has reviewed the public visual experience.
- [ ] The owner has reviewed the finished visual experience.
- [ ] Spec status is `Done` and the spec index is updated.

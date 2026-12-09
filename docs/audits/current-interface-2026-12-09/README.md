# Current interface audit — 2026-12-09

- **Status:** In progress. These are current-product captures, not redesigned or approved layout images.
- **Coordination:** XNU-139 and the existing 009 delivery tasks.
- **Code at capture:** `c7ec441`, based on integrated `d6dad09`; the readiness integration `3b75c88` changes a response type and tests, not these visual compositions.
- **Stack:** Public site port 3310; customer 3311; operator 3312; independent API 8808; existing source-imported local Postgres on port 54340. The separate primary development database on 54329 was empty and was not seeded by this audit.

## Method and privacy

The owner explicitly authorized creation of test accounts. A dedicated local customer was created through the actual registration, local Mailpit confirmation and sign-in screens. An exclusive operator was created through the existing owner CLI and signed in/enrolled through the actual TOTP screen. Random credentials remain in protected host configuration, outside the repository and memory. No other account, source catalog record or import was changed by these setup steps.

Chrome/Playwright captures drive the real frontend and API. They use the already imported catalog, not a prototype snapshot or a replacement dataset. The isolated audit browser avoids interfering with the owner's existing Chrome navigation. Scientific/source data is not validated merely by photographing a page.

`assets/capture-manifest.json` records route, viewport, timestamp and file. Standard viewports are 1440 × 1000, 1024 × 1000 and 390 × 844; full-page images may be taller. TOTP enrollment secrets and commercial source identifiers are masked at capture. Operator account/audit tables are conservatively masked pending an own-actor-only detail pass. Audit account identities visible elsewhere are synthetic local test actors, not launch content or another person's records.

## Captured scope

| Family | Current evidence | Still required before the audit is complete |
| --- | --- | --- |
| Customer authentication | Registration, confirmation sent/accepted and sign-in; real account created and authenticated | Invalid/recovery paths, responsive overlays and complete keyboard/focus review |
| Today, inventory and schedule | Settled first-use at all three widths; separate explicit Today loading frame | Populated records, every applicable stock/protocol/dose action and dialog, validation, failure/recovery, permissions and undo |
| Profile, group and settings | Replacement images wait for the actual profile name field, owner member row and settings save control before capture | Re-review replacements, edit/save/reload, member roles/invitation, validation and denied states |
| Training | First-use list, history, social, settings and new-routine form at all widths | Actual private routine/session/set, rest/plate/history/suggestion/feed flows, privacy and failures |
| Nutrition | Diary, target, measurements and settings at all widths | Food/portion selection, real test diary entry, zero/absent data, target prerequisites and independent measurements |
| Writing, ranking and estimate | Current first-use compositions at all widths | Appropriate own-actor populated interactions and existing domain-specific acceptance |
| Operator | Sign-in/TOTP, dashboard and six available workspace families at all widths | Own-actor detail/filter/editor interactions, publication and role denial; first mitigate XNU-143 session loop |
| Public | Home, peptide catalog, DSIP, calculator, terms/privacy, unavailable and not-found at all widths | Interaction/focus/error states, blend and sparse-record comparison, public-to-customer handoff and empty catalogs |
| Model canvas | Prior code/spec review | Current visual/keyboard/error-state browser pass |
| Disabled/unimplemented routes | Availability observed from the actual menus and recorded in the capture run | Preserve their governing specification/task and planned composition; a disabled destination is not a completed feature or a reason to invent data |

No current capture proves every action, settled state, permission, contrast pair or scientific claim. Some early captures were taken before data settled; Profile/Group/Settings were replaced using explicit readiness checks. A single image cannot establish responsive data loss, persistence or a complete accessibility review. The linked component reports retain those evidence limits.

## Findings and mitigation

- [Customer component findings](customer-findings.md) compares the inspected first-use images with the accepted customer direction. Its initial pending-frame observations must be reconciled with the replacements before closing the family.
- XNU-140 tracks raw Markdown presented as finished guide content; XNU-49/52 own its import/presentation coordination.
- XNU-141 and XNU-142 restored meaningful test evidence; their patches and XNU-138 are integrated through PR 88 without changing this layout.
- XNU-143 tracks a confirmed session feedback loop: 637 successful `/v1/admin/me` reads in an audit pass, caused by expiry updates recreating the check callback. Its separate agent preserves server authority and the 30-minute idle rule with real-stack regression tests before further operator-flow review.
- The owner's guide refinement is recorded in the current widget matrix: short primary reading, rich functional/interactive illustrations and complete contextual detail, without deleting content or inventing graph values.

Next: finish actual component actions and missing states, save the evidence and reconcile every finding with its existing/new Linear mitigation. Only then prepare the complete new layout references using the accepted X-Coach identity, followed by the owner's requested review before product UI implementation. None of these audit images is offered as the new design.

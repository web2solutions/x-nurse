# Acceptance, image references and real-product evidence

- **Status:** Draft verification plan; execution results must be added by the owning issue.
- **Trace:** 009/AC-001.1–012.2, 009/NFR-001–005 and each governing domain criterion.

## 1. Required record for every page family

Before implementation, record the current route/head, screenshot, component purpose, existing actions and data fields, API contract, permissions and observed states. Mark each as visually observed, code-inspected, documented only or not yet verified. The product-wide audit is not complete while a family has only code inspection. Reuse the current matrices and update them instead of maintaining a second backlog.

Each action has a preservation row: old route/control → new route/control → unchanged domain rule → required permission → failure/recovery behavior → Playwright case → result. Record a meaningful equivalent when consolidating duplicate controls. A hidden action or retained JSON field does not establish preserved functionality.

## 2. Complete visual-reference manifest

For every concrete route in the page matrix, save full-page images under a dated route directory in `docs/layouts/`, plus focused widget images where the full page cannot show interaction details. Reuse a reference only when the route, inputs, layout and states are materially equivalent; write down that equivalence. Otherwise produce a separate image. Existing guide v2 and internal v1 images are inputs, not substitutes for missing states.

| Required artifact | What it must show |
| --- | --- |
| `desktop-1440.png` | Complete real-content page, hierarchy, every section and available action; no truncated image pretending to be full-page. |
| `tablet-1024.png` | Reflow, tables and workspace controls without overlap or clipped text. |
| `mobile-390.png` | Entire reading/action order, usable hit targets, expanded/collapsed navigation and no horizontal overflow. |
| State images | Loading, first-use empty, filtered zero results, unavailable source/media, recoverable request failure, invalid input, permission denial, pending and confirmed mutation, as applicable. |
| Interaction images | Dialog open/error/success, selection/context details, measurement, chart tooltip and textual alternative, fullscreen, guided steps and undo when applicable. |
| `manifest.md` | Route, viewport, locale, code/API/seed revision, non-sensitive record identity, state, requirement IDs, input/control exercised, asset provenance, owner-review status and missing evidence. |

Private-page screenshots use dedicated authorized test accounts and isolated records. Do not commit credentials, tokens, actual patient/member records or confidential source identities. Public references use imported published products; synthetic records may test edge cases but are labeled as test evidence and never presented as launch content.

Do not claim an image is interactive. Reference images describe states; a separate browser run proves the transitions. The final review opens the current product at its actual routes, accompanied by the saved reference index.

## 3. Widget and journey acceptance

| Slice | Meaningful acceptance before Done |
| --- | --- |
| Catalog/discovery | Actual published counts, categories/search/filter combinations, reversible filters, empty/404/nav/sitemap behavior required by 005, preserved return state and valid product links. No empty-space filler chart or fake count. |
| Full guide | DSIP fields reconcile to persisted imported data, selected language renders once, content is formatted/sanitized, index only links to present regions and all available rich sections remain reachable. Repeat with a blend and sparse record. |
| Molecular workspace | Calculated 3D opens first when identified coordinates exist; orbit/pan/zoom/center visibly change the model; atom/bond/residue selection changes actual context; measurement uses source coordinates in Å and is invariant under render scale; styles/hydrogen/labels act on geometry; FPS is measured; fullscreen and source switching preserve usable selection. Keyboard and text/2D fallbacks work without WebGL. No success toast substitutes for these effects. |
| Preparation/calculators | Input edits update one shared computation, syringe illustration and textual units consistently. Zero/negative/non-finite/ambiguous values block invalid results with a next step. mg/mcg/mL/U-100 conversions and blend components match existing domain rules. Catalog dose never prepopulates the user's dose. Inputs remain local. |
| Dose/cycle/research | Every value/phase/study is tied to stored content, with units and limitations. A table matches the same series as a chart. No random waves, invented durations, empty "beginner/moderate/advanced" tables or unsupported causal claim. Estimates distinguish quantity from price/offer. |
| FAQ/relations/references | Search/filter changes actual results; unique question links open/focus the correct answer; copy reports success only after clipboard outcome; blend selection and related links target the correct identity. One reference registry preserves scientific publications and community classification. |
| Today/inventory/schedule | Authorized member can create/update and reload persisted records; confirm/reject/undo, historical batch and stock transitions preserve all domain constraints. Recurrence/timezone and alternate member views remain correct. Double-submit and failure do not create silent duplicates or lose input. |
| Training | Existing routine/session/history/social/settings actions remain available. Draft and ineligible sets are excluded correctly; prior sets never silently prefill; load suggestions require explicit acceptance; timers and plates use actual state; media permissions and follow/share restrictions remain enforced. |
| Nutrition | Food search, scaling, diary edit/delete, targets, measurements and supplements persist through real API/Postgres. Zero stays zero; absent stays absent; 100 g/serving basis is explicit; no scoop substitution or double-counted protein. Private dietary data remains private. |
| Remaining customer families | Real protocol lifecycle, progress/photos, labs confirmation, simulator, alerts, orders/receipt/stock, sharing/iCal, exports and deletion meet their own 001 ACs. A ComingSoon screen is never marked delivered by styling it. |
| Operator | Roles determine allowed actions at server and UI. Save/preview/publish/history/restore, field provenance, conflicts, rejected imports, audited sensitive reveals and source failures are distinguishable. Test denied roles and preserve input after failed save. |
| Model canvas | Entity/filter/relation selection, zoom/pan, fitting, source and unreadable-file errors remain usable; keyboard access and visible focus have equivalent results. |

These are verification obligations, not replacements for approved ACs. The explorer additions stay gated by their draft amendment and clinical content by XNU-104.

## 4. Cross-surface review

At 1440/1024/390 px, and at 200% text zoom, inspect long product names, translated text, number units, validation and every overlay. Verify no horizontal page overflow, clipped menus, covered headings, inaccessible nested scroll regions or controls off screen. Section navigation wraps or becomes a labeled chooser. Preserve native page scrolling rather than hiding overflow.

Check keyboard order, visible focus, semantics, accessible names, dialog focus trap/restore, Escape, status announcements and selection state. Verify WCAG 2.1 AA contrast using actual foreground/background pairs, including official blue controls. Respect reduced motion; no information depends on color, hover or animation alone. Fixed labels work in PT/EN; fallback content is understandable and selected once.

Public pages retain SSR text, correct headings/canonicals/hreflang/Open Graph, valid sitemap/robots and non-indexing of absent/draft/private pages. Lazy-load heavy 3D only where needed without hiding primary content behind WebGL. Optimize actual artwork sizes, give dimensions and useful alternatives. Reuse available approved media only after subject, rights and relevance checks; generate missing explanatory assets instead of repeatedly using the same generic molecule.

## 5. Test execution and release evidence

Write the failing acceptance test before code. Unit and integration checks establish arithmetic, schema/sanitization and transformation rules; they do not finish the UI task. Run real-screen Playwright tests with the real API and an isolated database. Public read tests verify rows persisted through the existing import/editor path; mutation journeys also verify reload/database effects and failure/authorization paths.

Record exact commit, seed hash, migration state, suite/filter, command, allocated isolated environment and results. Test assertion must observe the resulting value or persisted behavior; avoid tests that only count cards, test IDs or source-code strings. Keep fake APIs/identities/runtime fixtures out of modified paths. Missing imported fields produce an actionable compatibility finding for the data owner, not a hand-written frontend fallback record.

This documentation-only step does not rerun unchanged product suites or claim new E2E results. Baseline evidence: production site build passed; live public home/catalog/DSIP inspection completed; current integrated CI reported successful E2E and a failing web cycle-estimate typecheck tracked in XNU-138. Recheck latest-head CI before any merge.

Each product PR requires current-base rebase, a peer review of the exact head, no unresolved must-fix findings/threads and green latest-head CI including real Postgres. Merge through PR to `main`, then fast-forward `dev` without force. If integration advances, regenerate evidence affected by that change; do not rerun unrelated suites solely to accumulate test counts.

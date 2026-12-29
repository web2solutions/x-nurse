# Plan 009: Interface experience across product surfaces

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Codex
- **Last updated:** 2026-12-27

## FR-030 stored record on each desk

The owner approved the domain redesign on 2026-12-27. Each desk shows the stored record, names a missing fact, and does not cut stored text. Contextos shows cycle, complaint, sex, and mitigation. Stacks shows the stored summary, members, phases, and doses, and the only write stays the control mark. Provenance names the open fact. The operator does not invent a mitigation. No schema change.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner authorized continuation after the spec review. |
| II. Spec is source of truth | Pass | Domain behavior stays with specs 001, 003, 004, 005, 007, and 008. |
| III. Testable requirements | Pass | Each functional requirement has acceptance criteria. |
| IV. Traceability | Pass | The coverage table and tasks cite the relevant IDs. |
| V. Explicit uncertainty | Pass | The plan does not fill unspecified domain data or media rights. |
| VI. Health data is sensitive | Pass | Authorization, encryption, deletion, and storage follow governing specs. |
| VII. Simplicity | Pass | Extend the shared UI package and existing applications without a new service. |
| VIII. Decisions are recorded | Pass | Decisions 0005 and 0008 apply. |
| IX. Public artifacts stay neutral | Pass | Public content and versioned artifacts do not identify confidential references. |
| X. Linear is the task source | Pass | XNU issues track work; the tasks file traces requirements. |
| XI. Code standard and security | Pass | Classes outside React, ports at boundaries, and ASVS L2 apply. |

## 2. Approach

First reconcile this plan with the current Linear milestones and the merged versions of the
domain specs. Inventory each existing page and component against 009/FR-012 and the governing
spec before changing that slice. Reuse the current `packages/ui` exports, add or consolidate
components under `packages/ui/src/components/UI/`, and preserve compatibility as stated by
decision 0008. Keep Next.js server-rendered content separate from interactive client components.

Deliver the site, customer, and operator screens incrementally with their existing domain
tasks, using real API contracts and Postgres data. Training and nutrition use the current
integrated 007/008 baseline and coordinate with their current Linear owners; the historical
PR 16 prerequisite is satisfied. A mobile layout is designed from the same component purposes; a store application
is a separate later delivery. The model canvas retains spec 004 behavior.

Generate or select media only when it clarifies a screen; verify rights, actual subject, contrast,
and accessible alternatives. Do not ship a generated depiction as an identified molecule or use
exercise media without the rights required by 007. Do not use illustrative statistics or sample
records in runtime paths. Keep data returned by the server separate from display-only examples.

## 3. Requirement coverage

| Requirement | Design element | Verification |
| --- | --- | --- |
| FR-001 | Shared visual tokens, identity, public copy | Real-surface visual review, contrast, and attribution check; AC-001.1 |
| FR-002 | Public, customer, and operator shells with responsive navigation | Desktop and narrow-screen flows; AC-002.1 |
| FR-003 | Shared action, heading, field, feedback, and status components | Cross-surface interaction checks; AC-003.1 |
| FR-004 | Public catalog, guide, comparison, content, calculator, and link compositions | 005 acceptance tests on the real stack; AC-004.1 |
| FR-005 | Customer page families mapped to 001 | Schedule and inventory flow on the real stack; AC-005.1 |
| FR-006 | Operator page families and role-aware presentation | Allowed and denied role e2e; AC-006.1 |
| FR-007 | Training and nutrition compositions after their prerequisites | 007 and 008 e2e; AC-007.1, AC-007.2 |
| FR-008 | Loading, validation, empty, denied, failure, and success components | Real API error and success e2e; AC-008.1 |
| FR-009 | Media, labeled graphs, and accessible tabular alternatives | Visual and accessibility checks; AC-009.1, AC-009.2 |
| FR-010 | Existing audience and privacy controls, informational notice | Access and data-leak e2e; AC-010.1 |
| FR-011 | Existing model canvas controls and error panel | 004 regression tests; AC-011.1 |
| FR-012 | Component inventory in the spec and per-slice audit | Page-to-component review and keyboard checks; AC-012.1, AC-012.2 |
| FR-013–018 | [Approved explorer](amendment-molecular-explorer.md), source-bound inspection and camera | [Guide plan](public-guide-plan.md), AC-013.1–018.2, including unusable input and recovery |
| FR-019 | The operator menu groups Nutrição, Farmacologia, Medicina esportiva, and Controle de danos. Each subdomain has its own desk. Lists and sheets follow the stored record the member uses. Unshown facts stay on save. Previous addresses redirect. The peptide list shows the vial use. | Domain menu, desk, sheet, and redirect checks; AC-019.1 to AC-019.20 |
| FR-020 | Each product domain has a BI dashboard. It opens with the catalog records the household already uses, then lists the catalog outside that use. Aggregate counts only for household use. A name opens the record. A count opens the filtered desk. A gap lists the records that lack the fact. Pharmacology stock is split by the use of each type. No member identity, dose, load, or health datum. | Domain BI checks; AC-020.1 to AC-020.17 |
| FR-021 | Error Provider keeps a screen failure on that screen. The menu and the session stay. The message names the failure and the next action. | Render-failure and message checks; AC-021.1, AC-021.2 |
| FR-022 | A long backoffice screen shows one section at a time. The catalog desk opens on the list. Provenance groups issues under the product. Dashboards, product sheets, and harm-control contexts use the same split. | Tab and provenance-group checks; AC-022.1 to AC-022.6 |
| FR-023 | Each domain desk shows the stored values and the fields of that use. Provenance confirms a value. Exercises, programs, and contexts use the rich grid. | Enterprise desk checks; AC-023.1 to AC-023.8 |
| FR-024 | Each desk uses one work shell and one rich grid. A cell names the fact in plain Portuguese. The stored route and the source key stay on the open record. | Desk shell, route, gap, provenance, launch tab, and context table checks; AC-024.1 to AC-024.6 |
| FR-025 | Each list cell shows the use fact with its unit. A list gap is a short mark. The stored key stays on the open row. A normal state stays off the list. | Food, peptide, steroid, exercise, and context cell checks; AC-025.1 to AC-025.6 |
| FR-026 | The desk table fits the work area. Food use columns stay on the screen. The open food row opens on Dados. Class, half-life, and cycle read on one line. | Food fit, open-row, steroid line, and peptide half-life checks; AC-026.1 to AC-026.5 |
| FR-027 | No stored text is cut. Each use cell shows the value and the state. Category and record state return to the list. A click on the state opens provenance. | Abacate state, provenance click, Oxandrolone full text, and BPC-157 half-life checks; AC-027.1 to AC-027.5 |
| FR-028 | A click on a datum state opens the panel of that one fact, outside the scrolling table. The catalog provenance tab lists products. The product sheet shows one fact at a time. | Abacate glycemic and calorie panels, BPC-157 route and half-life panels, catalog product list, and sheet fact checks; AC-028.1 to AC-028.7 |
| FR-029 | A data read shows the skeleton of the coming layout and a progress bar that names the read, with no invented percent. | Food, peptide, provenance, sheet, and session loading checks; AC-029.1 to AC-029.6 |
| NFR-001 | Accessible controls, focus, semantics, and contrast | Automated and manual WCAG 2.1 AA review |
| NFR-002 | Existing i18n package for fixed labels | Representative flows in EN and PT |
| NFR-003 | Existing public rendering, metadata, and budgets | 005 SSR, SEO, and performance checks |
| NFR-004 | Existing authorization, health-data encryption and retention | 001, 002, 003, 007, and 008 privacy checks |
| NFR-005 | Real UI to API to Postgres verification | Playwright in the real stack, with no runtime fixtures |

## 4. Data model

No new persistent entities, fields, or migrations. Domain records, launch state, privacy,
and schema prerequisites are defined by their governing specs. Charts display only values
returned or derived according to those specs; absence is not converted to zero.

## 5. Interfaces and contracts

The public, customer, and operator apps consume existing typed contracts. The public
calculators retain the local-only behavior required by 005/FR-011. The UI package exposes
reusable presentation components and preserves existing exports. App-specific adapters own
navigation, data loading, and errors; the backend remains authoritative for permissions and
state transitions. Component names and props are determined from the page-by-page audit.

## 6. Security and privacy

No new authorization mechanism. Public pages use no browser storage or customer session;
the customer PWA caches only the static shell; health records do not enter client storage or
logs. Operator actions and reveals follow role, confirmation, and audit requirements.
Generated or illustrative media never contains actual personal or health data.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| UI implies invented data or clinical advice | Empty and unavailable states, source labels, and the required informational notice; test against actual records. |
| Shared UI exposes private operator or member data | Presentation receives only authorized API responses; test denied roles and sharing boundaries end to end. |
| A package move breaks active work | Preserve exports; migrate by slice after coordinating with Linear and other agents. |
| Client boundaries degrade public rendering | Keep server-renderable components outside the client-only entry points; run SSR checks. |
| A conceptual screen is mistaken for a complete implementation | Close tasks only on real UI, API, and Postgres Playwright proof. |
| Training or nutrition starts before the foundation | Wait for the approved spec changes and their named S1–S3 and job prerequisites. |

## 8. Decisions

[0005](../../decisions/0005-web-platform-and-code-standard.md),
[0008](../../decisions/0008-shared-interface-composition.md), and
[0007](../../decisions/0007-x-coach-domain-extension.md).

## 9. Rollout

### Public visual review and explorer recovery (XNU-232)

The [theme](../030-color-system/spec.md) landed under XNU-330.
Review the integrated site with the owner before recording visual acceptance. Keep the
cross-surface review separate from automated checks of color, layout and interaction.

Use the existing public guide browser tests for AC-017.2 and AC-018.1. Publish an
unreadable structure with a readable sequence. Show the sequence and an explanation
without offering a camera or a measurement. With valid coordinates and a failed WebGL
context, retain inspection, measurement, sequence and retry. Enable camera actions
again only after the renderer recovers. Check both paths on isolated Postgres.

### Current-baseline delivery amendment (2026-12-09)

[The complete delivery plan](../../../docs/plans/design-delivery-2026-12-09/plan.md)
is a Draft amendment under XNU-139. It reconciles prior approved guide/customer references,
the integrated product and other agents' current work. Its page/component, widget, data and
acceptance matrices replace stale delivery assumptions, not approved domain behavior.
The existing development exporter-generated seeds are the required input; do not create a
parallel data pipeline. The [molecular-explorer amendment](amendment-molecular-explorer.md)
and ADR 0015 were approved on 2026-12-09. That approval does not cover clinical guidance.
Target `dev` through a reviewed pull request with green CI. A separate release request
is required to promote `dev` to `main`.

### Public illustration and interaction wave (2026-12-08)

Under 009/FR-003, FR-008, FR-009 and FR-012, enrich existing public routes without
changing domain contracts. Home uses an accessible feature explorer with conceptual
diagrams; the calculator diagram derives exclusively from the user's inputs. Catalog
category distributions use actual published counts. Product and legal reading gain
section navigation. Nutrition and training visuals use their existing labeled values.
Unknown values remain absent, invalid calculator inputs suppress results, and native
disclosures preserve server-rendered content. New page presentation components live in
`apps/site/src/components/UI/`. Preserve every current action and textual alternative.

Verify calculator arithmetic/invalid states, explorer keyboard controls, anchor links,
mobile overflow and chart alternatives through browser tests. Run tests against an
isolated database only; the integrated XNU-135 harness creates and migrates the database
for the selected offset and refuses the shared development database. XNU-136 includes
public TSX in root lint and adds the site compiler to the pre-push gate. Rebase resolutions
retain 005/AC-002.4: empty catalogs have no listing page or navigation entry.
The e2e harness can select a prebuilt site with `E2E_SITE_PRODUCTION=1` to validate the
production artifact when the development compiler stalls. API, database isolation and
browser assertions remain identical; build the site before selecting this mode.

CI validation follow-up (XNU-52; FR-001, FR-013, FR-018, NFR-001 and NFR-005):
the browser job builds the public site with webpack and runs that production
artifact, retaining real API/Postgres and every molecular pixel, rotation, FPS and
scroll re-entry assertion. Build-time public origins must match the selected
suite: the empty-catalog suite adds 40 to the API, customer and site ports and
therefore receives its own production build before starting its isolated servers.
Only the site child uses production Node mode; API test configuration is unchanged.
Normalize both CSS quote styles when comparing font-family names across platforms,
while retaining loaded FontFace, weight, accented-text and contrast assertions.

XNU-137 mitigates a current-base test conflict between XNU-117 and XNU-123. The calorie
correction regression must use an explicitly imported snapshot; manually created foods
still have no imported snapshot. Change only that fixture, retaining every assertion and
all runtime behavior. Verify the focused regression, complete unit/coverage gate and
existing real food-provenance browser flow before integration.

No independent schema migration or new feature flag. Roll out each screen with its governing
domain slice and preserve the existing launch switch for training and nutrition pages. Rollback
uses the previous frontend deploy; data and contracts remain governed by their original specs.

## XNU-232 · FR-013 and FR-017

Exercise AC-013.2 through the existing public guide contract. When a calculated
model also has a PDB identifier, present the citation as a separate source with
no local coordinates. A PDB identifier alone proves neither experimental origin
nor the existence of a second model. Do not fetch a structure, copy coordinates,
or expose import metadata. Switching away unmounts the renderer and clears
inspection state. Switching back creates one renderer. Check keyboard focus,
sequence access, API projection and unchanged source data through Postgres.

For T-009, verify the no-route guide step shows its own inline SVG with text,
not a remote photo or a syringe. Check the local guide registry separately.

WCAG 2.1 AA label-in-name applies to sequence buttons. Preserve the visible code
and position in each accessible name before the full residue description.

### PR 350 review completion (XNU-522, 2026-12-28)

Apply the latest approved presentation rule when FR-025/026 and FR-027 differ: stored
record state, category, and full text stay visible. Keep the real recipe-review desk
from spec 037. Rebase the operator changes onto the static-site/cache baseline without
losing its Site desk or shared browser helpers.

Repair explicit false saves, one frequency control, omission-preserving peptide writes,
the list-preserving one-fact panel, complete stored context and product facts, finite
paging, and the outside-use record lists (FR-019, FR-020, FR-023, FR-028, FR-030).
Extend the existing desk and session Playwright suites with stored records and persisted
write/reload assertions. Error-boundary unit tests cover rendering throws; browser
acceptance covers real API refusals and recovery, without substituting mocked routes
for the required UI/API/Postgres path. Keep the 99% gate and real-Postgres CI merge gate.

Current-head review follow-up (T-029): category choices use the existing all-product read as negative usage evidence, never invented category ownership. Offer current-domain categories, the saved category, and categories unused by every domain. If usage cannot be read, preserve only the saved category. Keep catalog readers outside writer-only provenance: their states remain visible without a dead action. Preserve monograph dash behavior required by FR-025, and the stored empty class identity.

T-030: category usage is catalog metadata, independent of the interface language and chosen product type. Refresh it for the operator or record address without clearing a valid in-flight selection. Translate read errors at render time rather than making translation a fetch dependency. This preserves the existing unsaved-draft behavior of 003/FR-006 and the fail-closed category default of T-029.

T-031: replay the failed CI coverage shard without the privacy log filter, persist raw output outside the repository, and correct stale screen navigation rather than extending a timeout. The current nutrition collection is titled Cozinha, and its recipe catalog is a labelled subtab. The acceptance assertions keep the real logged meal and both occasion records.

Follow-up evidence (2026-12-28): the original category-loss browser case fails on 3216d4fc and both create/edit cases pass after T-030, with the edited category read back from Postgres. Local full Bun workers pass 1703 and 1733 cases; their disjoint 314-file inventories cover all 628 test files. Combined real LCOV passes the independent 99% gate at 134353/135646 lines (99.05%), with 1162 executable and 15 type-only files. T-028 and owner acceptance remain open, and the later exact commit still requires one provider’s complete checks/e2e/zap gates.

T-032: use the same effective product type for the visible sheet and submitted optional domain fields. Treat a successfully saved/restored product as the new preparation/syringe baseline, clearing their change markers only when that accepted record is applied. Read the product and associated evidence by session/record identity, independently of translation; translate read failures when rendering. A language switch must not cancel evidence reads or replace unsaved form fields. Writes retain the existing modal and disabled-field protection until their accepted reload finishes. Verify domain-preset creates, restore followed by another save, and delayed real evidence responses across an edited-sheet language switch through the browser/API/Postgres.

T-033: keep the existing unsaved-navigation decision in the editor and key its working instance only by the route record id. Accepted navigation to a different record discards all old record-specific state and renders the existing initial loading state; cancelled navigation preserves it. Do not key by locale, hash or preset query, which would bypass the current pathname-based draft guard. Verify native history navigation with delayed real product reads and a subsequent write to the destination record only.

The T-032 real reload regression also exposed an adapter boundary: a new operator preparation was stored as a sparse guide and omitted by the existing typed API projection. When writing preparation, retain the established guide envelope with empty collections/nulls for absent sections, preserving all existing stored fields. This adds no source claim or scientific value; it makes the stored operator fields readable through the existing contract and version snapshots.

T-034: associate write-result UI/navigation with the originating editor lifetime. A server write already submitted may complete after an explicit discard/navigation, but its obsolete editor must not replace the current route or UI. Verify with the real delayed create and the existing disabled fieldset and leave confirmation.

T-035: the failed CI browser case identifies AC-022.2, but privacy-safe artifacts carry no assertion body. Its old readiness check proved only global BPC sequence presence, while earlier browser fixtures replace that product and its guide. Give this criterion a unique product with two actual import contributions and retain the exact conflict/value/source assertions, rather than resetting shared data or accepting a weaker state.

T-036: the existing syringe input contract makes each field optional. Apply only submitted keys within a non-null syringe, retaining stored omitted keys such as targetUnit and dosesPerVial that the current form does not expose. A submitted null still clears the syringe and an explicit visible blank/null still clears that supplied field. Retain all other guide sections and source metadata.

T-032 read-lifetime audit: product/provenance/history are invalidated and refreshed by an accepted snapshot write. Categories and citations belong to the record/session read instead: a same-record draft save must not abandon a delayed citation response. Extend the delayed browser regression to save successfully while citations alone remain pending, then release the real response and require the loading state to finish.

The T-035 ordered browser run also exposed a support-test selector matching any name containing BPC-157. Bind that criterion to the exact BPC-157 record link, retaining its stored route/state and read-only assertions, so an independently named fixture cannot satisfy or duplicate the selected record.

The ordered run additionally caught two edit fixtures assuming that an undocumented q query searches the desk. It does not initialize the visible search field. Drive Buscar neste catálogo explicitly before selecting the owned record; retain finite paging and the same persisted-value assertions without adding an unsupported runtime query contract.

T-037: the exact published cold replay exposed that the new id-keyed editor can lose the create-success message. Previous fast assertions could observe the source editor's brief message before navigation. Pass only the accepted product id as a semantic success receipt in navigation state; the destination still fetches all product data through the real API, keeps its initial skeleton until that read completes, shows the receipt only for its matching loaded record, and consumes state using replace. A subsequent reload or history visit must not replay the message. Retain the active-editor guard before navigating so an obsolete completed create cannot deliver a receipt into the operator's current route.

T-038: preserve native required and pattern constraints while keeping inactive tab fields mounted. A native invalid capture reveals the existing field tab and focuses/reports that control; no required control is disabled or bypassed. The form capture uses actual native control order and the existing tab/error presentation; the browser verifies first ownership and the subsequent real persisted write.

T-039: one untagged read-error slot cannot represent independent categories/product/citations/provenance/history results. Keep errors by read channel, label them for the operator and clear only when that same guarded read succeeds. An accepted PUT does not itself repair any read. Product/provenance/history reads refreshed after save can clear their own recovered errors; categories and citations that were not re-read retain their actual error. The real browser scenario uses valid lower-privilege credentials to receive actual API refusals, then repairs only provenance, verifies the saved name in Postgres, and requires the citation refusal to remain until a real successful reload.

The T-039 focused suite exposed an old retry assertion that deliberately failed the history read but required every read-error string to disappear. Keep the pending-publication notice, saved version list and successful product/provenance retry assertions; now require exactly one labelled history error while that read still fails, then require it to disappear only after the later actual history recovery.

T-038 order/feedback proof: React can run the focusing effect between invalid events when the target tab is already visible. Select the first form control that willValidate and is actually invalid, independently of whether the focus ref has been consumed. Keep the existing six-form Tipo-focus assertion and the unit's later invalid event. Because invalid capture suppresses the browser popup, every constrained shelf/cycle/frequency Field receives its existing translated fieldError. The browser checks out-of-range 3651 shelf days from another tab, visible focus/error and zero write, then a corrected 30-day value in the actual API. Limits remain unchanged.

T-040: replaying the failing CI shard locally exposed an independent catalog-domain race. The real blend response included the created record, but older peptide reads applied afterward to the reused component and left the blend list empty. Give each load a generation tied to the active domain/session and invalidate it on dependency change, unmount or a newer refresh. Guard every subsequent product/category/usage/BI write, failure and reading completion. Preserve the current domain rules and prove a deliberately delayed real read cannot overwrite the destination screen. The original delayed-create CI failure remains a separate diagnostic until its exact assertion is reproduced.

T-041: the originating editor's passive unmount cleanup is later than an accepted discard decision. A pending router loader can keep the source editor mounted after proceed starts. Close that editor's write-result lifetime in the confirmed-discard handler before proceed, while Cancel keeps it live. Test a held destination loader with the real create response and retain the existing real browser completion/destination/SQL proof. This independently reproducible lifetime edge does not establish the cause of the sanitised CI delayed-create failure.

T-042: the site-cache fixture signs in through page.request to publish setup data, then explicitly chooses another operator in the same browser context. The real renewal cookie correctly resumes the first session before its old sign-in helper can fill E-mail. Clear only that fixture context's cookies before the explicit operator switch; keep runtime renewal unchanged. Follow the current category dialog and await its actual creation result before navigation. Preserve cache-on, both production instances, persisted reads and every original assertion.

T-040 locale/write boundary: the active domain and operator identity own the load lifetime. A language change or access-token rotation of the same operator must not invalidate the legitimate completion refresh of a pending row write. Keep the latest session token for subsequent reads and translate stored read failures when rendering. Prove a real row PUT held before the server while the locale changes, then require both its stored value and refreshed visible row. A destination domain's pending read must display its own loading state without editable foreign rows.

T-043: an initial product GET refusal currently leaves only an alert. Retry starts the existing guarded record/session reads again, keeps the product error while showing the pending skeleton, clears it only after the successful product read, and applies the record only after the real successful GET. Keep dirty/snapshot/lifetime protection and all independently failed channels intact. The browser receives an actual role-denied response, retries without navigation, observes the pending skeleton and completes the existing persisted edit/recovery flow.

T-044: support has the approved catalog-read grant, including stored citations and publication versions, while imported-field provenance and import runs remain writer-only. Render those two existing read-only cards in the existing Guide section for catalog readers; writers keep them in Provenance. The backend grants, private queries, confirmation and restore controls remain unchanged. Verify a support operator through its real mandatory second factor and stored records.

T-046: publication validation correctly renders a global refusal and an inline field error. The previous broad getByRole(alert) selector now matches both. Refine only the fixture's target and strengthen its field and stored unpublished-state assertions; keep both runtime errors, all constraints and the original browser identity.

T-045: an unavailable all-product usage read must preserve the fail-closed saved-category default and explain the limited choices. Give that failure its own owned snapshot, independent of the later BI result, render a writer-only warning and retry the real read while keeping the current domain's grid and inline draft. Only that query's actual success clears its warning.

T-045 sheet metadata boundary: the product sheet's all-product usage query also needs its own retry. Keep that retry counter and loading state separate from the primary product/evidence generation so it cannot rehydrate or abandon the operator's unsaved name, category or preparation. Keep the actual failure until its GET succeeds, show the category progress state while pending, and retain the same saved-category fallback. Extend the real category recovery browser flow through the full sheet and verify the explicit subsequent draft save in Postgres.

T-049 — history read ownership (009/FR-029, 003/FR-009): separate publication-history request revisions from the product/provenance snapshot. Each accepted existing-record write starts its real history refresh even if the following product reload fails. Only a newer history request or editor lifetime cleanup may discard an older history result. Preserve existing rows, channel-specific errors, save locking and real retry behavior. Prove the held history GET / accepted save / actual product-read refusal boundary through the browser and Postgres before considering the correction complete.

T-047 — per-desk search (009/FR-019, FR-024): bind the current catalog search to its own URL search parameter. A domain link opens its own unfiltered desk; history navigation restores that entry's actual search. Preserve existing fact/tab parameters and the domain-owned request/snapshot protections. Prove real destination rows, unchanged save/API/SQL assertions and Back/Forward search restoration in the existing domain navigation browser flow.

T-050 — independent operator sessions in acceptance (003/FR-004, FR-033): the invitation/regrant/deactivation browser flow represents two people and must give the invitee an independent BrowserContext. Keep the administrator context and prove its real same-operator renewal in another tab. Preserve all original invitation, role, reused-link and deactivation acceptance, native two-factor enrollment and timeout; do not clear shared cookies or change runtime authentication.

T-051 — public legal-state acceptance (005/FR-015, 009/AC-012.1): validate the real typed legal API response before asserting the site's required draft or official-publication presentation. A published version legitimately replaces the draft's section navigation; retain 404 recovery and check all official paragraphs and the published version. The browser must pass against both actual persisted states. Runtime behavior stays governed by the approved legal-publication contract.

T-052 — same-desk search/filter composition (009/FR-019, FR-024): retain the address-owned search when the current desk's count links add a gap filter and when its clear-filter control removes that filter. Compose only the search into those existing same-desk destinations; do not carry it into another domain. Extend the existing navigation acceptance without removing any previous assertions or changing its title/timeout.

T-050 positive deactivation control: after the support role is granted, perform real UI sign-in and second-factor enrollment before testing session revocation. Verify the same protected endpoint returns 200 with that newly issued credential before deactivation and 401 afterward, then retain the original Audit UI redirect. This distinguishes deactivation from the existing mandatory-MFA role-change refusal; no authentication runtime or credential policy changes.

T-053 — preserve a category working copy through metadata changes (009/FR-019, FR-029): keep a nullable draft carrying its actual known category identity/label, independently of incoming Product objects. A failed usage read or a successful read that makes the draft ineligible keeps the selected option visible but blocks submission until it is valid or explicitly replaced. Initial failure without a draft remains saved-category-only. Reconcile the draft functionally only when the saved category confirms the same id; preserve newer edits during pending writes. Validate at submission and again after confirmation, and remove the empty FormData-to-saved-category fallback. Prove real failure/recovery, retained name/preparation/table and final accepted API/Postgres values; assess the equivalent sheet boundary before broadening the change.

T-054 — preset acceptance response lifetime (003/FR-006, 009/FR-019): the real preset-create browser proof must wait for the created sheet and consume a matching successful GET body before another navigation discards its response resource. Preserve every preset/preparation/syringe/cycle and SQL assertion, original title, timeouts and runtime; reproduce the prior ordered browser prefix and verify the corrected case.

T-055 — contract-valid owned office-desk fixtures (009/FR-030, AC-030.7):
reproduce the readiness boundary where an exact SQL sequence survives in a
partial guide but the real controller omits that contract-invalid guide. A
controlled local probe restores any shared row exactly after the RED receipt;
it does not identify the historical CI writer. The permanent criterion uses a
uniquely identified real BPC record with the complete committed guide validated
by peptideGuideSchema, verifies its real typed GET and persisted facts, and
scopes the sequence/preparation assertions to that record and named fact.
Create and remove only owned fixture rows. Preserve every original assertion,
actor, title and budget; do not weaken the controller/schema, deduplicate UI or
use first() to conceal ambiguity. Confirm the complete affected browser file
and forward the reviewed test-only correction to canonical PR 363.

T-055 complete-file follow-up (009/AC-020.3, AC-020.7): the owned monograph
criterion must explicitly store its intended oral route instead of inheriting
the route of an arbitrary supplement selected with LIMIT 1. Confirm the
divergent route in the real failed trace, set that fixture field only and retain
its scientific-name, no-reconstitution, units and monograph assertions. Product
runtime, controller/schema, actor and budgets remain unchanged.

T-055 name-isolation follow-up: the owned fixture must also have its own visible
name, without the shared BPC-157 substring. While both real rows coexist, prove
the unchanged shared exact-name locator has cardinality one, then find the owned
row by its id and require its actual unique name before checking the canonical
guide facts. First reproduce cardinality two with the original owned name.
Retain the complete guide, typed GET, all original acceptance assertions and
budgets; the correction changes only fixture identity and prevents interference
with other files that still open the shared record by its exact name.
The row filter must retain both the identity href and that actual display name
after expansion: the detail's separate open-sheet link carries the same href.
Prove the summary row remains unique before and after opening its facts.

T-056 — later food-read coverage failure (009/FR-029, AC-029.6): start from the
exact JUnit testcase identity and the frozen provider order where needed.
Reproduce and identify the failing selector/state transition before choosing a
correction to the fixture or approved runtime behavior. Preserve real reads,
existing rows while refreshing, the visible later-read bar, strict selectors,
and all timeout/retry budgets. Validate the bounded mitigation with a controlled
RED/GREEN and affected regressions; any product behavior change also needs its
real screen/API/Postgres acceptance. Do not infer a cause from the sanitized
helper stack or a passing isolated replay, and retain the new provider gate.

T-056 controlled ordering mitigation: a real-API regression holds the second
foods GET and then releases the older BI response; the old read currently
removes the bar while the new read is still pending. Give each NutritionAdminPage
read an owning generation/lifetime. After each awaited foods/BI result and in
catch/finally, update state only while that read still owns the scope. Preserve
the stored rows during refresh, every real call and the existing budgets. Prove
this exact ordering in the controlled API unit and through the actual browser,
API and Postgres. This reproduction establishes a stale-read ownership defect,
not the historical provider's precise request ordering.

T-056 accepted-write lifetime: scope the owning lifetime by operator email and
keep current session/token, translation and usage-filter inputs in a ref. A load
callback remains stable within that scope and reads the current inputs; refresh
effects still react to their changes. A write accepted for the same operator
must therefore refresh the current language/filter view even when its callback
was captured earlier. Another operator or unmount invalidates the old scope.
Extend real browser acceptance with a held POST, a language switch before its
response and a verified current-view reload after success, alongside the held
BI/foods ordering. Preserve policy, API calls, stored rows and all budgets.


T-057 — owned feedback text acceptance (009/FR-030, AC-030.9, XNU-522):
The existing acceptance assumes a particular global seed message is present in
the default new-state list. Catalog readiness does not prove that precondition,
and the demo feedback seed intentionally skips a nonempty feedback table.
First preserve a conclusive original focal result, then prove the boundary with
a controlled state change of only the expected local fixture and restore it in
finally. Do not attribute an unobserved historical writer or change runtime,
filters, list bounds, titles or timeouts. Establish an owned new feedback record
through the real member API, retain the original message plus a unique suffix,
materialize and validate the real support GET, assert its full stored text in
the exact row, and remove only the owned record. Preserve every editorial,
account, audit and support fact assertion. Run the full affected browser file.

T-058 — owned route-conflict acceptance (009/FR-028, AC-028.3; XNU-522,
XNU-489): audit the ten office-desk-030 criteria against their actual fixture
preconditions. The selected-route criterion currently opens the shared BPC-157
record, while catalog readiness proves neither its stored route nor its two
source contributions. Preserve the provider's exact failure identity and prove
this boundary using real SQL, the typed provenance API and the browser in the
agent-owned isolated database. Restore any controlled shared-row change exactly
in finally; do not attribute a historical writer or interleaving. Distinguish
missing source data from a rendering defect before choosing a correction.
Use the existing real snapshot/guide importer pattern to own SubQ and
subcutaneous contributions under a unique slug and visible name. Verify the
stored route, conflict outcome, source classes/keys and chosen state against the
typed read. Keep the fact title, list-mounted and address assertions, source
literals, actor, baseline test title and original budgets. Remove only the
created fixture and its owned dependent rows. A missing fixture precondition
does not justify runtime or normalization changes. Run the focal RED/GREEN and
complete affected file, then obtain independent review before a single
consolidated publication. Public and panel bytes remain unchanged.

T-058 bounded audit of the ten office-desk-030 criteria:

| Criterion | Actual precondition and isolation | Disposition |
| --- | --- | --- |
| AC-030.1–4 context facts | Canonical named context/stack records, then the real blank form. The criterion does not write these records. | Retain full literal assertions; the bounded named-identity search found no external direct named mutator. This is not a guarantee against every broad import. |
| AC-030.5–9 catalog facts | T-055 owns the complete guide and checks SQL plus its typed product read. Other named catalog gaps, food, exercise and program facts are canonical reads; fiber/preparation values come from SQL. | Retain the existing owned guide, exact facts and gap assertions. No additional concrete mutation or failure was demonstrated by the bounded audit. |
| AC-030.9 editorial/account/feedback | Editorial/account are canonical reads; support signs in through real MFA. T-057 owns the new feedback through the API and verifies SQL plus its typed support read. The support route criterion needs the normalized list label, not the specific provenance conflict. | Preserve T-057 and every original editorial/account/support criterion. |
| AC-030.10 reload | A real authenticated operator session is established before reload. | Retain the identity/session assertions. |
| FR-020 BI role matrix | Real sign-in produces each role's credential; real endpoint status establishes the allowed/denied matrix. | Retain every HTTP 200/403 assertion. |
| FR-019/FR-030 refrigeration/preparation | A UUID product is inserted, its preparation is read, and its own form/row is saved and checked in SQL. | Retain its owned identity, preparation equality and accepted-write flow. |
| AC-028.3 selected route | The original shared BPC lookup did not establish SubQ or the two conflicting contributions; its old q parameter also did not filter this desk, whose canonical key is busca. | T-058 owns two real imports, verifies SQL and typed reads, uses the actual search key and preserves the full fact/list contract. |
| AC-020.15/17 outside-use dashboards | Expected blend/program names are selected from current SQL rather than assumed from a named seed row. | Retain the SQL-derived names, empty-state branch and no-reconstitution criterion. |
| FR-019/AC-019.13 category eligibility | UUID categories/products establish unused versus peptide-only usage; the real editor persists the selected owned identity. | Retain both eligibility boundaries and stored result. |
| AC-020.3/7 and 003/FR-023 units/monographs | UUID food, supplement and stock rows carry explicit 120-unit/oral/scientific-name facts and exact cleanup. The steroid language criterion reads the canonical named cycle. | Retain T-055's explicit oral preparation and every original units/language assertion; no additional named-mutator finding was demonstrated. |

This source audit is limited to this file and its named identities. The exact
0e35 provider run attempted the first seven criteria, passing six and failing
the route criterion; its last three criteria had no attempt after fail-fast.
They require the corrected complete-file local proof and the next exact-head
provider gate. A passing focal or source audit does not replace either proof.

URL, field and request correspondence, checked against the real full-file traces:

| Criterion | URL or field selection | Actual API boundary |
| --- | --- | --- |
| Context facts | colateral and aba select the context filter or stacks; the form's Colateral field selects its real description. | GET /v1/admin/harm-control and /v1/admin/bi/harm supply the stored collection; these are not search-query requests. |
| Catalog facts/gaps | The visible product, food, exercise and program search fields select their named rows; the exercise is the exact Agachamento cell, not the first partial match. | Typed products?type=peptide plus nutrition/foods and training/exercises/programs collection reads; these searches filter their loaded collection. |
| Editorial/account/feedback | Peptide busca initializes its asserted field; account search is filled/submitted; feedback selects its own id in the new-state list. | products?type=peptide, accounts?q and feedback?state=new respectively. The account API's q is distinct from the domain desk's busca. |
| Reload | The authenticated context path is reloaded, without a search selector. | The real session and harm-control reads remain required. |
| BI role matrix | No browser search: sign-in credentials call each named domain endpoint directly. | GET /v1/admin/bi/{nutrition,pharmacology,sports,harm}; every allowed/denied status stays asserted. |
| Refrigeration/preparation | The owned sheet uses its id; returning busca initializes the asserted product search field and exact named row. | products/:id for the sheet and products?type=peptide for the locally filtered list. |
| Selected route | busca initializes the asserted UUID name; clicking the route sets produto and fato=primaryRoute while retaining the list. | products?type=peptide and the exact products/:id/provenance response; both typed responses must match the owned fixture. |
| Outside-use dashboards | aba/tipo select the visible blend/supplement/program views; expected names are derived from SQL. | Real pharmacology/sports BI reads, not a fabricated server search. |
| Category eligibility | busca initializes the asserted owned steroid search field; the sheet retains the same id. | products?type=steroid plus the existing all-products/category usage reads and products/:id. |
| Units/monographs | aba/tipo select the owned dashboard rows; the English steroid busca initializes its asserted English search field and exact named link. | Real nutrition/pharmacology BI and products?type=steroid reads; the list applies busca locally. |

No q alias is added to the runtime. All four old pharmacological q addresses in
this test file use the existing busca contract. Search-field values and exact
target identities prevent a first-page coincidence from establishing a false
precondition. The account API and other families keep their own query contracts.

T-058 cross-file mitigation: 022/T-008 isolates the estimate-board writer from
canonical BPC-157, TB-500 and their healing stack, using the reviewed fixture
change from Claude Code commit 981069277cf1e58eba218b15c26cf22696b03da4. A combined
022/030 run compares those complete SQL records and contributions before and
afterward. This inspection identifies a concrete shared writer; it does not
establish which writer or interleaving caused the historical provider failure.
The owned two-source route fixture and exact sequence assertions remain intact.

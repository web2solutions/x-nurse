# Customer interface: observed visual findings

- **Date:** 2026-12-09.
- **Coordination:** XNU-139; use the existing delivery streams below, not a second backlog.
- **Method:** Direct visual inspection of the saved Chrome screenshots with the image
  viewer. This reviewer did not drive the screens, submit forms, query the database or
  inspect network responses during this pass.
- **Recorded capture baseline:** `c7ec441`, API `http://127.0.0.1:8808`, capture manifest
  timestamp `2026-12-09T05:01:55.465Z`. The capture coordinator identifies the authorized
  audit environment as the existing import database on Postgres port 54340 and confirms
  dedicated audit accounts. These are capture provenance, not an independent verification
  of the deployment or database by this reviewer.

## 1. Evidence and limits

The reviewed inventory is 20 images: desktop, tablet and mobile for Today, Schedule,
Inventory, Profile, Group and Settings, plus the separate desktop Today loading and
first-use captures. The manifest records desktop at 1440 × 1000, tablet at 1024 × 1000,
and mobile at 390 × 844. Full-page images may exceed the viewport height; a fixed bottom
bar shown inside a full-page image does not, by itself, prove permanent occlusion.

| Route and purpose | Directly inspected files | State actually visible |
| --- | --- | --- |
| `/hoje`: understand the current day's work and stock attention | `assets/customer-hoje-{desktop,tablet,mobile}.jpg`; `assets/customer-today-loading-desktop.jpg`; `assets/customer-today-first-use-desktop.jpg` | First-use, zero scheduled doses and zero items; one explicitly loading desktop frame. |
| `/agenda`: understand and manage scheduled protocols | `assets/customer-agenda-{desktop,tablet,mobile}.jpg` | No protocols; the new-protocol entry point is visible, but its dialog was not captured. |
| `/estoque`: understand available items and perform the next stock action | `assets/customer-estoque-{desktop,tablet,mobile}.jpg` | Active tab, zero items, add-item entry point. Archive results and item dialogs were not captured. |
| `/perfil`: view and edit the member's own profile | `assets/customer-perfil-{desktop,tablet,mobile}.jpg` | Settled contact and health form with persistent labels, kg/cm units, unfilled optional values, goals/notes counters and save action at all three sizes. |
| `/grupo`: understand members and account linkage | `assets/customer-grupo-{desktop,tablet,mobile}.jpg` | One owner row with role/account linkage and an add-member form with empty inputs at all three sizes. |
| `/configuracoes`: change group settings and manage account closure | `assets/customer-configuracoes-{desktop,tablet,mobile}.jpg` | Settled group-name/time-zone form, manual/assume choices with consequence text, save action and a separate account-closure card at all three sizes. |

The comparison reference is
[Internal customer surfaces — design plan v1](../../layouts/internal-customer-v1/design-plan.md),
especially Page map, Component inventory, Information architecture and State/data rules.
The owner accepted that direction as a first version; the reference's old pending-review
label does not revoke that acceptance. Its illustrative records are not expected runtime
data. The broader preservation manifest and issue routing are in
[the current page matrix](../../plans/design-delivery-2026-12-09/page-component-matrix.md).

The nine Profile, Group and Settings images were replaced after the capture coordinator
waited for the actual form/member row, network readiness, fonts and finite animations.
This reviewer directly viewed all nine replacements. The first-pass blank bodies and
different Group row counts were capture-readiness limitations, not application defects;
they are not findings against the current settled images. Seeing a settled form is still
different from exercising its inputs, submission, validation or persistence.

No screenshot establishes DOM semantics, focus behavior, measured contrast, actual font
loading, data accuracy, authorization, persistence or a successful action. Findings below
separate the visible presentation from the follow-up needed to establish those behaviors.
No audit account identifiers, contact details, credentials or other members' information
are reproduced in this report.

## 2. Shared shell, hierarchy and visual identity

| Component and purpose | Observed presentation and effect | Required mitigation and acceptance | Existing stream |
| --- | --- | --- | --- |
| Desktop/tablet navigation: identify the current area and available destinations | The grouped sidebar and active-area highlight are consistent across the six pages. Several secondary destinations visibly carry an upcoming label. At 1024 px the sidebar remains wide while Today's two content columns become narrow, producing a tall empty card and substantial wrapped copy. | Preserve all reachable destinations and the current active state. Adapt body stacking or shell density at the actual breakpoint so the next action and explanation remain comfortably readable. Do not replace unfinished destinations with fabricated activity or mark them complete by restyling them. Verify the drawer and every destination separately. `009/FR-002`, `009/FR-003`, `009/FR-012`; `009/AC-002.1`, `009/AC-012.1`. | XNU-45 shared UI; XNU-139 coordination; `009/T-003`, `009/T-005`, `009/T-009`; underlying feature owners retain their routes. |
| Mobile navigation: keep frequent tasks close | Captures show a closed menu button and a fixed bottom row for Today, Schedule, Training and Protocols. Inventory is not a direct bottom-row action. This differs from the accepted reference's Today/Schedule/Inventory/More composition. The closed drawer's content is not established by these images. | Reconcile the frequent-task order using the accepted inventory-centered workflow while retaining Training and every other route in an equivalent accessible destination. Verify that upcoming Protocols does not become a dead primary path. Open and audit the drawer before claiming mobile navigation parity. `009/FR-002`, `009/FR-005`, `009/FR-012`. | XNU-45; XNU-139; `009/T-003`, `009/T-005`, `009/T-009`. |
| Fixed mobile chrome: keep actions reachable | In the full-page Today mobile image the bottom row crosses the middle of the empty-state region and its explanatory copy. Other short pages leave a large gap above the same row. A screenshot cannot prove whether scrolling recovers every control. | Test initial viewport, scroll positions, last focusable element and open overlays on the real page. Give content and focused controls sufficient safe-area/scroll clearance; avoid inaccessible nested scrolling. Preserve ordinary page scroll. `009/NFR-001`, `009/FR-002`; existing responsive regression requirements. | XNU-45; existing Today-responsive stream XNU-107 as historical evidence, checked for current status; `009/T-009`. |
| Display typography and primary actions: establish recognizable hierarchy | Page headings appear as conventional sans-serif headings; the short display hierarchy does not visually reproduce the accepted Orbitron reference. Primary add/create buttons appear light blue, while neutral outlines and dark secondary buttons dominate Today. Images alone do not establish the loaded font family or exact token value. | Inspect computed font family/weight and color tokens against the accepted official palette and typography roles. Apply Orbitron selectively to short display content, keep readable body/form text, and test actual contrast pairs. Preserve all labels and actions; do not solve hierarchy by making body copy a display face. `009/FR-001`, `009/FR-003`, `009/NFR-001`. | XNU-45; XNU-139 identity reconciliation; `009/T-002`, `009/T-003`, `009/T-009`. |
| Empty-state illustration: explain absence rather than fill a card | Today, Schedule and Inventory use different small blue illustrations and plain empty headings. This is useful orientation and should be retained. At desktop the surrounding panels are very large relative to the small amount of information, and the illustration does not explain the dependency between inventory and scheduling. | Use a compact, purposeful first-use composition with one concrete next step and an optional process diagram for the actual prerequisite sequence. Do not add fake charts, stock levels or adherence just to make the area richer. The populated design still needs its own complete widget references. `009/FR-003`, `009/FR-008`, `009/FR-009`; `009/AC-009.2`. | XNU-45 and the page-specific streams below; `009/T-005`, `009/T-009`. |

## 3. Today: status, next action and stock attention

Evidence: the five Today images listed in section 1. The accepted reference calls for
`TodayHero`, `TodayMetricRail`, `DoseTimeline`, `StockWatch` and `NextAction`, ordered by
what needs attention rather than by the number of cards.

| Component and purpose | Observed issue or preservation point | Mitigation and observable acceptance | Existing stream |
| --- | --- | --- | --- |
| Loading presentation: distinguish unknown data from a real zero | The explicitly loading image says that it is loading, but the metric cards already display `0/0`, zero items, no pending next dose, and a no-low-stock statement. The screenshot does not establish whether those are previous known values or initial placeholders. | During an initial pending request, use labeled loading placeholders instead of presenting unverified zero/healthy states. If retaining previously fetched values, identify their refresh state. Verify delayed first load and recoverable failure through the real API; a failure must not become an empty successful day. `009/FR-008`, `009/FR-009`, `009/AC-009.2`. | XNU-45 state primitives; XNU-59/XNU-81 Today integration; `009/T-005`, `009/T-009`. |
| Daily summary and metric rail: answer what needs attention now | The empty state repeats a zero completion count in the subtitle and first metric. Three metric cards remain prominent, including a separate next-dose dash. On mobile they wrap two plus one and push the explanatory first-use content below the initial screen. | Keep the metric capability but use a deliberate first-use variant: a concise day summary and a prioritized next action before low-information metrics. Populate real cards when their data becomes meaningful; never add invented adherence or a decorative waveform. Test both empty and populated priority/order at all sizes. `009/FR-003`, `009/FR-005`, `009/FR-009`; `009/AC-005.1`. | XNU-59/XNU-81; `009/T-005`; accepted internal v1 hierarchy. |
| Batch and ad-hoc entry points: expose supported recording actions | Both buttons are visible even with zero scheduled doses/items. They look similarly prominent; the captured state does not establish whether either is disabled or how prerequisites are explained after activation. | Preserve both actions. Audit their actual enabled state and prerequisite dialog. Make the useful first action clear, explain unavailable preconditions at the point of action and retain validation. Do not assume the buttons are broken from their appearance. `001/FR-020`; `009/FR-003`, `009/FR-008`. | XNU-59/XNU-81; existing prerequisite work XNU-102; `001/T-114`, `009/T-005`. |
| Dose list and first-use recovery: lead toward a usable schedule | The list explains that active protocols with an in-use item produce doses, then offers a protocol action. The copy is more helpful than a blank list. The sidebar separately contains an upcoming Protocols destination while Schedule is available, leaving the intended distinction unclear in the image. | Keep the explanation and route the next step to the actual working scheduling/editor flow with consistent terminology. Verify destination, prerequisites, member context and return path. A schedule dependency should be explained visually or in a short sequence, not by adding another protocol editor. `001/FR-018`; `009/FR-003`, `009/FR-012`. | XNU-58/XNU-59/XNU-116; XNU-102 where relevant; `009/T-005`. |
| Stock watch: distinguish no stock from healthy stock | The captured zero-item state still uses a warning icon and a no-item-below-threshold message. It does not tell the reader whether the stock area is healthy or simply has no items to assess. | Use distinct no-items, healthy, low and expiring states; keep threshold alerts derived from real items. The no-items variant should lead to Inventory without implying that a health/stock check succeeded on nonexistent data. `009/FR-008`, `009/FR-009`; `001/FR-007` to `001/FR-009`. | XNU-57 stock and XNU-59 Today; `009/T-005`; reuse `StockWatch`. |

Not observed here: pending/taken/rejected/assumed records, mixed members, stock-linked
quantities, ad-hoc use, batch use, editing, rejection, undo, stale windows, partial errors
and persistence after reload. Their absence from the first-use images is not evidence
that an existing capability is missing. They remain preservation obligations.

## 4. Schedule: prerequisites and the weekly decision path

Evidence: `assets/customer-agenda-{desktop,tablet,mobile}.jpg`.

| Component and purpose | Observation | Mitigation and observable acceptance | Existing stream |
| --- | --- | --- | --- |
| Header and creation action: create the first protocol | The title, brief explanation and new-protocol button are clear and remain visible on all three sizes. This basic orientation should be retained. | Preserve the entry point and existing editor, including its member/item selection and validation. Provide one next step rather than a parallel creation flow. `001/FR-010`, `001/FR-018`; `009/FR-005`, `009/FR-012`. | XNU-58/XNU-59/XNU-116; `009/T-005`. |
| Empty protocol region: explain how to start | The region states that a protocol needs an in-use item but offers no direct stock/prerequisite action inside that context. The capture shows no weekly timeline or day selection because there are no records; this does not establish their populated behavior. | Reuse the prerequisite rules and explain the actionable path for a member with no suitable stock. Preserve the top create action. Render a real recurrence/day view only when it has data; do not fabricate events or forecast dates. `001/FR-018`; `009/FR-003`, `009/FR-008`, `009/FR-009`. | Existing prerequisite stream XNU-102; XNU-58/XNU-59; `009/T-005`. |
| Desktop/tablet empty composition: maintain useful density | A large bordered area contains a small illustration, heading and two lines of explanation. Most of the remaining page is unused. | Match the accepted status → next action → details hierarchy with purposeful explanation and restrained illustration. Empty space is preferable to invented values, but it should not displace the real first action. Verify the same composition with a single and many actual protocols. `009/FR-003`, `009/FR-009`. | XNU-45, XNU-58; `009/T-005`, `009/T-009`. |

Not observed: new/edit dialog, no-in-use-item validation, daily/weekly recurrence fields,
member switching, draft/active/paused/completed rows, pause/resume/complete, duplicate-cycle
refusal, time-zone boundaries, stale save, error recovery or persisted changes. Root capture
work must add those states before the redesigned schedule is called complete.

## 5. Inventory: first item and lifecycle visibility

Evidence: `assets/customer-estoque-{desktop,tablet,mobile}.jpg`.

| Component and purpose | Observation | Mitigation and observable acceptance | Existing stream |
| --- | --- | --- | --- |
| Header, count and active/archive tabs: show scope and history | Zero active items, add-item action and active/archive tabs are legible at all three sizes. No data table is shown, which is appropriate for the recorded empty list. | Preserve counts, archive access and the current add flow. Do not interpret a table-free empty state as removal of fields/actions. Audit archive selection and result/no-result states separately. `001/FR-007` to `001/FR-009`; `009/FR-005`, `009/FR-008`. | XNU-57/XNU-81; `001/T-108`, `009/T-005`. |
| Empty-state guidance: explain the item lifecycle | Copy explains that the first container enters sealed and that remaining quantity comes from usage. This is a useful domain explanation, but the current composition is a large generic empty panel rather than the richer accepted inventory workspace. | Keep the existing explanation and enhance it with a concise, accurate lifecycle diagram only after validating all supported item types. Link to the existing add flow; do not add commercial offers or illustrative stock records. `009/FR-003`, `009/FR-009`; `001/FR-007` to `001/FR-009`. | XNU-45/XNU-57; accepted `InventoryHero`/`InventoryCard` direction; `009/T-005`. |
| Inventory action availability on mobile | The visible add action and tabs fit the captured narrow page, but Inventory has no direct bottom-row shortcut despite being the current task. The closed drawer was not inspected. | Preserve a consistent route to stock throughout the customer workflow and verify the drawer; coordinate the mobile priority decision with the shell finding rather than implementing a second menu. `009/FR-002`, `009/FR-005`, `009/FR-012`. | XNU-45/XNU-57; `009/T-003`, `009/T-005`, `009/T-009`. |

Not observed: populated item cards/table, archive contents, search/filter controls,
concentration/remaining/expiry indicators, add/edit/duplicate/reconstitution/open/use/finish/
discard dialogs, history, product prerequisites, negative-stock prevention or undo effects.
The existing capabilities listed in the accepted reference must all be audited and retained;
none can be declared missing or delivered from these empty-list captures alone.

## 6. Profile: complete fields and readable personal context

Evidence: `assets/customer-perfil-{desktop,tablet,mobile}.jpg`.

| Component and purpose | Observation | Mitigation and observable acceptance | Existing stream |
| --- | --- | --- | --- |
| Profile header and privacy explanation: orient a sensitive form | The settled page explains the personal/health context and groups the form into Contact and Health. The encryption statement is visible; a screenshot cannot verify its technical accuracy. | Preserve this grouping and verify privacy wording against actual protection. Explain optional/unfilled data without implying a health assessment or a public record. `009/FR-003`, `009/FR-010`; `001/FR-002`. | XNU-56; `001/T-104`; XNU-45 and `009/T-005`. |
| Contact and health fields: retain the complete editable capability | All three sizes show display name/contact fields, kg/cm measurements, sex/birth/activity/training fields, goals and health notes. Goals/notes have visible 500/1000 counters. Desktop/tablet use two columns where appropriate; mobile stacks the form. These are useful existing components, not missing features. | Preserve every field, unit, limit and current value while refining typography and contextual help. Use the existing member profile as the single source rather than introducing a second measurement model. Verify real save/reload and refused overlong goals/notes. `001/FR-002`, `001/AC-002.1`; `009/FR-005`, `009/FR-008`, `009/FR-012`. | XNU-56; `001/T-104`; `009/T-005`, `009/T-009`. |
| Date and optional-value presentation: make entry understandable | The Portuguese form's native birth-date control displays `mm/dd/yyyy` in the captured browser. Several selects explicitly distinguish an unreported value from a measured value. The browser's locale configuration was not independently inspected. | Check the capture/browser locale and real localized date behavior before classifying a translation defect. Keep unreported distinct from zero; preserve date meaning and labels across locales. `009/NFR-002`; `001/FR-002`; `009/FR-008`. | XNU-56/XNU-45; `009/T-009`. |
| Save and long-form mobile navigation: complete the task | A save-profile action appears after the fields at all sizes. The fixed mobile row crosses part of the health form in the full-page image, as expected for a viewport-fixed element; no submission or scroll/focus behavior was exercised. | Test save feedback, invalid input, input retention on failure, keyboard traversal and scroll clearance with the complete form. Do not infer inaccessible fields or successful persistence from the image alone. `001/AC-002.1`; `009/FR-002`, `009/FR-008`, `009/NFR-001`. | XNU-56/XNU-45; `009/T-005`, `009/T-009`. |

No profile interaction, validation, success, error, denied-member state or persistence was
audited. The previous blank first-pass frame is superseded and must not be used to file a
profile-rendering defect or to define the final profile design.

## 7. Group: list readiness and understandable roles

Evidence: `assets/customer-grupo-{desktop,tablet,mobile}.jpg`.

The settled replacements consistently show the owner row at all three sizes. The earlier
desktop omission was capture timing; it is not a responsive member-list finding.

| Component and purpose | Observation | Mitigation and observable acceptance | Existing stream |
| --- | --- | --- | --- |
| Member list: establish who belongs and who has an account | All three settled captures show one owner row with role and account linkage, followed by the add-member form. The narrow layout preserves the visible row without adding fictional avatars or relationships. | Preserve real role/account context and verify long names, additional members, inactive members and authorized account linkage. Loading, empty and failure states remain unobserved and need separate proof; do not infer a defect from the superseded desktop frame. `001/FR-004`; `009/FR-008`, `009/FR-010`. | XNU-56; `001/T-106`; XNU-45 state primitives; `009/T-005`. |
| Add-member form: create a member with a meaningful role | Persistent visible labels for name, role and notes are present; the primary action is easy to locate and the form stacks on mobile. The role field shows the dependent choice without nearby explanation of account linkage or permissions. Interaction and required/optional semantics are not visible in a screenshot. | Preserve all roles and existing account/member rules. Add concise contextual help where the choice changes what the member can do; distinguish optional notes and validation without assuming a control type from its appearance. Verify owner-only creation, failure preservation and persisted list update. `001/FR-004`, `001/AC-004.1`; `009/FR-003`, `009/FR-008`, `009/FR-010`. | XNU-56; `001/T-106`; `009/T-005`. |
| Invitations and membership actions: complete the lifecycle | No dependent, invite action, copy-link control, edit/deactivate action or invitation state appears in the owner-only list capture. | Inspect an appropriate authorized dependent state and its existing invitation flow before redesigning it. Retain single-use/expiry behavior and privacy. Do not manufacture unavailable controls on the owner row or conclude that the capability is absent. `001/FR-004`; `009/FR-005`, `009/FR-012`. | XNU-56; `001/T-106`; reuse existing member/invitation acceptance tests. |

Do not repeat a member's contact identity in audit prose. These records exist solely to
observe the dedicated audit account's UI, not to populate product illustrations.

## 8. Settings: group behavior and separate account closure

Evidence: `assets/customer-configuracoes-{desktop,tablet,mobile}.jpg`.

| Component and purpose | Observation | Mitigation and observable acceptance | Existing stream |
| --- | --- | --- | --- |
| Settings introduction and group form: control the group's local behavior | All three settled images show group name, the selected time zone, manual/assume radio choices with explanatory text and a save-settings action. Group settings precede account closure, matching the page introduction. | Preserve this grouping, every current control and owner authorization. Verify time-zone selection, saved value/reload and change consequences through the existing flow. No missing-form defect remains from the superseded first pass. `001/FR-003`, `001/AC-003.1`, `001/AC-003.2`; `009/FR-003`, `009/FR-008`. | XNU-81; `001/T-105`; XNU-45 shared state; `009/T-005`, `009/T-009`. |
| Confirmation-mode explanation: make the consequence clear | Manual mode explains that confirmation is explicit. Assume mode explains stock deduction and undo, but describes the pending dose as completed at the end of the day. The governing requirement describes the end of the applicable window. No actual automatic transition was observed. | Reconcile final wording with the governing scheduling/window behavior and its existing tests before changing copy. Preserve manual choice, stock consequences and undo; do not change server timing as a layout decision. `001/FR-003`, `001/FR-018`; `009/FR-003`, `009/FR-010`. | XNU-81/XNU-59; existing scheduling streams XNU-116/XNU-119 as applicable; `009/T-005`. |
| Account closure: communicate destructive scope clearly | The closure section has a clear heading and explains deletion and group succession. This important consequence text should remain. Its button uses the same subdued treatment as ordinary secondary actions; the captures do not show confirmation or the resulting transition. | Keep the action and consequence explanation in a distinct account/danger section, using clear destructive intent and the governing confirmation/security rules. Verify refusal/failure and succession after the actual authorized action in a disposable test account. No screenshot alone establishes that confirmation is missing or deletion works. `001/NFR-002`; `009/FR-008`, `009/FR-010`; the approved account-security requirements govern execution. | XNU-118; XNU-81 where group settings intersect; existing `coach-screens` account-close proof; `009/T-005`. |
| Overall task hierarchy | The settled page separates the ordinary group form and its save action from the later closure section. The mobile page is longer but retains both sections and actions in the image. | Retain this clear separation and verify real mobile scroll/focus behavior. Do not add invented session/export records or treat those separately specified additions as delivered by a new card. `009/FR-003`, `009/FR-012`; `001/FR-048`, `001/FR-049` retain their own task prerequisites. | XNU-81/XNU-118; account/export streams in the existing page matrix; XNU-139 coordinates. |

## 9. State coverage and remaining proof

| State or action family | Coverage in the inspected material | Required completion through the existing stream |
| --- | --- | --- |
| Initial loading | One Today desktop image; it also contains apparently settled zero/healthy summaries | Delayed load and error images across page regions; verify unknown values never masquerade as actual zero. |
| First-use empty | Today, Schedule and active Inventory are directly visible | Preserve truthful empty states, audit actual prerequisites and prepare first-use references without fabricated data. |
| Settled form/list | One owner row in Group and complete Profile/Settings forms at all three sizes; many optional profile fields remain unfilled | Capture real dedicated audit records for doses, stock and recurrence; exercise form validation and submission separately. Include a blend or different item types only where the domain actually supports them. |
| Filtered/no-result and archive | Not observed | Exercise actual filters/search/archive, preserve filter state and distinguish no matches from no records. |
| Dialogs, menus, keyboard and focus | Closed menu and action entry points only | Open every relevant overlay, use keyboard, inspect focus trap/restore, validation and scroll clearance. The reviewer did not inspect the accessibility tree. |
| Mutation pending/success/failure and reload | Not observed | Real screen → API → Postgres tests for existing actions; delayed/error paths keep inputs and never show false success. Capture the actual persisted result. |
| Denied/member privacy | Not observed | Use authorized separate test identities and verify denial without another member's fields leaking; never substitute visual masking for server authorization. |
| Responsive behavior | Static desktop/tablet/mobile layouts directly inspected | Verify layout while interacting, with long real values, translated text, 200% text zoom, open overlays, touch/keyboard and the last focusable action. Static image fit is not a complete responsive test. |
| Final visual approval | Not supplied by this audit | Produce complete reference images after missing states are observed, retaining the accepted internal v1 direction and all existing capabilities. Owner approval remains separate from implementation and real-stack completion. |

The root audit owner will complete the populated-record, form-submission, dialog and action passes. This
report is a component-level review of the available evidence, not a claim that the six
customer families or the product-wide visual audit are complete. Existing Linear streams
own mitigation; their current status and claims must be checked before execution.

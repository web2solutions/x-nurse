# Peptide guide component audit

Status: **in progress**. This is an observation record, not a design approval or an
implementation specification. Complete the cross-surface audit before producing the new
page references. Preserve existing product components and capabilities in the redesign;
governing specifications remain authoritative for behavior, content, privacy, and safety.

## Scope and evidence

Owner clarification on 2026-12-08: examine peptide-guide widgets in reference applications
in depth; inspect their other pages only as far as needed to inform the layout and design
system. Continue mapping existing x-nurse components and states before producing layouts.

On 2026-12-07, four reference product pages were inspected: three single compounds and one
blend. The guide's rendered desktop page, section navigation, FAQ category filter, and blend
molecular selector were observed. The reference's commerce and health content does not add
requirements to this product. It must not be copied as a recommendation or a personal dose.
The existing product was also inspected in an isolated environment with real API and Postgres.

## Component observations

| Component | Purpose and observed states | Audit observations and mitigation to plan |
| --- | --- | --- |
| Page shell and navigation | Locate the product, move between site areas and guide sections. | Section links are useful on long pages; verify sticky offsets, focus, active state, and small-screen overflow. |
| Product identity and media | Identify the product and browse its images. Gallery provides previous/next controls, thumbnails, and a counter. | Provide meaningful names, keyboard behavior, image alternatives, and a clear absence/loading state. Separate identity from unrelated actions. |
| Overview and description tabs | Switch between concise facts and descriptive content. | Verify selected state, keyboard interaction, content visibility, and association with the tab panel. |
| Product facts and evidence | Display available properties and the source's evidence classification. Blend pages also show facts for each component. | Keep component-specific values and evidence distinguishable; show source class and absence without inventing a value. Avoid treating the reference's claims as verified. |
| Guide section navigation | Jump to overview, safety, preparation, dose, cycle, research, storage, combinations, and questions when present. | Keep navigation aligned with sections actually available; test keyboard and scroll position. Each section remains subject to its governing spec. |
| Summary and structured data | Provide a scan-friendly overview and structured property rows. | Keep labels and units legible; avoid repeated fields, ambiguous grades, and mixed-language values. |
| Molecular sequence and 3D viewer | Inspect molecular structure, sequence, and, for a blend, choose a component. | The observed component selector changed the rendering; its selected state was not exposed through `aria-pressed`. Verify equivalent accessible selection semantics, loading, failure, keyboard operation, source attribution, and a non-3D alternative before planning adoption. |
| Safety and precautions | Present the available safety information. | Separate source statements and evidence class, maintain text alternatives, and avoid implying an individualized recommendation. |
| Preparation and calculation panels | Explain source information and show local arithmetic and visual relationships where supported. | Keep informational references separate from user inputs and personal records. Preserve the existing supported calculations and apply 005/FR-011, 009/AC-010.1 and their governing requirements. |
| Research, diagrams, and charts | Organize cited material and visual explanations. | Dense text reduces scanning; attach sources to claims, label measures and units, and provide a textual or tabular alternative. No fabricated series. |
| Storage and related items | Describe available storage information and provide contextual links. | Distinguish source content, missing data, and relationships; keep links useful and avoid an unverified identity. |
| Questions and references | Help readers find answers and inspect sources. The observed category filter reduced the visible FAQ list. | Preserve search/filter, links and source classes where available; verify empty results, keyboard behavior, long answers, and citation detail. |

## Outstanding audit

- Inspect the complete current public product guide and related flows using real published data,
  including loading, error, absent content, bilingual, keyboard, and narrow-screen states.
- Inventory every other customer, nutrition, training, backoffice, public, and model-canvas
  page and component against its governing spec; coordinate active work through Linear.
- Record reproducible product findings in Linear and retain evidence without including private
  account information or confidential reference identifiers in public repository artifacts.
- After the audit, create the complete page-by-page image set and component redesign plan;
  obtain owner approval before further implementation.

## Access screens: preliminary observation

On 2026-12-07, the customer sign-in and recovery screens and the operator sign-in screen
were viewed in a local checkout that was behind `origin/main`. The customer sign-in showed
an unavailable server, so authenticated flows were not validated in that environment.
The operator sign-in displayed an illustration labeled as live and online. Inspection of
`origin/main` confirmed those labels are static SVG text, not live service status. XNU-97
already tracks removal of the misleading status; keep the approved visual identity without
presenting decorative art as operational telemetry. Reinspect both screens and all their
states on the current integration build before closing the audit.

## Earlier cross-application visual audit

An earlier local audit dated 2026-12-06 contains desktop and mobile screenshots and
page critiques for the public site, customer app, and operator entry. It belongs to another
agent's untracked `audit-visual/` directory in the primary checkout; do not modify or move
it. It is historical evidence rather than proof of the current integration state. The
operator's protected pages were inspected only in source code because operator
authentication was unavailable. Some customer and site screenshots used test data.
Preserve these distinctions when updating the current-state inventory.

Themes to verify include navigation to unfinished routes, misleading sample metrics,
empty-state clarity, small-screen table behavior, long guide readability, and missing
evidence on product detail. Existing issues and later changes may already address individual
examples; verify against current code, Linear and real screens before filing a new issue.
Do not treat the earlier report's approval, scope, or delivery claims as current.

## Current customer app: first authenticated pass

On 2026-12-07 an isolated API and Postgres instance and a disposable test account were
used to inspect desktop customer pages after rebasing this audit branch on the then-known
`origin/main` at `19b1198`. A subsequent fetch advanced `origin/main` to `3022c63`;
revalidate any finding against that newer revision. The account's empty Today, Schedule, Inventory, Training, Group, and Settings
views were observed. The training flow created a free session, registered a working set,
completed the session, and displayed the set and an estimated record in History. These
observations do not cover mobile, populated product inventory, every action, errors, or all
application pages.

The historical sign-in still shows a decorative adherence percentage; XNU-97 covers that
misleading sample. Schedule and Inventory creation dialogs showed no available selectable
item or product in the empty catalog environment and did not explain the prerequisite;
XNU-102 covers that experience. In Training History, the recorded set and record were visible,
but the muscle-volume empty state stated that there were no working sets. For an exercise
without a known muscle, distinguish missing muscle attribution from zero working sets and
keep the spec's rule to omit unknown muscles (007/FR-004); verify task ownership and avoid
duplicating an existing issue before assigning the fix. The session's suggested progression
also had a disabled accept action without a visible explanation; reconcile its actual
preconditions with 007/FR-005 and XNU-102 before proposing a change.

After a non-clinical test product was published in the isolated catalog, a customer added
an inventory item, reconstituted it, edited its automatically created cycle, confirmed the
resulting scheduled dose and undid that confirmation. The UI then showed the initial stock
quantity again. A duplicate cycle attempt was rejected with an explanation. This observation
is not a substitute for the required automated real-stack test or a check of all lifecycle
and failure states.

The routine editor saved and reopened an isolated test routine. Its four numeric fields for
sets, minimum and maximum repetitions, and rest expose accessible names but have no visible
labels in the observed desktop layout. XNU-106 tracks persistent visible labels and units,
including narrow screens, without removing the accessible names.

On Chrome with a 390 × 844 viewport override, the rendered document viewport was 375 px
wide. With one scheduled test dose, Today had a 384 px document scroll width and visible
horizontal scrolling; XNU-107 tracks the responsive fix. The narrow routine editor kept
the page within the viewport but confirmed the missing visible labels recorded in XNU-106.
These checks cover only those two mobile states; they do not complete responsive review.

## Current public site: first pass

With an empty isolated published catalog, the peptide catalog offered an "explore peptides"
action that links back to the same empty page. The home page still showed illustrative
health metrics and doses; XNU-99 already covers the fictional preview and empty catalog
behavior. The calculators page exposed the working concentration tool and three explicitly
upcoming tools. Changing the water volume from 2 mL to 0 produced a numerical 0.0 syringe
reading and 0.00 concentration without a visible validation message. The mitigation is to
reject a non-positive volume, suppress the numerical result and explain the invalid input;
check existing Linear tasks and the governing spec before creating or assigning the fix.
This pass does not establish correctness for other values, units, locales or mobile states.

On the same isolated `19b1198` build, a test operator authenticated with a second factor,
created a test category and a deliberately non-clinical product, saved the draft and
published it. The public catalog showed the item; its detail displayed the title, summary,
overview, inventory action and calculator. The calculator's zero-volume behavior also
reproduced in the detail. Missing fields in this sparse test record cannot establish whether
the full guide is available. The operator dashboard on that build showed fixture metrics;
XNU-94 has since landed and the `3022c63` dashboard reads the API, so revalidate rather than
reporting the old dashboard as a current defect.

After the isolated stack was restarted on `3022c63`, the public catalog still listed the
test product, but opening its detail returned 404, including after a reload. A direct request
to the isolated API's public product endpoint returned HTTP 200 for the same slug. This is
a reproducible environment observation, not a diagnosed cause: verify the site process's
configured API origin and any caches, then compare catalog and detail behavior against the
real API. XNU-52 tracks the product-page work and should retain a regression check for this
case. The mobile detail layout could not be assessed in this pass.

## Backoffice on the newer integration

After migrating the isolated database, an operator authenticated with a second factor on
`3022c63`. The dashboard showed aggregate counts consistent with the isolated account and
its audit feed included actions performed during this audit. It presented unavailable jobs
as unavailable, rather than the old fixture statuses. Its explanatory copy exposed internal
task IDs; replace those with operator-facing language through the existing backoffice task.
Chart accessibility still needs an equivalent textual or tabular representation, as raised in
the review of the originating change.

The account list returned the created test account; searching for a nonexistent address
returned a clear empty message, but the result range read `1–0 de 0`. Correct the range for
zero results under the existing accounts task. The audit page displayed actual operator
events, and its detail control opened an event with action, result and provenance. The
training administration page showed that public pages are offline and both imported lists
are empty; its publish control was not activated. This pass does not cover every role,
mobile layout, error condition, export, pagination, or populated training content.

## External guide comparison

Seven reference sites were opened on 2026-12-07. Individual product views were visually
inspected on six; the remaining site was inspected at combination-list level.
This is a partial review: responsive, keyboard, error, and interaction states remain open.
Reference identities and proprietary material are not reproduced here.

A mobile pass of one reference catalog and product view confirmed that search reduced the
result count and a guide tab switched its content and selected state. The catalog's long,
wrapping category list occupied nearly the first screen, with repeated category labels and
mixed-language names; prioritize discoverable results and consistent labels when improving
the existing 005/FR-002 filter. On the detail page, several sharing actions and comparison
links appeared before the guide content, delaying reading on a narrow screen. Keep the
existing comparison and sharing capabilities while reviewing their hierarchy, without
duplicating them. Conflicting storage durations appeared in different sections of the same
reference; retain discrepancies and their context for independent validation rather than
silently choosing a figure. This is one mobile reference pass, not a complete responsive
audit of every source.

A second mobile reference product view began directly with the article but placed its
section index near the end of the long page (approximately 10,933 px into a 12,645 px page
at an 844 px viewport). The existing guide navigation in 009 should remain available near
the reader's current context, rather than duplicating an index at the end. Source claims
and promotional personal recommendations are not independently validated by this layout
inspection and are not requirements for this product.

A third mobile product view grouped identity, evidence context and reference count near the
top, but packed many actions into the same card and used low-contrast secondary text. Keep
the existing evidence and actions discoverable, give reading and primary actions a clear
order, and verify contrast and keyboard access. This is an interface observation, not a
clinical validation of the information displayed.

| Observed pattern | Existing product or specification | Audit implication |
| --- | --- | --- |
| Product identity, concise properties, and evidence summary | Current product page already has identity, facts, evidence and safety badges; 005/FR-003 requires broader data. | Improve the existing presentation and source context; do not add a second identity or facts component. |
| Section index and long-form guide | 005/FR-003 requires populated sections; 009 covers section navigation. | Design one navigation system tied to available sections, with responsive and keyboard review. |
| Scientific references, study context and evidence classification | 005/FR-025 and 001/FR-051 already require classified citations and publication details. | Complete and improve those existing requirements; distinguish scientific publication, community report and unresolved conflicts. |
| Comparison, related compounds and combination composition | 005/FR-004, FR-005 and FR-007 to FR-008 already cover blends, related products and comparison. | Reuse those flows and represent each component accurately; do not introduce duplicate comparisons. |
| Search, categories, filters and result counts | 005/FR-001 and FR-002 already cover search, category filters and counts. | Improve clarity, usable states and mobile interaction within those components. Additional filters need a governing requirement and actual data. |
| FAQ, contextual links, glossary and calculations | 005 already defines these page families and informational calculators. | Improve discoverability and readability while keeping existing controls and their supported behavior. |
| Plain-language versus detailed reading | The guide has summary and detailed sections, but a selectable reading mode is not established by the current audit. | Candidate for further evaluation, not an approved feature. Compare against actual components and content model before proposing any spec change. |
| Clinical recommendations | Owner requested general clinical recommendations on 2026-12-07, without naming commercial sources or other guides. Current 005/FR-021 and 009/FR-010 restrict recommendations and personal-dose behavior. | Specify the owner's change, clinical validation, source standards and safeguards in the governing spec before implementation; do not treat unverified site claims as clinical guidance. Preserve identification of scientific publications as required by 001/FR-051. |

Reference review identified potential usability problems as well: lengthy paragraphs,
ambiguous evidence labels, unrelated promotional prompts and obstructive floating elements.
The design review must improve reading hierarchy and context while preserving the existing
product's features; sources and clinical claims require independent validation.

The combination page also presents apparently duplicate variants, mixed-language storage
text, and differing figures across its overview, phases, and charts. The audit must verify
whether figures describe individual ingredients or their combined quantity and retain their
original context. The design should surface unresolved discrepancies rather than reconcile
them by assumption; clinical validation and the governing specification must precede any
general recommendation.

## Group and account settings: additional manual pass

On the isolated application, adding a dependent showed the member's role, account status
and optional notes. The invite action generated a one-use link and explained its seven-day
validity. The current presentation exposed the link in a field without an explicit copy
action; the redesign should make copying and confirmation accessible, while preserving the
existing flow. Acceptance, expiration and reuse states still need inspection. No invite
token should be retained in audit material.

The group settings screen identifies the group name, time zone and dose-confirmation mode;
the two modes explain their consequences. Changing the test group's name produced a saved
confirmation and the value remained after a page reload. The long time-zone selector should
be assessed for discoverability and keyboard use. Automated end-to-end coverage is separate
from this manual observation. Privacy-page claims remain subject to XNU-108.

## Nutrition: integrated application, 2026-12-08

The audited integration was `origin/main` at `480d2e2` (rebased from the prior audit head
`1df53e8`); the API, interface and migrated Postgres used an isolated local database.
The latest integration also includes the XNU-102 prerequisite messages for inventory and
schedule forms; those two empty-prerequisite paths should be treated as mitigated, while
the remaining states below stay open. Nutrition now contains a diary, target,
measurements and settings; the member profile is a separate screen. Manual observations:

- The empty diary explains how to add a first meal. With a clearly designated test food
  seeded only in the isolated database, searching, selecting and registering 100 g worked;
  editing to 150 g updated the displayed calories and protein. This is not an automated
  end-to-end test. The initial no-result search did not explain why selection was empty.
- The target initially requested profile information. Saving the profile's test weight did
  not satisfy it; logging a weight under training settings did, after which the target
  appeared. XNU-120 tracks the distinction, discoverability and reconciliation of the two
  weight inputs. The calculated values are test data, not clinical recommendations.
- Saving a manual body-fat value displayed the result; after a weight was logged and the
  page reopened, the manual value persisted and additional calculated information appeared.
  The form presents many measurements in one list without explaining the measurement
  methods at the point of entry. Design should group and explain existing methods without
  removing fields, and preserve explicit units.
- The diary controls, measurement inputs and several settings controls lacked accessible
  names in the observed accessibility tree. The three macro settings also lacked visible
  labels and units. XNU-101 records these findings for the existing accessibility work.
  The settings profile summary also exposed an internal English sex value in Portuguese UI;
  localize the presentation while preserving the stored value.
- At a requested 390 × 844 viewport the diary stacked its fields and its saved-entry
  controls were reachable after scrolling above the fixed bottom navigation. The
  measurements form stacked into a long single column. This is a limited responsive pass,
  not proof of keyboard, screen-reader, all-device or all-state coverage.

The backoffice food editor was exercised using an isolated catalog-editor account: creating
a test food through the form populated the catalog, and expanding provenance displayed the
working values and initial snapshot. The screen presented manually created values as
“imported”; the origin must be represented from actual provenance, not inferred from the
presence of a snapshot (XNU-123). XNU-121 covers localization of internal nutrient identifiers
and appropriate units. Attempting an estimate for an already populated nutrient produced a
generic error even though the domain correctly rejects it; XNU-124 tracks actionable feedback.
A separate estimate for a missing nutrient appeared pending and then accepted after the
operator action. Additional editing, confirmation, error and responsive states remain.

Public food page: when the shared launch switch was on, the test food had no confirmed
fields and returned 404 as required by 008/FR-014. With the switch off, the same page opened
and declared `noindex`, showing names, category, fields and provenance labels. It displayed
raw internal names (`nameEn`, `serving`) and nutrient values without visible units; XNU-121
tracks localized labels and units. The switch is presented as applying to public training
pages, although the approved specification also shares it with food; its scope should be
explained before activation (XNU-125). Check the confirmed published state and responsive
behavior.

Remaining: inspect additional error, editing, privacy, keyboard and responsive states.
Recheck the integration head before drawing so that another agent's newer work is not omitted.

## Additional guide-widget review

Reference observations include image galleries, molecular component selection, evidence
and safety summaries, contextual section navigation, preparation calculators, research
charts, related items and filtered questions. These observations do not prove every widget
is implemented in x-nurse. Improve existing identity, evidence, comparison, FAQ and
calculator requirements in place. The observed molecular selector did not expose a selected
state in the accessibility tree; any future equivalent needs semantic selection, keyboard
support, a text alternative and verified structural data. Three-dimensional and reading-mode
controls remain unapproved candidates rather than implemented requirements. Evidence and
safety classifications currently appear both in the product header and a later card: retain
the information while avoiding repetition or using the later section for explanation.

| Guide family | Existing or specified purpose | States and design acceptance |
| --- | --- | --- |
| Identity and media | Breadcrumb, title, summary, classifications and inventory action exist; 005/FR-003 defines additional product facts. | Published, missing image or summary, image failure, draft and archive. Preserve identity and accessible alternative text; do not imply a molecular structure from an illustration. |
| Facts and classifications | Available facts and evidence/safety/regulatory grades already appear. | Missing facts are omitted; labels, units and evidence context remain clear. Avoid repeating the same grade without additional explanation. |
| Section navigation and content | 005/FR-003 describes mechanism, use, preparation, risks, interactions, storage, FAQ and other published sections. | One contextual index only for available sections; long content remains readable on mobile and usable by keyboard. Current detailed section navigation has not been verified as implemented. |
| Blend, related products and comparison | 005/FR-004, FR-007 and FR-008 cover component links and comparison; related cards exist. | Show known quantities per component and do not invent missing values; distinguish empty pairs, invalid selections and unavailable products. |
| Reconstitution calculator | Existing compact calculator uses mass and diluent inputs; 005 covers additional calculators. | Show units and text results for valid inputs; explain empty, zero and negative inputs without displaying a misleading result. XNU-54 records the observed zero case. Never copy a cited dose into an input. |
| Safety, FAQ and references | Existing evidence/safety summary and 005/FR-025 classified citations; FAQ is specified where present. | Distinguish scientific publication, community report, missing information and conflict; retain the informational notice and usable question states. Clinical guidance requires XNU-104 resolution. |
| Molecular content | Sequence and structural data are modeled; a three-dimensional widget is not established by the approved site spec. | Treat as a candidate only. Any future implementation needs verified identity, component selection, loading/error states, keyboard access and a textual alternative. |

## Data model canvas

The current canvas rendered 82 entities, 135 relationships and 28 recorded gaps, with area
shortcuts, zoom controls, a text filter, cards and a details panel. Filtering reduced the
cards; an unmatched term showed an explicit empty state. Clicking a card opened its fields
and relationships. The filter lacked an accessible label; the observed clickable card was
an unfocusable article without an interactive descendant. XNU-126 tracks keyboard selection
and the filter name while preserving pan, zoom and drag behavior.

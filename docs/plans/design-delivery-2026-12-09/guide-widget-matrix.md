# Product guide: widget, data, and verification matrix

Planning issue: XNU-139. Date: 2026-12-09.

Execution update: the owner has instructed implementation and waived the additional
audit/new-image review gate. The 009 molecular amendment and ADR0015 now record approval
of the previously requested explorer. Historical proposal/gate language below describes
the planning inspection; it does not block the approved implementation. Clinical XNU-104
and importer ownership remain separate. Runtime proof is tracked in 009/public-guide-tasks.md.

This document preserves the accepted visual direction and inventories the complete product
guide. It is a delivery plan, not a runtime implementation, a new feature approval, or proof
that the guide is complete. The integrated code baseline examined is `d6dad09`. References
to observations from another running stack do not change that baseline.

## 1. Authority and implementation gates

| Work | Governing authority | Gate and safe execution order |
| --- | --- | --- |
| Preserve and improve the existing public guide, its facts, evidence, citations, informational notice, inventory link, and local calculation | Existing approved public-site baseline; `009/FR-001`, `009/FR-003`, `009/FR-004`, `009/FR-008` to `009/FR-010`, `009/FR-012`; the qualified `005` references below identify the preserved behavior | Retain the approved behavior. Trace each implementation slice to the approved baseline, its plan, tasks, and real-stack acceptance test. The current amendment does not authorize unrelated new behavior. |
| General clinical recommendations | Owner intent is recorded; the current `005/FR-026` and `005/AC-026.1` to `005/AC-026.4` are **In Review** | XNU-104 must reconcile the amendment with constitution VI and record the required formal approval before this behavior is implemented or published. Until then, preserve the informational baseline and do not add clinical recommendation runtime. No personal recommendation or personal-dose behavior is proposed. |
| Complete interactive molecular explorer | Accepted visual direction and owner choice of calculated 3D as the initial view; `006` section 8 models chemistry and molecule descriptions; ADR `0015-molecular-viewer-graphics.md` is **Proposed** | Amend the governing feature spec with observable functional acceptance criteria and resolve the ADR status before implementation. `009/FR-009` alone does not approve every proposed 3D control. The control matrix below is the input to that amendment. |
| Rich imported guide, chemistry, structured tables, media, and references | `006/FR-003` to `006/FR-009`, `006/FR-011`, section 8, and `006/NFR-005`; public visibility and bilingual rules of the approved baseline | Coordinate with the agent owning import and API work. Establish the exact exporter input, schema, mapping, publication state, and owning branch first; do not implement a second importer or infer an endpoint from a prototype. |
| Layout and illustration | `009/FR-001`, `009/FR-003`, `009/FR-009`, `009/FR-012` and accepted visual references | Use the approved color and typography tokens, meaningful illustrations, equivalent text, and real values. New domain behavior still requires its own approved specification. |

`005` requirement identifiers in this document are qualified references to the existing
approved baseline unless explicitly marked **pending amendment**. The current file's
`In Review` status must not be silently treated as approval of 005/FR-026. Existing authorized
interface work remains available while the clinical amendment is reconciled.

## 2. Evidence boundaries and data reconciliation

The saved visual sources are:

- [Guide reference](../../layouts/guide-approval-v2/README.md), especially Identity,
  Preservation rules, Approval inventory, and Molecular viewer.
- [Coverage and deduplication](../../layouts/guide-approval-v2/coverage-matrix.md).
- [Navigable guide reference](../../layouts/guide-approval-v2/guide-board.html) and
  [prototype interaction script](../../layouts/guide-approval-v2/guide-poc.mjs).
- [Component audit](../../audits/peptide-guide-component-audit.md), especially Component
  observations, External guide comparison, and Additional guide-widget review.
- [Earlier reference status](../../layouts/approval-v1/README.md): its guide was rejected
  and superseded. It is history, not the guide implementation target.

The owner subsequently accepted the revised visual direction in the conversation. The
reference README still says that review is pending; this is historical status drift, not
permission to discard the approved direction or to call the prototype production-ready.

An observed API on port 8798 returned 88 published records including DSIP. A separate guide
worktree exposed richer guide and structure material. These are observations supplied for
this planning pass, not a verified seed report or proof that those changes are in
`d6dad09`. The integrated public page remains the baseline for preservation. The old
approval snapshot's statement that DSIP is absent must not become a current empty-state
decision.

Before a widget consumes rich content, the responsible import/API agent and UI agent must
complete one mapping record containing: exporter file location kept in the appropriate
private configuration, artifact version and checksum, record identity and slug, source
field, database table/column, public schema field, null semantics, locale, provenance,
publication rule, consumer widget, implementation branch/head, and verification evidence.
The inspected seed path, checksum, DSIP field availability and WIP storage/API mapping are
recorded in [the exporter contract](data-export-contract.md). Official generation lineage,
semantic validation and integration of that WIP still require the existing data agent's
confirmation. This is a per-widget readiness gate under XNU-139, not a reason to create
another exporter or claim that the owner's existing export path is absent.

| Data family | Integrated evidence and contract to reuse | Contract that the dependent slice must establish |
| --- | --- | --- |
| Product and category | `packages/contracts/src/catalog.ts`; `ApiClient.publicProduct`, `publicProducts`, `publicCategories`; `apps/site/src/components/product-page.tsx` | Stable product ID/slug, lifecycle, type, localized category, facts and text keys. Verify every richer field survives import, persistence, schema parsing, and rendering. |
| Citations | `ApiClient.publicCitations`; `packages/contracts/src/coach.ts`; existing product citation section and real editor citation API | Retain chemical association, citation class, title, journal, year, public identifier, community label, and claim association when available. Reuse stored citation IDs rather than a second reference list. |
| Guide sections | `006` section 8 specifies bilingual guide fields; current generic text storage is not a typed widget contract | Typed meaning for each section and sanitized body format. Separate prose from tables and numbers; never display raw JSON, SDF, or Markdown syntax as the final interface. |
| Chemistry and structure | `006` section 8 defines formula, mass, CAS, sequence, identifiers, structure and versioned descriptions | Source kind, structure version, coordinate units, atom/bond/residue IDs, identity mapping, coordinate provenance, generator for calculated geometry, locale-specific descriptions, and availability status. A calculated preview is distinct from published coordinates. |
| Structured usage data | `006` section 8 specifies reconstitution rows, protocol tiers and cycle estimates | Typed numbers and units, tier identity, route/frequency/duration, source association, estimate formula version, and null/conflict semantics. No brittle extraction of calculator defaults from rendered prose. |
| Media | Approved editorial assets exist in `guide-approval-v2/assets/`; imported media is specified by `006` | Ordered media with purpose, alternative text, dimensions, rights/provenance, locale where relevant, source status and cache/error behavior. Verify chemical images against the selected structure identity. |
| Related products and blends | Current page derives same-category related products; `005/FR-004`, `005/FR-005`, `005/FR-007`, `005/FR-008` specify broader relationships | Distinguish category relation, curated comparison, blend component and published combination. Quantities belong to the correct component; a relationship is not a recommendation. |

The field reconciliation must account for the whole `006` section 8 inventory, not just the
fields already visible in the integrated page:

- Identity and classification: former slugs, synonyms, type, category, guide category,
  class, regulatory status, evidence/safety grades, difficulty, review date and lifecycle.
- Chemistry: formula, molar mass, CAS, sequence, public identifiers, structure and format,
  versioned atom/bond/region descriptions and ordered images.
- Facts: half-life text and hours; sealed and reconstituted shelf-life text and days;
  mixed shelf-life minimum/maximum, basis and explanation; presentation/vial size; cited
  usual dose and ceiling; frequency, primary and other routes, concentration, storage
  temperature and syringe example.
- Bilingual content: summary, description, mechanism, usage overview/protocol,
  dosing by objective/protocol, titration, cycle, benefits, risks, contraindications,
  timeline/expectation timeline, technique/administration steps, storage instructions,
  important notes, combinations/stacks, questions/answers, preparation steps/materials,
  drug interactions, food timing, consensus and evidence note.
- Structured records: reconstitution rows and comparable presentations where provided,
  protocol tiers, cycle estimates, blend quantities, full citations and content provenance.

No runtime request connects directly to a reference application to fill a missing widget.
Use the product's approved public API and imported database records. Private import details,
source-review notes, credentials, supplier data and confidential material do not appear in
public copy, responses, assets or this plan.

## 3. Single ownership of content

### Owner refinement: visual, functional reading (2026-12-09)

The owner explicitly rejects long, tedious guide text and requires functional, rich,
interactive, well-illustrated widgets. Design the primary reading as a visual tool, with a
short explanation and an obvious useful action. Preserve the complete existing content in
contextual details, without duplicating it or making it the default page layout.

| Widget | Primary experience | Complete content remains available through |
| --- | --- | --- |
| Molecule | Large real 3D viewport, synchronized sequence, selected-part inspector and compact controls; calculated 3D first | Selected-part details, properties disclosure, source/version and accessible tables within the same workspace |
| Preparation | Illustrated materials and one step at a time; input-driven concentration and syringe immediately respond together | Expandable step detail, published preparation rows and a single formula explanation |
| Informational ranges/cycle | Comparable published intervals and actual phase timeline with selected details; exact units alongside the visual | The same data in an accessible table, with route/frequency/source and estimate assumptions; never manufactured chart points |
| Research | Filterable study/evidence cards explaining what was studied, in whom, what was observed and the limits; mechanism diagram | Full study context and canonical scientific references. A numeric chart requires actual measurements, not decorative waves |
| Safety/context | Prioritized illustrated care points and topic filters for published risks, contraindications and interactions | Full wording and citation context within each item; no personal health questionnaire or implied permission |
| Technique | Accessible illustrated body regions and published step selection, with a visible explanation of the selected region | Ordered instructions and relevant limitations; public interaction never records personal history |
| Storage | Clear sealed/prepared states, an actual temperature range and published handling milestones | Exact shelf-life basis, ranges, conflicting source context and full handling text |
| Relations/FAQ | Typed relation explorer, meaningful filters and searchable questions with unique links | Full relation explanations and complete answers on demand, without a second copy of the same prose |

Each widget must have a documented purpose, real data, a meaningful interaction, observable
feedback, a useful illustration/visualization and an equivalent text or table. Use a brief
headline and one or two short explanatory sentences as the default, rather than a copied
article. This is a presentation default, not a truncation rule: important safety context
remains immediately visible when needed. Full original content is never silently shortened
or removed. Technical implementation labels and repetitive absence cards are not a reading
experience. Use the existing available data; resolve gaps with its owner rather than adding
fictional numbers, timelines or polished empty widgets.

Each item below has one full-content owner. A terse hero value, navigation link, or citation
marker may point to that owner; it must not reproduce its complete prose or another stateful
tool. Hiding an empty section under `005/AC-003.1` preserves the capability without filling
the page with empty cards. Known absence that changes interpretation is explained once in
the nearest useful context.

Proposed component names describe responsibilities. They are not claims that components
already exist. Reusable presentation and interaction primitives belong in
`packages/ui/src/components/UI/`; product-specific API adapters remain app-owned.

| Owner region | Capabilities and actions | Semantics and meaningful media | Acceptance and qualified authority |
| --- | --- | --- | --- |
| Identity and orientation | Breadcrumb, product name and synonyms, type/category/class, concise summary, review date, compact evidence/safety/regulatory badges, inventory entry | `GuideHeader`, `ProductIdentity`, `FactSummary`, existing badge and button primitives. One editorial hero may orient the reader; it is labeled illustration and does not claim molecular identity. | Real published identity and units; draft/archive is not public; original route and product selection survive inventory sign-in handoff. `005/FR-003`, `005/FR-006`, `005/AC-003.2`, `005/AC-006.1`; `009/FR-001`, `009/FR-003`, `009/FR-010`. |
| Media gallery | Select ordered images/diagrams, previous/next when applicable, counter and accessible zoom | `MediaGallery`, `MediaDialog`. Prefer explanatory molecule/preparation illustrations over repeated container photos. Do not invent additional images to make the gallery look populated. | One image is sufficient when it is the only useful media; selected thumbnail is announced; dialog traps/restores focus and closes with Escape; errors retain text and product identity. `009/FR-008`, `009/FR-009`, `009/NFR-001`. |
| Contextual navigation | Jump to each available section, follow current location, use direct section links | `SectionIndex`. One index with stable IDs, wrapping layout and meaningful labels; a small-screen disclosure may present the same destinations. | Keyboard order and focus are logical; sticky UI never obscures target content; no horizontal navigation scrollbar; omitted sections have no dead destination. `005/FR-003`, `005/AC-003.1`; `009/FR-002`, `009/NFR-001`. |
| Summary and description | Concise explanation, complete description, concepts linked to glossary, optional overview/full presentation of the same source | `GuideOverview`, `ContentDisclosure`, `GlossaryLink`. Prose explains purpose, context and limitations in plain language. A diagram is added only when it explains a specific concept. | No duplicate summary articles or invented reading-mode feature; a depth control preserves all content and exposes selected state/panel association. Translation and source meaning remain intact. `005/FR-003`, `005/FR-010`, `005/FR-016`, `005/FR-023`; `009/FR-003`, `009/FR-009`. |
| Molecular workspace | Structure sources, interactive viewport, sequence, selection, measurement, properties and descriptions | `MolecularExplorer`, `StructureSourceTabs`, `MoleculeViewport`, `SelectionInspector`, `SequenceMap`, `StructureLegend`, `StructureTable`. See section 4. One coordinated workspace replaces duplicated viewer blocks. | Full control and fallback criteria require the pending functional amendment and ADR0015 resolution. Preserve existing textual properties meanwhile. `006` section 8; `009/FR-009`, `009/AC-009.1`, `009/AC-009.2`; **pending explorer amendment**. |
| Chemical and technical details | Formula, molar mass, CAS, public identifiers, sequence, structure version/origin and useful technical properties; copy individual values | `PropertyList`, `TechnicalDetails`, `CopyValue`. Advanced format metadata belongs in a disclosure. Molecular properties and the inspector read the same source. | Copy returns the actual selected value with readable failure fallback; null is not zero; conflicting identities prevent an asserted molecular match. No technical format card in the primary reading path. `005/FR-003`; `006` section 8; `009/FR-009`, `009/FR-012`. |
| Evidence and safety | Explain grades, evidence context, risks, contraindications, effects, important notes and limits; inspect associated citations | `EvidenceSummary`, `SafetyPanel`, `EvidenceBadge`, `CitationMarker`. Hero badges are short links to this explanation. Meaningful risk grouping uses text and symbols as well as color. | Distinguish risk from missing information and community from scientific publication. Keep every available section without duplicating the same lists. No unverified efficacy or safety promise. `005/FR-003`, `005/FR-021`, `005/FR-025`; `001/FR-051`; `009/FR-008` to `009/FR-010`. |
| Preparation | Materials, published preparation steps, reconstitution table, comparison of available presentations, step selection and guided reading; open the shared calculator | `PreparationGuide`, `MaterialChecklist`, `InstructionStepper`, `ReconstitutionTable`. Purposeful illustrations show the published step or the relationship between mass, diluent and concentration. | A checklist is local reading assistance, not a persisted completion record. Presentation comparisons reuse the same mass/volume/concentration rows and never become commercial variants. No unsupported clinical instruction is added. Steps and rows have accessible text and units; absence does not become a generic tutorial. `005/FR-003`, `005/FR-011`; `009/FR-008`, `009/FR-009`. |
| Local calculation | User-entered vial mass, diluent and dose; concentration, volume, U-100 units and supported derived results; unit explanation and readable syringe scale | Reuse `ReconstitutionCalc` behavior through `ConcentrationCalculator`, `SyringeScale`, `CalculationResult`, `UnitField`. One state owner serves preparation/dose entry points. | User input is independent of any cited dose; no automatic records or network transmission; equivalent numerical and visual results; explicit invalid/empty/zero/negative/out-of-range/non-finite/underflow states. `005/FR-011`, `005/AC-011.1`, `005/AC-011.2`, `005/FR-025`; `009/AC-010.1`. |
| Administration technique and rotation | Published technique and administration steps, illustrated regions, explanation of rotation; link to the authorized app flow if one exists | `TechniqueGuide`, `BodyRegionDiagram`, `InstructionStepper`. Public diagrams are informational, with no personal site history, selected patient or fabricated previous site. | No public personal history or clinical action is introduced. Each diagram has equivalent text; content without governing approval is not published. `005/FR-003`; `009/FR-009`, `009/FR-010`; private records remain under `001`. |
| Described dose ranges and tiers | Published tier table and spectrum, dose by objective, route, frequency, timing and titration descriptions; filter published rows | `ProtocolTierTable`, `RangePlot`, `PublishedContentFilter`. A D3 range plot is useful only for comparable bounds with compatible units and source context. | Levels remain source descriptions, never an assessment of the visitor. Missing bounds are not zero; conflicting sources are not averaged; a filter never sets calculator/personal values. `005/FR-003`, `005/FR-025`; `006` section 8; `009/AC-010.1`. |
| Cycle and estimate | Published phase/frequency/duration/route table, cycle timeline, amount and vial estimate; reference estimate where permitted by governing requirements | `CycleTimeline`, `PhaseTable`, `EstimateSummary`. D3 shows actual phase spans; the table owns exact values. One estimate model supplies quantity and any allowed reference calculation. | No fabricated week/day milestones. Explain computation, rounding and missing inputs; an estimate is not a shop price, offer, checkout or member dose. Reconcile the public no-sales rule and applicable estimate disclosure before exposing a reference amount. `005/FR-003`; `006/FR-005`, section 8; decision0007; `009/FR-009`, `009/FR-010`. |
| Research and mechanism | Mechanism, benefits as reported, consensus, evidence note, timeline/expectation context and limitations; inspect study details | `MechanismDiagram`, `EvidenceContext`, `ResearchTimeline`, `DataChart`, `AccessibleDataTable`. D3 can connect published concepts or plot actual study outcomes with population, measure, units and uncertainty. | A concept map is labeled as such, not a quantitative effect chart. No fabricated improvement curve or personal outcome forecast. A study timeline is distinct from a treatment cycle. Any recommendation waits for section 1's clinical gate. `005/FR-003`, `005/FR-025`; `009/AC-009.1`, `009/AC-009.2`; 005/FR-026 **pending amendment** where applicable. |
| Interactions and food context | Published interaction and food-timing information with study context, conflicts and limitations | `InteractionList`, `ContextNote`, reusable citation components. A relationship visualization must describe the actual relationship and its direction or uncertainty. | Missing interaction data does not say that no interaction exists; no automatic permission or personal recommendation. General recommendation behavior waits for XNU-104. `005/FR-003`, `005/FR-025`; `009/FR-010`; 005/FR-026 **pending amendment**. |
| Storage and disposal | Temperature, light protection, sealed/reconstituted shelf life, basis/range/explanation, opening context and published disposal notes | `StoragePanel`, `ShelfLifeTable`, `TemperatureRange`. A concise visual shows a real range with units; full handling text lives here, not in repeated hero cards. | Keep source-specific conflicting durations visible; no guessed expiry date or private open date in the public guide. Zero-day, absent and invalid durations differ. `005/FR-003`; `006` section 8; `009/FR-008`, `009/FR-009`. |
| Blends, relationships and comparison | Component selector and component links/amounts, same-category related products, published combinations/stacks, existing comparison route and curated pairs | `BlendComposition`, `ProductRelationList`, `RelationMap`, `ComparisonLink`, reusable filters/cards. D3 may explain composition or relation type; it must not imply clinical compatibility. | One relationship collection with typed reasons; component change updates structure identity and facts coherently. No duplicate related carousels or comparison engine. Unavailable component links are handled; quantities cannot be silently combined. `005/FR-004`, `005/FR-005`, `005/FR-007`, `005/FR-008`, `005/AC-004.1`, `005/AC-007.1`; `009/FR-010`. |
| Questions and answers | Published questions, topic filter/search when specified, accordion, count and individual question links | `QuestionList`, `QuestionFilter`, `Disclosure`, `CopyLink`. Local explanations remain local help rather than duplicating the FAQ article. | Filtered count and no-result state reflect real questions; copied link opens the correct question and restores useful focus; no placeholder questions passed off as product content. `005/FR-003`; `009/FR-003`, `009/FR-008`, `009/NFR-001`; expanded filtering behavior needs explicit acceptance criteria in its slice. |
| References, glossary and informational notice | Stored classified citations and full scientific metadata, community distinction, contextual glossary links and the required fixed notice | `CitationList`, `CitationDetail`, `CitationMarker`, `InformationalNotice`, existing glossary navigation. One canonical reference list; in-text markers navigate to it. | Retain agreeing publications separately; no commercial reference identity in public copy; the fixed notice stays visible; no redundant second reference panel or invented five-class substitute for scientific classification. `001/FR-051`; `005/FR-021`, `005/FR-025`, `005/AC-021.1`, `005/AC-025.1`, `005/AC-025.2`; `009/AC-004.1`. |

## 4. Molecular control and semantic contract

These rows define the required design handoff and proposed functional acceptance floor.
They must be converted into approved feature acceptance criteria before advanced explorer
implementation. They are not new `FR` or `AC` identifiers and do not assert delivery.

| Capability or action | Contract and semantics | Observable acceptance and evidence required |
| --- | --- | --- |
| Source choice and initial view | Separate `calculated-3d`, published coordinates, published 2D and sequence. Carry chemical identity, source, version, units, generator and non-experimental label. | For a verified calculated DSIP model, calculated 3D opens first. A published 3D choice is available only with verified coordinates. Source changes retain product/component context and announce the active source. Source failure leaves 2D, sequence and text usable. |
| Structure identity and blend selection | Stable product/component mapping and per-source atom/bond/residue identifiers; no match inferred solely from name or an editorial image. | Selecting a blend component updates its structure, sequence, properties, provenance and selection together. A missing component model is not replaced by the previous component's model. |
| Orbit, pan and zoom | Three.js viewport owns camera interaction; a text-based alternative remains independent of WebGL. | Mouse/touch controls work without accidental selection during drag; zoom remains bounded and readable. Keyboard alternatives and buttons perform equivalent navigation; page scrolling and browser zoom remain usable. |
| Center and reset | Reset camera/target to a reproducible view; define whether selection is retained. | Center works after pan/zoom and after resize. Its name and feedback explain the action; reset does not silently change source or selected component. |
| Select atom | Atom ID, element, atom index, charge and descriptions where published, source coordinates and structure version. | Click and keyboard selection highlight the same atom and update the inspector and accessible table. Missing charge or description stays absent, not inferred from color. |
| Select bond | Bond ID, endpoint atom IDs, order/type and source-specific descriptions. | Bond-only mode remains selectable by pointer and keyboard; inspector names both endpoints. Bond selection is implemented, not just a toolbar label or a second atom click. |
| Select residue or region | Sequence position and residue/region mapping to structure IDs, published descriptors and descriptions. | Sequence selection highlights the mapped structure and vice versa. A missing mapping is explained rather than selecting arbitrary atoms. |
| Measure | Source coordinate system and units; calculated geometry remains labeled calculated. Preserve original coordinates separately from render transforms. | Select two points, inspect distance in Å, clear and restart. Zoom, centering and render scale do not change the reported distance. Missing/invalid coordinates disable measurement with a reason. Calculated distance is not labeled experimental. |
| Representation layers | Atoms plus bonds, atoms only, bonds only; selected mode has accessible state. | Every mode changes the viewport and keeps the inspector/table consistent. Hidden objects cannot receive misleading selection; available selections remain operable. |
| Hydrogen visibility | Chemical element IDs and bonds incident to hidden atoms. | Hide/show affects the intended atoms and associated bonds consistently, exposes pressed state and preserves a comprehensible selection. No invisible hydrogen is selected by raycasting. |
| Labels and legend | Element colors, representation meaning, optional IDs/residue labels and published descriptors. | Labels toggle meaningfully without hiding required context; color has text/symbol equivalents. Legend and inspector use the same terminology and units. |
| Contextual explanation and expansion | Locale-aware descriptions bound to structure version and selected atom/bond/region. | Concise explanation expands to the full stored description without clipping or duplicated prose. No generated claim is used when a description is absent. |
| Fullscreen | Viewport and its controls/inspector have an explicit fullscreen boundary. | Enter/exit works by keyboard and browser controls; Escape returns focus; source/selection remains understandable; resize updates the camera and renderer. |
| Auto-rotation and reduced motion | Optional rotation is a visual navigation aid, never a molecular simulation or scientific trajectory. | Rotation is controllable, pauses when requested and respects reduced-motion settings. Starting rotation does not change scientific values. |
| Performance feedback | FPS derives from the active renderer and is presented as an optional technical detail. | Toggle shows a real reading only while the renderer is active; hidden/unmounted views stop unnecessary animation and release resources. FPS is not product efficacy or a service-availability signal. |
| Copy, clear and technical details | Copy the selected stored value/sequence with its label where useful; clear resets selection/measurement only. | Copy succeeds or offers manual text on permission failure. Clear restores a defined empty selection state. Internal storage formats remain inside technical details. |
| Keyboard and accessible equivalent | Native controls plus semantic source tabs, roving/structured selection as approved, focusable table and inspector announcements. | Tab/Enter/Space/Escape and approved arrow behavior reach every equivalent action. Canvas-only selection is insufficient. A screen-reader user can inspect atoms, bonds and residues without dragging or seeing 3D. |
| Failure and malformed structure | Validate payload, counts, IDs, units, finite coordinates and identity before rendering; WebGL or asset failure is separate from absent data. | A malformed model is not silently repaired with random geometry. Retry and the valid 2D/sequence/table alternatives remain available; no permanent loading spinner or successful state after failure. |

Three.js is reserved for the molecular viewport. D3 is suitable for a synchronized
sequence/residue map, compatible published dose ranges, cycle phases, research concepts or
measures, and typed product relations. These graphics share their canonical data with
tables and do not become separate sources of scientific facts. A plain table or illustration
is preferable when an interactive plot adds no useful understanding.

## 5. Shared state and visual requirements

| State or concern | Required presentation and verification |
| --- | --- |
| Loading | Labeled skeleton or progress for the actual pending region. Keep identity/navigation stable where known. Assistive technology receives a useful busy state. |
| Empty section | Omit absent guide sections and their navigation under `005/AC-003.1`; use one nearby explanation when the absence changes interpretation. Do not create a page of repeated empty metrics. |
| Unavailable source | Name the unavailable capability in user language, keep valid alternatives and allow retry when meaningful. Do not substitute an editorial illustration as verified structure. |
| Malformed or conflicting data | Keep incompatible sources/units distinguishable; reject invalid rendering/calculation. Route the reproducible finding to its existing owner or a new Linear task instead of guessing a value. |
| Zero, null and omitted value | Preserve zero when valid for the field; show absence as absence. A zero measure can be meaningful while zero diluent is invalid. No truthiness-based conversion of zero to missing. |
| Validation | Visible label, unit, associated error and accessible summary when needed. Keep entered values. Empty, negative, out-of-range, non-finite and precision failures suppress misleading results. |
| Failure | Error feedback with retry or a useful alternative; no false save/copy success and no claim that a request completed when it failed. |
| Denied or non-public | Public guide never leaks draft, archived, source-review or private health records. Inventory handoff uses the authorized customer flow; public widgets do not acquire personal history. |
| Success | Announce the real outcome. Local selection/calculation is described as local; it does not imply persisted state. |
| Typography and color | Orbitron for the approved display hierarchy, Inter for sustained reading, JetBrains Mono for measured values/formulas/identifiers; primary `#4265f9`, accent `#38bdf8`, approved dark surfaces. Verify actual loaded fonts, line length and mixed-language content. |
| Responsive and keyboard | Review at 1440, 1024 and 390 px; no document overflow or horizontal section scrollbar. Tables/graphics retain equivalent content, actions and visible focus. Fixed chrome does not cover content or focused controls. |
| Illustration and charts | Add media to explain a specific concept, action, measurement or relationship. Scientific images match verified identity; editorial assets are identified. Every quantitative graphic names measure/unit and has a readable table/text alternative. No fabricated curves, doses, efficacy scores or operational status. |
| Localization | PT/EN interface and content follow the governing publication rules; no raw internal field IDs or untranslated enum values. Numeric formatting changes presentation without changing units or domain values. |

## 6. Prototype gaps to close without duplicating features

| Saved reference evidence | Mitigation in the delivery plan |
| --- | --- |
| `guide-board.html` contains the newer explorer, an older structure block and a separate D3 lab, each with repeated controls | Use one molecular workspace with shared source and selection state; retain capabilities, not redundant blocks. |
| Inline handlers and `guide-poc.mjs` both handle several controls, and some actions only display prototype messages | Build one tested action owner per capability. Do not copy prototype event wiring or call a toast a completed action. |
| The prototype initializes preparation dose from the cited snapshot dose | The production local calculator uses independent user input/defaults permitted by its approved spec; add a regression that changing the published dose never changes the input. |
| Research curves and timelines show generic shapes/milestones despite unavailable values | Replace with actual published data and a matching table, or omit the empty section/use an honest conceptual illustration. Never preserve fabricated numeric storytelling as a feature. |
| FAQ copy actions point to the same generic FAQ hash | Give each published question a stable destination and copy that exact link; test reopening it. |
| Source selection, copying and viewer controls do not demonstrate every promised semantic/keyboard state | Verify all rows in section 4 after its approval, including bond selection, calibrated distance, hidden hydrogen, focus restoration and resource cleanup. |
| References appear in more than one full panel | Keep one canonical list and use local citation markers. Preserve each scientific record and its classification. |
| Historical audit calls clinical recommendations and 3D merely candidates, while later visual decisions exist | Reconcile the approved visual history with the current spec/ADR statuses explicitly. Complete the clinical and explorer gates in section 1 before new behavior; do not erase the accepted visual intent or bypass formal approval. |
| Old approval data says DSIP is not published | Verify current public API/database identity and lifecycle with the responsible data agent; use real imported records when available. Retain snapshots only as historical design evidence. |

## 7. Verification and release evidence

The implementation plan must assign real tests to each accepted widget slice. Existing
`e2e/public-populated-visual.spec.ts` proves part of the published category/product flow,
citation metadata/community distinction, missing citations, independent calculator input,
related link and viewport behavior with isolated test records. It does not prove the entire
rich guide, importer, clinical amendment or molecular explorer. Preserve its assertions and
extend the appropriate suite rather than replacing it with screenshot-only coverage.

| Proof group | Required evidence |
| --- | --- |
| Imported data integrity | Compare the same product through the approved imported database record and its authorized source record; record field/unit/locale/publication differences through the data task owner. Test the exporter-to-database-to-public-contract path; a browser comparison alone is insufficient. |
| Real guide content | Playwright opens a real published product through the catalog, reads every available section, sanitized prose, structured rows and citations, and verifies omitted empty sections and draft/archive exclusion. Assert raw markup/JSON/SDF is not substituted for UI. |
| Local arithmetic and privacy | Drive valid and invalid input through the real screen; verify known arithmetic, units, independent cited dose, finite values, equivalent visual/text output and no request carrying entered values. |
| Molecular acceptance after approval | Real API/Postgres structural records feed the real viewer. Exercise every control in section 4 with keyboard and pointer, calculated/published distinction, original-coordinate distance, blend switching, missing source, malformed data and WebGL failure. Screenshot evidence supplements these assertions. |
| Clinical acceptance after formal reconciliation | Cover each approved `005/AC-026.x`, including refusal to publish without a linked stored publication and absence of personal instructions or commercial identities. Do not treat these pending tests as permission to implement early. |
| Accessibility and responsive behavior | Automated checks plus manual keyboard/screen-reader review; fonts loaded; contrast AA; 1440/1024/390 px; zoom; modal focus; section targets; reduced motion; equivalent tables and no horizontal page overflow. |
| Publication and routing | Verify both locales, inventory handoff, canonical/alternate metadata, redirects, publication refresh and archive disappearance under their governing requirements. A rich guide must preserve the existing route and actions. |
| Release traceability | Record exact code head, API head, migration/schema version, import report/artifact checksum, sanitized evidence, commands, test results and approved spec/ADR references. Local evidence and CI real-Postgres merge gates remain distinct. |

No row is complete because it is documented, illustrated, or rendered as a static reference.
Completion requires the governing approval, data contract, implementation and applicable
Playwright proof through the real screen, API and Postgres, together with required checks.

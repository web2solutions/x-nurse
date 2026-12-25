# Spec 009: Interface experience across product surfaces

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-06
- **Last updated:** 2026-12-25
- **Related:** [001 — MVP domain](../001-mvp-domain/spec.md), [003 — backoffice](../003-backoffice/spec.md), [005 — public site](../005-public-site/spec.md), [007 — weight training](../007-weight-training/spec.md), [008 — nutrition](../008-nutrition/spec.md), [0005 — web platform and code standard](../../decisions/0005-web-platform-and-code-standard.md), XNU-232

This specification describes the visual and interaction experience across the existing
product surfaces. It does not add domain behavior. Specs 001, 003, 005, 007, and 008 remain
the source of truth for the data, permissions, calculations, and lifecycle of each flow.
The owner approved the visual direction and continuation of this specification in conversation
on 2026-12-06. Implementation follows the prerequisites in the plan and governing specs.

## 1. Problem

Visitors, customers, and operators use different parts of the product to discover information,
record their activities, and manage content. Screens need a consistent identity and controls
that communicate the purpose, available actions, and actual state of each domain without
obscuring evidence or sensitive data.

## 2. Goals

- Give every surface a coherent visual identity and navigation appropriate to its audience.
- Make each page's purpose, primary action, information, and available states clear.
- Reuse consistent interface components across surfaces where their purpose is shared.
- Present images, diagrams, and charts when they help explain information or progress.
- Preserve accessibility, privacy, language parity, and the rules of the governing specs.

## 3. Non-goals

- Changing a dose, calculation, permission, retention rule, source, or domain lifecycle.
- Creating a purchase flow, diagnosis, or external public ownership attribution. Spec 025 owns the prescription suggestion.
- Using fabricated evidence, metrics, or clinical data as real product content.
- Delivering a store-distributed mobile application ahead of its separate delivery plan.
- Publishing training media before the owner supplies media the product may distribute.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Person using the public site without an account | Discover, read, compare, and calculate with context |
| Customer | Signed-in account holder or linked member | See and act on records their role may access |
| Operator | Backoffice user with one or more roles | Perform allowed editorial, support, finance, or administrative tasks |
| Developer | Person inspecting the data model | Find entities, fields, and relationships on the model canvas |

## 5. User scenarios

### Scenario 1: Discover and add a product

1. A visitor finds a published product through the catalog and opens its informational guide.
2. They inspect the available sections, facts, and classified references.
3. They choose to add the product to inventory and, after signing in if needed, see it selected.

### Scenario 2: Review and act on a scheduled dose

1. A customer opens the schedule for an authorized member and sees the current local day.
2. They identify a pending dose and confirm or reject it.
3. The interface shows the persisted outcome and the allowed undo action.

### Scenario 3: Review a conflicting catalog value

1. An authorized editor opens a field with several contributing values.
2. They see each value, its source class, and the conflict or agreement state.
3. They confirm a value and see publication and public-site refresh status.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The public site, customer app, and backoffice use the approved dark visual direction: dark surfaces, clear light text, and electric-blue emphasis. The public interface does not disclose an ownership link to another product or company. | Must |
| FR-002 | Each surface provides navigation appropriate to its audience. The customer interface supports desktop and mobile browsers; the backoffice provides its operator desktop experience. The later mobile application preserves the same domain behavior. | Must |
| FR-003 | Every page presents its purpose, relevant information, and available actions. Repeated interface elements communicate equivalent actions and states consistently across pages. | Must |
| FR-004 | The public experience covers the published catalogs, product guides, comparisons, editorial content, glossary, calculators, news, public links, and legal pages specified by 005. Product guides show all available specified sections, classify references, and show the required informational notice. | Must |
| FR-005 | The customer experience covers identity, profile and group, catalog, stock, protocols, schedule and usage, progress, simulator, laboratory results, calculators, orders, alerts, sharing, affiliates, feedback, and account controls specified by 001. | Must |
| FR-006 | The backoffice presents content editing, publication, source review, account support, affiliates, operators, audit, scheduled work, exchange rates, and legal content according to the operator's permitted role and spec 003. | Must |
| FR-007 | The training and nutrition experiences present the programs, routines, sessions, history, sharing, food diary, targets, and measurements specified by 007 and 008, subject to those specs' approval and delivery prerequisites. | Must |
| FR-008 | A screen communicates loading, empty, no-result, validation, denied, failure, and success states when each is applicable. A failed action does not appear as a persisted success. Destructive and other confirmed actions follow the governing domain spec. | Must |
| FR-009 | Images, diagrams, and charts are used where they help explain the content. Charts identify the measure and unit and provide a readable textual or tabular alternative. Missing data is distinguished from zero. An illustration does not assert an unverified scientific identity. | Must |
| FR-010 | Health and personal data, private actions, and source-review details are shown only to the audiences permitted by the governing specs. The interface does not turn informational source content into an automatic clinical action. Spec 025 may show a suggested dose, marked as not accepted. | Must |
| FR-011 | The data model canvas retains the entity, field, relationship, filter, pan, zoom, and error-display behavior of 004. | Must |
| FR-012 | The interface specification identifies the components and their purposes for every surface and page family listed in the component inventory below. Reused elements keep consistent interaction and presentation without changing domain behavior. | Must |

### Component inventory

All surface layouts include navigation, a page heading, responsive content regions, and
the feedback states applicable to the current action. The entries below add the
domain-specific elements. They do not add a feature to the governing domain spec.

| Surface and page family | Components and purpose | Governing requirements |
| --- | --- | --- |
| Public home and catalogs | Search, categories, result count, filters, and product cards help visitors find published content. | 005/FR-001, 005/FR-002 |
| Public product and blend | Product identity, available media, facts, section navigation, guide sections, blend links, citations, notice, and inventory action support informed reading and entry to the customer app. | 005/FR-003 to FR-006, 005/FR-021, 005/FR-025 |
| Public comparison, guides, and glossary | Product selectors, matching attribute rows, suggested pairs, article content, glossary search, and related links support comparison and learning. | 005/FR-007 to FR-010 |
| Public calculators | Input fields with units, validation, results, and the required notice explain local arithmetic. | 005/FR-011, 005/FR-021 |
| Public news, links, and legal pages | News rows, a read-only shared protocol, affiliate landing, legal content, and not-found navigation provide the specified public information. | 005/FR-012 to FR-015, 005/FR-022 |
| Public foods, exercises, and programs | Labeled catalog values and the program structure make the appropriate public information readable under the launch rules. | 007/FR-009, 008/FR-014 |
| Customer identity, account, and group | Sign-in and recovery forms, profile fields, group settings, member list, invitations, session controls, export, and deletion support account and household administration. | 001/FR-001 to FR-004, 001/FR-048, 001/FR-049 |
| Customer catalog and calculations | Search, product records, comparison rows, formula composition, calculator inputs and results, and saved calculations support information and arithmetic. | 001/FR-005, 001/FR-006, 001/FR-028, 001/FR-029, 001/FR-050, 001/FR-051 |
| Customer inventory and orders | Inventory cards, item fields, status, quantities, dates, reconstitution, history, order items, costs, and receiving controls show what the group owns. | 001/FR-007 to FR-009, 001/FR-034, 001/FR-035, 001/FR-042, 001/FR-046 |
| Customer protocols and doses | Protocol state, member and substance fields, frequency and phases, inventory selection, calendar, windows, dose actions, usage history, and injection-site controls organize use. | 001/FR-010 to FR-022, 001/FR-038, 001/FR-039, 001/FR-044 |
| Customer progress and labs | Weight records, photo comparison, concentration graph, laboratory entries, and confirmation of extracted values present the member's own records. | 001/FR-023, 001/FR-024, 001/FR-040 |
| Customer alerts and sharing | Feed, alert settings, link and calendar controls, affiliate records, news, feedback, and assisted-entry confirmations support the remaining account flows. | 001/FR-025 to FR-027, 001/FR-030, 001/FR-036, 001/FR-037, 001/FR-045, 001/FR-047 |
| Training | Program and exercise listings, routine editor, set inputs, previous-set history, timer, plate breakdown, volume and records, suggestions, follow controls, and feed present training as defined by its spec. | 007/FR-001 to FR-014 |
| Nutrition | Food search, quantities, diary entries, nutrient detail, target settings, missing-input feedback, measurements, and formula results present nutrition as defined by its spec. | 008/FR-001 to FR-017 |
| Backoffice catalog and publishing | Filters, bilingual editor, preview, validation, version history, source comparison, and publication state support editorial work. | 003/FR-005 to FR-010, 003/FR-025 to FR-031 |
| Backoffice support and operations | Masked fields, justified reveal, deletion requests, feedback, affiliates, operator roles, audit, jobs, exchange rates, and legal versions support authorized operators. | 003/FR-004, 003/FR-011 to FR-024 |
| Model canvas | Entity cards, fields, relationship lines, area lanes, search, zoom, movement, details, and file errors help developers inspect the model. | 004/FR-001 to FR-013 |

### Acceptance criteria

The approved [molecular-explorer amendment](amendment-molecular-explorer.md) extends this
baseline with FR-013–018 and their acceptance criteria. The owner authorized implementation
on 2026-12-09; it introduces no clinical advice or changes to catalog import ownership.

- **AC-001.1** — Given any public or signed-in surface, when it is displayed, then it uses dark surfaces, legible light text, and blue emphasis, with no public ownership attribution.
- **AC-002.1** — Given the customer app on a narrow viewport, when a person navigates and completes a supported flow, then controls remain reachable and labels remain associated with their controls.
- **AC-003.1** — Given two pages that offer the same action, when the actions are displayed, then their labels and visual treatment communicate the same purpose.
- **AC-004.1** — Given a published product with available guide sections and citations, when a visitor opens it, then the available sections, citation classes, and informational notice are shown as required by 005.
- **AC-005.1** — Given a pending dose and an authorized customer, when confirmation succeeds, then the page shows the returned state and available undo action as required by 001.
- **AC-006.1** — Given an operator without a permitted role, when they open a restricted area or action, then the interface denies access and the server also rejects the action.
- **AC-007.1** — Given an approved and implemented training spec, when a member logs a set, then prior history is identified and does not prefill the set; the volume chart counts completed work sets as defined by 007.
- **AC-007.2** — Given an approved and implemented nutrition spec, when a nutrient is zero or absent, then the interface distinguishes the two as required by 008.
- **AC-008.1** — Given a failed save, when its response arrives, then the interface shows a failure and does not claim the save succeeded.
- **AC-009.1** — Given a chart with data, when it is displayed, then its measure, unit, and text or table alternative are available.
- **AC-009.2** — Given no data for a chart, when it is displayed, then an empty state appears and no values are invented.
- **AC-010.1** — Given a cited product dose, when a visitor reads its guide, then the dose is informational and is not copied into a personal record or calculator input.
- **AC-011.1** — Given a readable model schema and an unreadable one, when the canvas loads, then the readable entity is shown and the unreadable file is named.
- **AC-012.1** — Given a page family in the component inventory, when its interface is reviewed against its governing spec, then the applicable components and actions are present or show their specified empty or unavailable state.
- **AC-012.2** — Given an interaction shared between two surfaces, when it is presented, then equivalent labels, keyboard behavior, and feedback identify the same action without exposing data unavailable to either audience.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Interfaces meet WCAG 2.1 AA and support keyboard navigation. | Automated accessibility checks and manual keyboard and screen-reader review |
| NFR-002 | Fixed interface text is available in English and Portuguese. User-entered text is not translated automatically. | Representative flows in both languages |
| NFR-003 | Public pages retain the rendering, indexing, performance, and browser requirements of 005. | The checks specified by 005 |
| NFR-004 | No personal or health data is stored or exposed beyond the governing specs. | Access, storage, and privacy checks required by 001, 002, 003, 007, and 008 |
| NFR-005 | The implementation follows the repository's real end-to-end completion rule. | Playwright through the real UI, API, and Postgres for applicable behavior |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Interface component | A reusable visual and interaction element with a defined purpose and states |
| Surface | The public site, customer app, operator app, future mobile client, or model canvas |
| Empty state | Presentation when no applicable data exists; distinct from a numeric zero |

## 9. Health data and privacy

- **Data involved:** existing customer health and personal records, including training and nutrition where approved.
- **Who can see it:** only the account, member, group owner, follower, or operator permitted by the governing spec and action.
- **Protection, retention, and deletion:** the governing specs 001, 002, 003, 007, and 008 remain authoritative; this feature adds no storage or exception.

## 10. Edge cases and errors

- A public content section has no value: omit it when 005 requires omission; do not invent a value.
- An operation fails or access changes: show the returned failure or denial without reporting success.
- A chart has no measurements: show an empty state rather than fabricated values.
- A training exercise lacks authorized media: show its text and available attributes without media.
- A publication is saved but the site has not refreshed: show the pending state and later confirmation as specified by 003/FR-029.

## 11. Open questions

No domain behavior is introduced by this specification. Training and nutrition work follows
the approval and delivery prerequisites in those governing specs.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-06 | Drafted the cross-surface interface experience and traceability to existing domain specs. | Codex |
| 2026-12-06 | Added the component inventory and moved the specification to owner review. | Codex |
| 2026-12-06 | Owner authorized continuation after review; approved the specification. | Eduardo Almeida |
| 2026-12-06 | Shared controls gained keyboard focus handling, and a refused sign-in stays on the form. | Cursor |
| 2026-12-22 | Spec 025: a suggested dose is marked as not accepted. | Grok Build for Eduardo Almeida |
| 2026-12-24 | A public visual approval was recorded on 2026-12-24. The owner later said on 2026-12-25 that the current public visual is not approved. Spec stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-25 | A public visual approval was recorded from the 2026-12-24 session. The owner later said on 2026-12-25 that the current public visual is not approved. Spec stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Owner said the current public visual is not approved: "nao ta aprovado. existe um trabalho do codex de outro mac na rede trabalhando em um novo theme. trabalhe com ele". Spec stays Implementing. Visual approval waits on XNU-330. | Grok Build for Eduardo Almeida |

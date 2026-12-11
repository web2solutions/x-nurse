# Spec 004: Data model canvas

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-03
- **Last updated:** 2026-12-11
- **Related:** [001-dominio-mvp](../001-dominio-mvp/spec.md), [002-backend-plataforma](../002-backend-plataforma/spec.md), [003-backoffice](../003-backoffice/spec.md), [005-public-site](../005-public-site/spec.md), [006-seed-and-catalog-import](../006-seed-and-catalog-import/spec.md), [0003](../../decisions/0003-modelo-dados.md)

The development team keeps one JSON Schema document per stored data entity of the product and
reads them on a single canvas when deciding how the data model should evolve.

## 1. Problem

The product's stored facts are spread across three approved specs. The domain code only models
some of them, and it does not always match the specs. The team cannot see every entity, field,
field rule, and relationship in one place, so model decisions are made from memory.

## 2. Goals

- Every stored data entity named by specs 001, 002, 003, 005, and 006 has a JSON Schema the team can edit.
- A local utility shows those schemas on one canvas: entities, fields, field characteristics, and
  relationships, at a scale the team can read.
- Opening or reloading the utility reads the schema files as they are at that moment.

## 3. Non-goals

- The utility does not edit schemas, save layout, sign anyone in, or connect to customer data.
- The utility does not generate a database, an API, or production screens.
- The utility does not copy prices, plan caps, or catalog prose from anywhere else.
- Attributes a spec does not state are not added. Disagreements are shown as gaps.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Developer | Person changing the product's data model | The current entities, fields, rules, gaps, and relationships on one canvas |

## 5. User scenarios

### Scenario 1: Review the model

1. The developer opens the utility.
2. The canvas shows every stored entity from the schema files.
3. Each entity shows its fields and the characteristics of those fields.
4. Lines connect entities that the schemas relate.

### Scenario 2: A schema changed

1. The developer changes a schema file.
2. The developer reloads the utility.
3. The canvas shows the changed schema, not the previous copy.

### Scenario 3: A schema file is unreadable

1. One schema file is not valid JSON or does not carry the entity marker.
2. The utility names that file and the error.
3. The other entities still appear.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | There is one schema document for each stored entity in the mapping below, and no schema for a term the mapping excludes. | Must |
| FR-002 | Each schema states only attributes, enumerations, and relationships that specs 001, 002, 003, 005, 006, 007, or 008 state. A derived attribute is marked derived. An attribute the spec does not require or optionalize is marked as an unspecified obligation. | Must |
| FR-003 | Where a spec is silent, or the domain code stores something the spec does not name, the entity shows a gap. The schema does not invent the missing attribute. | Must |
| FR-004 | The utility shows every readable entity on one canvas at the same time. Entity cards do not overlap one another. An area title sits above the cards in its column and does not overlap them. | Must |
| FR-005 | Each entity card lists every field name in full, including nested names under their parent. The name is not clipped. The detail panel of the selected entity is outside the scaled board and shows each field's characteristics: name, type, obligation, whether it is stored or derived, enumerations and other constraints, and the rule text. | Must |
| FR-006 | The canvas draws each relationship recorded on the schemas, with its cardinality. | Must |
| FR-007 | Each time the utility is loaded, it reads the schema files from disk and draws those contents. A changed file appears after reload without a change to the utility's code. | Must |
| FR-008 | The developer can filter the canvas by entity name, field name, rule text, or gap text, and can pan and zoom the canvas. | Must |
| FR-009 | An unreadable schema file is reported on the canvas. Readable entities are still shown. | Must |
| FR-010 | The canvas names the calculations and terms that are intentionally not entities. | Must |
| FR-011 | The canvas opens at scale 1 and the board scrolls. Fit and zoom-out never go below 0.65. The developer can jump to an area column. Relationship lines whose entities are not selected stay quiet. | Must |
| FR-012 | The developer drags a card from any point on that card. The card is drawn above the others while it moves. A move that would cover another card or an area title does not apply. Dragging does not start a pan. Empty canvas is what pans the board. | Must |
| FR-013 | Each area is a tinted lane with its name and entity count. The toolbar groups the filter, zoom, and area jumps. The detail panel lays each field out as a row. A selected relationship shows its cardinality on the curve. | Must |
| FR-014 | Each card is a compact table: one row per field with its name, a short type (a format in place of `string`, `x[]` for arrays, `enum`), and marks for obligation, uniqueness, and derived values, then one row per relationship with the target title, field, and cardinality. The summary and the source move to the detail panel. A legend explains the marks. Over the panel a plain wheel scrolls. Over the board the wheel zooms around the pointer, as FR-022 states. | Must |
| FR-015 | With no entity selected, the side panel lists the pending decisions: every gap, grouped by entity, entities with more gaps first. Choosing an entity there selects it. A toolbar toggle limits the board to entities that have gaps. | Must |
| FR-016 | The detail panel lists the relationships that leave the entity and the ones that point at it, each by the other entity's title, name, and cardinality. Choosing one selects the other entity. | Must |
| FR-018 | A card with more than seven rows shows its first six and a bar that counts the hidden fields (with how many are required or derived) and relationships. Hovering the card, or focusing it from the keyboard, expands it over its neighbours to every row. | Must |
| FR-019 | A field row on a card or in the panel can be picked. The panel then shows every fact the schema holds about it: rule, description, type, obligation, persistence, uniqueness, unit, origin, format, enum values, limits, read-only, and its subfields, each one pickable. | Must |
| FR-020 | Opening an entity from the panel (decisions, relations) or from a relationship row on a card locks the focus on it (FR-021). The area buttons lock the focus on their domain. | Must |
| FR-021 | The board opens on the whole model, framed to fit the viewport. A click on an entity, or on a domain (its button or its column), locks the focus: a domain's column is centred and the other domains recede to a third plane; an entity is shown large, with every row, beside its domain column, which stays on a second plane and clickable, while the other domains recede to a third plane. A trail (Tudo › domain › entity) shows the focus; its close button or Esc returns to the view before the focus, and Tudo leaves every focus. With no focus, hovering a card magnifies it to reading size and dims everything but it and its neighbours. Over the board the wheel zooms by hand, as FR-022 states. | Must |
| FR-022 | The focused entity is drawn half again as wide as a column card, so its types are not cut, and the board is zoomed so the whole copy fits the view and is centred in it, never below a readable 60% (a taller copy starts at the top and the wheel pans to the rest). Moving between views (a focus, its close, the overview, the zoom buttons) glides there; a hand-driven pan, drag, or wheel follows the pointer at once, and a reduced-motion preference turns the glide off. Over the board the mouse wheel (and a trackpad pinch) zooms around the pointer, keeping the point under it in place; a sideways swipe pans, and dragging the background pans. The focused entity's own card in its column stays collapsed. | Must |
| FR-023 | A card is dragged and dropped in place: after four pixels it lifts and follows the pointer, its relationship curves follow it, and the board does not repaint until the drop. It moves freely in every direction, over other cards and column titles and above or left of the board's origin; over a taken place it shows so, and a drop there fits it into the nearest free place, gliding to it. Esc or a cancelled pointer puts it back where it was picked up. While the pointer rests near any edge of the view, the board keeps moving along with the card, frame by frame. A frame of the whole board includes cards moved above or left of its origin. The arrow keys move the focused card (Shift farther), as the keyboard way to drag. A status line, read by screen readers, says what happened. A **Reorganizar** button, shown while any card is moved, puts every card back in its column. A press anywhere on the board's view outside a card, also past the edge of the content and in every corner, grabs the stage and drags it in any direction. Pan and zoom change the board's transform in place, without repainting it, and the view shows no scrollbars. When the focused entity and its column do not both fit the view, the entity stays whole. | Must |
| FR-024 | Selecting an item explains its role in the model, worked out from the schema files only. A domain: its size, its most referenced entities, and the domains it depends on and that depend on it. An entity: a role (immutable record, generated by the system, central entity, link, independent, detail of its owner, reference table, or intermediate) with why, what it belongs to, what it may point to, what uses it, and its open decisions. A field: a role (identifier, calculated value, state or category, point in time, yes/no switch, measure, data group, list, or descriptive attribute) with what its obligation means and whether it is read-only. | Must |
| FR-017 | Secondary header text (how the canvas reads the files and the terms that are not entities) sits in a closed disclosure. The read time is shown in local date and time. Each area jump shows its entity count. | Must |

### Entity mapping

Stored entities from spec 001, section 8:

Account, Profile, Group, Member, Invitation, Product, Formula component,
Supplier, Inventory item, Reconstitution, Order, Order item, Protocol, Protocol substance, Use,
Phase, Dose adjustment, Scheduled dose, Usage log entry, Routine window, Injection group,
Injection site, Site sequence, Weight record, Progress photo, Lab result, News item,
Notification, Alert preference, Calendar token, Protocol link, Affiliate, Feedback, Saved
calculation, Legal acceptance.

Affiliate click, Commission, and Payout are separate entities. Spec 001 describes them under
Affiliate, and each has its own attributes and states.

Stored entities of the catalog model in spec 006, section 8, which spec 001 section 8 now follows:

Product guide (one per product and language; it replaces the former Public product guide),
Product category, Blend component, Molecule description, Product image, Glossary term.

Stored entities added by spec 005, section 8, and spec 003 FR-026 to FR-028:

Guide article, Guide category, Comparison pair.

Import run is not an entity: it is an Audit record of the import (spec 006 plan). The deny list
and the catalog checklist are kept outside the repository and are not entities. A comparison is
not stored, and the informational notice is fixed text.

Stored entities added by spec 002, section 8, that are not already in spec 001:

Customer session, Operator, Audit record, Scheduled run, Exchange rate, Device registration,
Idempotency key, Site refresh.

Role is not an entity. It is the operator's roles.

Stored entities added by spec 003, section 8:

Catalog draft, Publication, Reveal, Deletion request.

Feedback state is not an entity. It is the feedback record's state, added to Feedback.
Catalog version is not an entity. Catalog draft and Publication are the records spec 003 names
for that idea.

### Pending schemas

These entities are in the mapping and are not in the schema directory yet. The canvas does not
invent their fields. Each one joins the exact-match check of AC-001.1 when the task that writes
its file lands, and then it leaves this list.

Written by 008/T-037 before the first 008 task that stores one of these rows (T-002, T-006, T-016, T-020, T-024): Food, Food source id, Food alias, Food nutrient, Food confirmation, Nutrient estimate, Diary entry, Nutrition settings, Measurement.

Written by 001/T-133 before 001/T-131 and 001/T-132: Member cycle estimate, Citation.

Written by 003/T-130 before 003/T-129: Contributing value.

Not entities, and named as such on the canvas: plan, subscription, coupon, adherence, the
simulator curve, the period's spending, the site suggestion, comparison, the informational
notice, the import run, the deny list, the catalog checklist, the personal record, the muscle
volume, the Epley estimate, and the change set. A plate breakdown is part of the training set,
not its own entity.

### Acceptance criteria

- **AC-001.1** — Given the schema directory, when the catalog is read, then it contains exactly the entities in the mapping except the pending schemas, and none of the excluded terms. When the task for a pending schema has landed, that entity is in the directory and is no longer pending.
- **AC-002.1** — Given the Account schema, when its fields are read, then e-mail is required and unique, and no sign-in secret is a field.
- **AC-002.2** — Given the Inventory item schema, when its fields are read, then remaining, low, and expired are derived, and low and expired are not stored states.
- **AC-003.1** — Given a schema whose spec is silent on an attribute, when its gaps are read, then each gap states that silence and no field is invented for it. Given the schemas after decision 0019, when the catalog is read, then no entity has an open gap, the Account names its confirmation moment, and no sign-in secret is a field.
- **AC-004.1** — Given the full catalog, when the canvas is drawn, then every entity title is present.
- **AC-004.2** — Given the full catalog, when the entities are placed, then no two cards occupy the same space and each area title sits above the cards in its column.
- **AC-005.1** — Given the Account entity, when it is selected, then the detail panel shows the e-mail field's type, its obligation, its uniqueness, and its rule.
- **AC-005.2** — Given the Product guide, when the canvas is drawn, then a reference shows citation, outlet, year, and public identifier under that field.
- **AC-005.3** — Given the Account card, when the canvas is drawn, then the card lists the e-mail field name and does not include the e-mail rule. The detail panel is outside the scaled surface.
- **AC-005.4** — Given a card, when the canvas is drawn, then each field name is a full line of its own.
- **AC-006.1** — Given a relationship from Account to Group, when the canvas is drawn, then a line connects those entities and shows the cardinality.
- **AC-007.1** — Given a schema directory, when a field is added to a file and the catalog is read again, then the new field is in the later read.
- **AC-007.2** — Given the utility's catalog response, when it is produced, then it is marked so a client must not reuse an older copy.
- **AC-008.1** — Given the canvas, when the developer filters by a field name, then only entities that carry that text remain, and zooming changes the canvas scale.
- **AC-009.1** — Given one unreadable file and one valid entity file, when the catalog is read, then the error names the bad file and the valid entity remains.
- **AC-010.1** — Given the canvas, when it is drawn, then it states that adherence, the simulator curve, spending, the site suggestion, plan, subscription, coupon, comparison, the informational notice, the import run, the deny list, and the catalog checklist are not entities.
- **AC-011.1** — Given the canvas, when it is opened, then its scale is 1. Fit and zoom-out do not go below 0.65. Choosing an area moves that column to the left side of the map. A relationship line whose entities are not selected is marked quiet.
- **AC-012.1** — Given two cards, when one is moved onto the other or onto an area title, then that card stays where it was.
- **AC-012.2** — Given a card, when the pointer goes down on the card and moves, then the card moves and is marked as dragging. The empty board is what pans.
- **AC-013.1** — Given the canvas, when it is drawn, then each visible area has a lane. When Account is selected, the line to Group shows the cardinality 1, and the e-mail characteristics sit in a detail row.
- **AC-014.1** — Given the canvas, when it is drawn, then the Account card has a row for the e-mail field with its type, a required mark, and a unique mark, and a row for the relationship to Group. The card does not show the e-mail rule or the source.
- **AC-015.1** — Given no selected entity, when the canvas is drawn, then the side panel lists every gap of the catalog under its entity, the entity with the most gaps first. Choosing Account there selects Account. With the gap toggle on, only entities with gaps remain on the board.
- **AC-016.1** — Given Group is selected, when the detail panel is drawn, then it lists the relationship from Account to Group as incoming, by Account's title. Choosing it selects Account.
- **AC-018.1** — Given Inventory item has more than seven rows, when the canvas is drawn, then its card shows six rows and a bar such as `+25 campos (1 derivado) · +5 relações`, and the other rows are marked to show on hover. Alert preference, with fewer rows, has no bar.
- **AC-019.1** — Given the e-mail field of Account is picked, when the panel is drawn, then the panel shows the field's rule, its type, `obrigatório`, and `Único: Across accounts`, and the row is highlighted on the card and in the list. Every field of every schema can be picked without an error.
- **AC-020.1** — Given the board, when Blend component is opened from the panel, then the focus is locked on it, it is selected with no field picked, and the board frames its column and the large copy beside it.
- **AC-021.1** — Given the whole board, when Catálogo is clicked and then Food, then the Catálogo column is centred with the other domains on the third plane, then Food is shown large beside the column with Catálogo on the second plane; Esc returns to the Catálogo view and Esc again to the whole board.
- **AC-022.1** — Given the board, when an entity is focused, then the board glides to it and its large copy fades in whole within the view; a pan, drag, or wheel then moves the board with no glide, the wheel zooming around the pointer; with reduced motion preferred no move glides.
- **AC-023.1** — Given the board, when a card is dragged onto free space and dropped, then it stays there and Reorganizar appears, whether it was dragged left, right, up, or down; dropped on another card, it fits into the nearest free place; Esc during the drag puts it back; the arrow keys move a focused card; Reorganizar puts every card back.
- **AC-024.1** — Given the board, when Identidade is focused, then the panel explains the domain's role; when Customer session is selected, then it is explained as a link between Account and Group; when a field is picked, then its role and obligation are explained.
- **AC-017.1** — Given the canvas, when it is drawn, then the terms that are not entities sit inside a closed disclosure, and each area jump carries its entity count.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The utility stores and displays no personal data, health data, or customer record. Schemas describe structure only. | Review of the schema files and the canvas |
| NFR-002 | Schema documents and the utility stay free of the name of any external reference product. | Automated text check |
| NFR-003 | Production code of the utility meets the repository line-coverage bar. | Suite report |

## 8. Domain terms and data

This feature does not add a product entity. It documents the entities named in section 6.

| Term | Meaning |
| --- | --- |
| Schema document | The versioned description of one stored entity |
| Gap | A fact the team must decide because the specs are silent or the code disagrees |
| Canvas | The single board where every entity and relationship is visible. Field characteristics of the selected entity are read in the detail panel |

## 9. Health data and privacy

- **Data involved:** none. The schemas name kinds of fields, including kinds that are health data in the product, but they hold no person's data.
- **Who can see it:** whoever can open the local utility and the schema files. There is no sign-in and no remote customer store.
- **At rest and in transit:** the files live in the repository. The utility does not transmit them to a service.
- **Retention and deletion:** the files follow the repository. Nothing about a person is deleted because nothing about a person is stored here.
- **Advice:** the utility does not recommend a dose or a protocol.

## 10. Edge cases and errors

- A schema file that is not JSON is named, and the rest of the canvas still loads.
- A relationship whose target is not an entity is still drawn as text so the mistake is visible.
- A filter that matches nothing leaves the board empty and says so.
- Derived fields stay visible and are marked derived. They are not required stored fields.

## 11. Open questions

None. The owner directed this feature on 2026-12-03 and stated the requirements in that request.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-03 | Created from the owner's request: schema documents and a canvas that re-reads them on load. | Eduardo Almeida |
| 2026-12-03 | Owner approved the scope in the working session: all stored entities from specs 001, 002, and 003, gaps instead of invented fields, canvas for model decisions. | Eduardo Almeida |
| 2026-12-03 | Implemented. Schema files and the canvas agree with the mapping. | Eduardo Almeida |
| 2026-12-03 | Owner approved a visibility delta: survey cards list field names, and the unscaled detail panel shows field characteristics. The board opens at scale 1, with a zoom floor of 0.65. | Eduardo Almeida |
| 2026-12-03 | Implemented the visibility delta. | Eduardo Almeida |
| 2026-12-03 | Owner required the canvas elements to be organized so entity cards and area titles do not overlap. | Eduardo Almeida |
| 2026-12-03 | Owner asked for a clearer canvas and a drag that cannot land on another entity. | Eduardo Almeida |
| 2026-12-03 | Owner approved a richer canvas: tinted lanes, full field names, a grouped toolbar, detail rows, and cardinality on the selected curves. | Eduardo Almeida |
| 2026-12-06 | Mapping extended to specs 005 and 006 and the 001–003 amendments; Public product guide becomes Product guide; new catalog entities and Site refresh; more named non-entities (XNU-35) | Claude for Eduardo Almeida |
| 2026-12-06 | Guide category added to the mapping (XNU-35 gaps) | Claude for Eduardo Almeida |
| 2026-12-06 | Mapping extended to specs 007 and 008, the member cycle estimate, citations, and contributing values. Schema files land with 007/T-029 and 008/T-037 before those rows are persisted | Eduardo Almeida |
| 2026-12-06 | Pending schemas stay out of the exact-match check until 007/T-029, 008/T-037, 001/T-133, and 003/T-130 add the files | Eduardo Almeida |
| 2026-12-06 | The training and nutrition schema tasks come before every task that stores one of those rows, including T-002 | Eduardo Almeida |
| 2026-12-07 | 007/T-029 landed: the fourteen training schemas joined the directory and left the pending list (XNU-84) | Kimi for Eduardo Almeida |
| 2026-12-11 | Fluid drag and drop with keyboard moves and reset, and the role of each selected domain, entity, and field (FR-023, FR-024, XNU-151). | Claude Code |
| 2026-12-11 | FR-014 and FR-021 follow FR-022: over the board a plain wheel zooms around the pointer; over the panel it scrolls (XNU-151). | Grok for Eduardo Almeida |
| 2026-12-11 | Wider focused entity framed to fit the view, glide between views, wheel pans the board (FR-022, XNU-151). | Claude Code |
| 2026-12-10 | Locked focus by domain or entity with three planes, a trail with close and Esc back to the previous view, the board opening on the whole model, and hover magnification in the overview (FR-020 revised, FR-021, XNU-151). | Claude Code |
| 2026-12-10 | Collapsed cards with a hidden-rows bar and hover expansion, pickable fields with every schema fact in the panel, and opening an entity pans the board to it (FR-018 to FR-020, XNU-151). | Claude Code |
| 2026-12-10 | Cards become compact field tables with marks and relationship rows, a pending-decisions panel, a gap toggle, two-way relations, a quieter header, and a wheel that scrolls (FR-014 to FR-017, XNU-151). The owner asked for a canvas that is read and decided on quickly, with every field still on the board. | Claude Code |
| 2026-12-11 | The owner answered the 28 open gaps (decision 0019). The schemas state the answers, add the account token, operator session, and lab result proposal entities, and keep sign-in secrets out of the fields. AC-003.1 now states the gap rule in general. | Claude Code for Eduardo Almeida |

# Spec 009: Interface experience across product surfaces

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-06
- **Last updated:** 2026-12-27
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
| FR-019 | The backoffice menu groups the catalog by the product domains the member and the professional use: Nutrição, Farmacologia, Medicina esportiva, and Controle de danos. Each domain has specialized subdomains, each with its own menu entry, list, sheet, and form. Nutrição holds Alimentos. Farmacologia holds Peptídeos, Esteroides, SARMs, Suplementos, and Blends. Medicina esportiva holds Exercícios and Programas. Controle de danos holds Fármacos and Contextos. Publicação holds Categorias, Glossário, Artigos, Notícias, and Termos. Clientes and Operação stay. Dietas, receitas, autocuidado, skin care, and estética stay out of the menu until each has a real operator screen. The desk prepares the record the member uses: a published product can enter household stock; a peptide vial is reconstituted and then dosed; a steroid or SARM half-life feeds the simulator and its cycle feeds the protocol; a food serving and macros enter the diary plate; a published fármaco can enter harm control; an exercise or program is what the member plan copies. The public sheet is one reading of that same record. A fact appears when the record has a value. An absent fact appears as a gap only when that subdomain's member use or public sheet uses the fact. A supplement or fármaco that stores half-life or route shows those facts; a pharmacopoeia supplement with a scientific name and no half-life opens as a monograph. The peptide list shows the name, the presentation, the route, the half-life, and the reconstitution. Class and the stored sequence stay on the expanded row and the sheet. The peptide sheet shows the stored sequence as read-only. The peptide form edits the vial, the dose, the route, the reconstituted shelf life, the reconstitution rows, and the syringe. A steroid or SARM form edits the half-life, the route, the frequency, and the cycle weeks. Each subdomain form contains the fields that subdomain uses, and its category list offers the categories of that subdomain. The row edit tab has those same fields. A food edit tab shows the serving and the macros the diary uses; the food patch still writes the names, and a nutrient changes by the provenance confirmation or the estimate of spec 008. Saving keeps every fact the sheet did not show. A save that omits the cycle or the reconstitution keeps the stored value. Provenance uses the Portuguese field name. Expanding a row opens a panel under the row with a view tab and an edit tab. The same grid is the backoffice CRUD for other areas. The product model, publication rules, and provenance rules stay in specs 003 and 006. Harm-control crossing stays in spec 023: a steroid or a SARM does not enter that list. The address names the domain and the subdomain. The previous address redirects. The trail of an open desk names the domain and the subdomain. The trail of an open product also names the product. | Must |
| FR-020 | Each product domain has a BI dashboard: Nutrição at `/nutricao`, Farmacologia at `/farmacologia`, Medicina esportiva at `/medicina-esportiva`, and Controle de danos at `/controle-de-danos`. The dashboard explains the role of that domain for the member, the professional, and the operator. It opens with the catalog records the household already uses, then the catalog that is not yet in use. The catalog outside that use lists those records. A count alone is not that catalog. Nutrição lists foods already in the diary with serving and macros, and lists unnamed foods outside the diary apart. Farmacologia lists products in stock by the use: peptides with house count, item count, active protocol count, reconstitution, vial, and the stored half-life text; steroids and SARMs with house count, item count, active protocol count, half-life, and cycle; supplements with house count, item count, active protocol count, and the stored half-life or the scientific name; blends with house count, item count, active protocol count, and the formula. A column the use does not need is not shown. Dose counts are named tomadas, pendentes, and recusadas. A half-life text that names an animal study is shown as that text and is not treated as a human half-life. Medicina esportiva lists exercises already in a session with muscle, confirmation, equipment, and set count. Controle de danos lists products in stock with stored context, collateral, and mitigation, and a steroid or a SARM stays off that list. Aggregate use shows counts only. The dashboard shows no member name, e-mail, account, house, diary line, dose value, grams, load, or health datum. The home dashboard of 003/FR-021 stays. A catalog name opens the record. A catalog count opens the subdomain desk filtered to those records. A gap lists the records that lack the fact the member use needs. A count alone is not that gap. Zero is shown as zero and is not a gap. A pharmacopoeia supplement with a scientific name and no half-life is a monograph, not a half-life gap. A chart names its measure and unit and has a table alternative. Each domain group in the menu starts with Painel. `/controle-de-danos` opens this dashboard. Each subdomain desk also states that domain role. The operator still does not open a member diary, session, dose, or house. | Must |
| FR-021 | The backoffice has an Error Provider. A screen failure shows a message on that screen and leaves the menu, the session, and the other screens usable. The message names what failed and what the operator can do. It does not show a stack, a token, or a health datum. A failed save still follows FR-008. | Must |
| FR-022 | A long backoffice screen shows one section at a time. A catalog desk opens on the list. Provenance and import runs are separate tabs. The provenance tab groups each open conflict, gap, and uncertain pair under the product, names the fact in Portuguese, and says what that fact does in the domain. The issue names the missing fact or the two stored values, in the wording of FR-024. An uncertain pair stays named. A domain dashboard opens on the records already in use. The catalog outside that use, the named gap records, and the chart are separate tabs. A product sheet opens on identity. Use, texts, guide, and provenance are separate tabs. The product form stays mounted so a save keeps every section. Harm-control contexts open on the stored contexts. Control stacks are a separate tab. The open tab is in the address. Support does not see the provenance or import tabs. The provenance list and the import runs of 003/FR-030 and FR-031 stay. | Must |
| FR-023 | Each domain desk is the operator work of that domain. The provenance tab of a product catalog shows every contributing value of an open conflict, with the class, the opaque source key, the import time, and whether the value is chosen. The editor confirms a value on that tab. A gap shows that no value contributes. The product sheet keeps the use panel on the use tab. Citations and publication history stay on the provenance tab. A published product with no stored publication version says the product is published and that no version is stored. The catalog example dose is named dose de exemplo, not the member day dose. The peptide row edit groups identity, vial, reconstitution, and syringe. A food row shows fiber when the record has it. Food provenance is a tab of the expanded row. An estimate offers only a nutrient with no working value. Exercise and program desks use the rich grid, a search, and the expanded row. Muscle and equipment show a Portuguese label and keep the stored key. A program row shows each day, exercise, set count, and repetition range. Harm-control contexts use the rich grid, show the product name, and the form chooses the product by name. Steroid and SARM stay off that list. A stored context with no mitigation says so. The operator does not invent a mitigation. Dashboard in-use tables page when the list is long. Sports muscle and equipment on the dashboard use the same Portuguese labels. The harm dashboard names the product type in Portuguese. Diluent, stack, and category identity stay as stored until a later approved decision. | Must |
| FR-024 | Each backoffice desk uses one work shell: the domain, the screen name, one sentence of the work, a strip of counts that open the filtered list, the tabs, the filter bar, the table, and the primary action. The exercise desk opens on the library. The public launch switch is a separate tab. Contextos opens on the stored table. Gravar contexto opens the form. The same grid is the catalog table and the dashboard list. A cell shows the fact the member uses. A route stored as SubQ, subcutaneous, or subcutânea reads Subcutânea on the list. The open row keeps the stored route. oral reads Oral. intramuscular reads Intramuscular. A missing fact the use needs names the fact: Falta a via, Falta a meia-vida, Falta o índice glicêmico. Zero stays zero. Reconstitution reads the step count, or Sem passos de reconstituição. A provenance gap reads Nenhuma fonte trouxe this fact. A conflict names the two stored values. The source class import or x-synth reads cópia importada. The opaque source key stays. The chosen value reads em uso. The other value reads outra fonte. The confirm action reads Usar este valor. The working food value reads valor em uso. The stored half-life text stays as stored, including an animal-study text. The operator does not invent a value, a mitigation, or a member record. Diluent, stack, and category identity stay as stored. FR-025 changes the list cell of a missing fact and of reconstitution. The open row keeps the FR-024 sentence. | Must |
| FR-025 | The list cell is the fact the use needs, with its unit, on one line. The stored key stays on the open row. A normal state does not appear: published and active stay off the list. Draft, archived, and retired stay named. Provenance and retire leave the list row and stay on the open row. A missing fact the use needs reads, on the list, Sem índice, Sem via, Sem meia-vida, Sem frasco, Sem ciclo, Sem porção, Sem calorias, Sem proteína, Sem carboidrato, or Sem gordura. The open row and the filtered-list title keep the FR-024 sentence. A food name on the list is the Portuguese name. Search still finds the English name. Calories read with kcal. Protein, carbohydrate, fat, and fiber read with g. Zero stays 0 g or 0 kcal. A peptide reconstitution reads 4 passos, or Sem passos. IM reads Intramuscular on the list. A stored frequency reads in Portuguese: twice-daily as 2 vezes ao dia, once-daily as 1 vez ao dia, three-times-daily as 3 vezes ao dia, weekly as 1 vez por semana, twice-weekly as 2 vezes por semana, three-times-weekly as 3 vezes por semana, as-needed as se precisar. custom stays custom. An unknown frequency stays as stored. The open row keeps the stored frequency and the stored route. Class, sequence, scientific name, diluent, stack, and category identity stay as stored. A supplement or fármaco with a scientific name and no half-life stays a monograph: the list shows a dash, not a gap. A fármaco storage cell appears only when a stored value exists. An exercise list shows the name, the Portuguese muscle, and the Portuguese equipment. The normalized key stays off the list. Confirmation appears only when the muscle is unconfirmed or in conflict: Sem confirmação, or Conflito. A program list shows the title and the day count. The source key stays on the open row. A context with no stored mitigation reads Sem mitigação gravada. The operator does not invent a mitigation. A dashboard in-use list uses the same cell as that desk. House, item, protocol, and set counts stay numbers. The dashboard shows no member name, house, diary line, dose, gram, or load. | Must |
| FR-026 | The desk table fits the work area with the menu open. A use column does not leave the screen. The food list shows the Portuguese name, the serving, calories, protein, carbohydrate, fat, fiber, and the glycemic index. Category leaves the food list and stays on the open row and in the filter. A retired food, or a food with a flag, shows that mark beside the name. The open food row opens on Dados. Dados shows the Portuguese name, the English name, the category, the serving, each nutrient with its unit, the glycemic index, and the state. A missing glycemic index on the open row reads Falta o índice glicêmico. Provenance and retire stay on the open row. Search, category, gap, and retired sit on one filter line. The food art card is one line. A stored half-life and a stored class stay as stored and read on one line of the list. The open row keeps the full stored text. A steroid or SARM cycle reads on one line. The peptide status column appears only when a row is draft or archived. Search on a catalog desk sits with the list. A dashboard in-use list uses the same cells and fits the same way. The stored key, the stored route, the stored frequency, and the category identity stay as stored. Food nutrients still change only by provenance confirm or estimate. The operator does not invent a mitigation. FR-027 restores a stored text that FR-026 cut, and restores the category and the record state that the list had left off. | Must |
| FR-027 | No stored text is cut. Class, half-life, name, and cycle read in full. The table may scroll. The information does not disappear. Each use cell shows the value and the state. A food cell reads confirmado, importado, em conflito, sem dado, or não confirmado. A conflict is a working value that differs from the imported value. Zero stays zero, with its state. A missing glycemic index reads Sem índice and sem dado. The open food row reads Falta o índice glicêmico and the state of each nutrient. A product list shows the stored value or the gap of each use fact. Published, draft, and archived appear, because they are the state of the record. The food category returns to the list. Color marks only the state: confirmed is success, conflict and gap are warning, archived and retired are neutral. The operator does not invent a datum. A food nutrient still changes only by provenance confirm or estimate. The operator does not invent a mitigation. A click on the state opens the provenance of that fact. Category identity, class, sequence, diluent, and stack stay as stored. FR-028 places that provenance on the panel of the clicked fact. | Must |
| FR-029 | While a backoffice read has not arrived, the screen shows the skeleton of the layout that will appear and a progress bar. The bar names the read in Portuguese: Carregando alimentos, Carregando peptídeos, Carregando proveniência, Carregando a ficha, Carregando o painel, Abrindo a sessão. The bar has no percent, because the read does not report one. The skeleton has no invented name, number, or state. The skeleton appears only when that screen has no data yet. A later read on a screen that already shows data keeps the rows and shows the bar until the new read finishes. A failed read removes the skeleton and the bar and shows the error. Retry shows them again when the screen still has no data. Session renewal shows the shell skeleton, then the desk. Reload does not ask for sign-in. Reduced motion keeps the blocks and the bar, without the pulse. The operator does not invent a value. | Must |
| FR-030 | Each backoffice desk shows the stored record of that domain. A stored text reads in full. A missing fact names the gap. A bare dash is not a state. The list may scroll. Contextos lists product, collateral, cycle, complaint, sex, and mitigation. A missing cycle reads Sem ciclo gravado. A missing complaint reads Sem queixa gravada. A missing sex reads Sem sexo gravado. A missing mitigation reads Sem mitigação gravada. The open context shows the published collateral summary and care when the stored name matches, and that care is not copied into the mitigation. The context form chooses the product by name and the collateral from the published list, and shows that collateral summary and care. An empty mitigation stays empty. The confirm text uses the product name. The Stacks tab lists the stored summary, categories, risk, week span, compound count, member slugs, and Sem marca or Marcado. Opening a stack shows each stored phase and each member with dose, unit, frequency, weeks, and note. The only stack write stays the control mark. The catalog provenance row names each open fact in Portuguese and its state. Opening the product shows that product's facts and the fact panel. The catalog list returns by an explicit control. An import run shows start, finish, state, and the created, updated, skipped, and failed counts. A fármaco open row shows a missing half-life as Falta a meia-vida. A food open row names a missing Portuguese name, English name, and fiber. A peptide open row shows the stored sequence, each reconstitution line, the syringe, storage, refrigeration, shelf life, and regulatory status. A missing reconstitution cell names the missing part. Steroid and SARM open rows show the stored route, frequency, post-cycle, ancillary mark, and source notes. A supplement monograph shows the scientific name and does not treat the missing half-life as a gap. The product sheet shows a stored regulatory status, storage, and usual dose on the use tab. A clinical recommendation row shows both texts, the studied population, the evidence kind, the linked publication, and whether it is published. Exercise edit keeps the stored muscle and equipment key and offers the keys already used. A program open row shows each day, exercise, set count, and repetition range. Domain dashboards name a missing catalog record and show every stored harm-control context of a stocked product. Publication, client, and operation lists show the stored title, slug, email, name, and message in full. A missing date, reason, time zone, justification, or rating names that gap. Sequence, scientific name, class, blend components, diluent, stack identity, and category identity stay as stored. The operator does not invent a value, a mitigation, or a member record. A steroid or a SARM stays off harm control. Reload does not ask for sign-in. | Must |
| FR-028 | A click on a datum state opens the panel of that one fact, outside the table that scrolls, across the work area. The address keeps the fact. The list stays. The panel names the food or the product and the fact in Portuguese. It shows the value in use, with its unit, the state, and each stored value with the source class, the source key, the import time, and em uso or outra fonte. A gap reads Nenhuma fonte trouxe este dado. A conflict shows the two stored values side by side, each with Usar este valor. Usar este valor appears only when that value is not confirmed. Confirm and estimate stay on that fact. An estimate appears only when the fact has no value. Confirmation does not calculate the number. The other facts of the same record stay in a list with the state of each one. The food provenance table of every nutrient is not the first screen. Abacate, índice glicêmico: the title reads Abacate · Índice glicêmico, the state is sem dado, the open fact reads Falta o índice glicêmico, and a missing source reads Nenhuma fonte trouxe este dado. A glycemic source shows the value, the class Tabela publicada, Estudo revisado por pares, or Comunidade, the source name, the source key, the import time, confirmado or not, and Confirmar on that source. Abacate, calorias: the value in use is 160 kcal, the state is importado, the imported value is 160 kcal, and a published table shows its source and reference. Confirmar valor em uso and Confirmar importado stay on that fact. Estimate does not appear, because calories already has a value. Zero stays zero. BPC-157, via principal: the state is em conflito. SubQ is cópia importada, imported-snapshot, em uso. subcutaneous is cópia importada, imported-guide, outra fonte. The stored route stays. The list still reads Subcutânea. BPC-157, meia-vida: the value in use is 15.2 minutes (rats, IV) in full. The catalog Proveniência tab is not a wall of facts. Each product is one row: the name, the count of open facts, and the state. Opening the product shows its open facts, each on the fact panel. Search finds the product. A click on a list state opens that product and that fact. The product sheet Proveniência tab opens on the open facts of that product, one fact at a time, with the list of the other facts and their state. Citations and publication history stay on that tab, below the fact. Salvar rascunho does not sit on that tab. No stored text is cut. The source key stays. The operator does not invent a value. A food nutrient still changes only by provenance confirm or estimate. The operator does not invent a mitigation. Diluent, stack, and category identity stay as stored. | Must |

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
- **AC-019.1** — Given a catalog editor, when they open the operator menu, then the groups are Nutrição, Farmacologia, Medicina esportiva, and Controle de danos, each subdomain has its own entry, and each desk lists only that subdomain.
- **AC-019.2** — Given a domain desk, when the editor expands a row, then a panel under that row shows the row data and an edit tab with the fields of that domain.
- **AC-019.3** — Given a supplement with half-life, when the editor opens it, then half-life is shown. Given a pharmacopoeia supplement with a scientific name and no half-life, when the editor opens it, then the first sheet shows the scientific name and does not show half-life.
- **AC-019.4** — Given a peptide with stored reconstitution rows, when the editor opens it, then the sheet shows the sequence, the vial, and those reconstitution rows.
- **AC-019.5** — Given a steroid or a SARM with a stored cycle, when the editor opens the desk, then the cycle is shown.
- **AC-019.6** — Given a supply with stored half-life, when the editor opens it, then half-life is shown.
- **AC-019.7** — Given a food with a missing serving and a protein of zero, when the editor reads the row, then the serving is a gap and the protein is zero.
- **AC-019.8** — Given a pharmacopoeia supplement, when the editor saves without opening the closed unused-field block, then half-life stays empty and the stored texts stay.
- **AC-019.9** — Given a published peptide with a vial and reconstitution rows, when the editor opens it, then the sheet says the product can enter stock and shows the vial, the reconstitution rows, and the reconstituted shelf life.
- **AC-019.10** — Given a steroid or a SARM with a stored half-life and cycle, when the editor opens it, then the sheet shows the half-life the simulator reads and the cycle the protocol reads.
- **AC-019.11** — Given a food with calories and a protein of zero, when the editor reads the row, then those diary numbers are shown and the protein stays zero.
- **AC-019.12** — Given an open product sheet, when the editor reads the trail, then the trail names the domain, the subdomain, and the product.
- **AC-019.13** — Given a steroid form, when the editor opens it, then frequency and cycle weeks are fields of that form, and the category list does not offer a category used only by peptides.
- **AC-019.14** — Given a peptide form, when the editor opens it, then the reconstitution rows and the syringe are fields of that form.
- **AC-019.15** — Given a food, when the editor opens the edit tab, then the serving and the macros are shown with the name fields.
- **AC-019.16** — Given a previous catalog address, when the editor opens it, then the backoffice redirects to the domain and subdomain address.
- **AC-019.17** — Given a catalog editor, when they open Medicina esportiva, then Exercícios and Programas are separate desks, and the public launch switch is on both.
- **AC-019.18** — Given a catalog editor, when they open Controle de danos, then Fármacos and Contextos are separate desks, and a steroid or a SARM does not appear on the fármaco desk.
- **AC-019.19** — Given the operator menu, when the editor reads it, then autocuidado, skin care, estética, dietas, and receitas have no entry.
- **AC-019.20** — Given the peptide desk, when the editor opens the list, then the row shows presentation, route, half-life, and reconstitution. The raw sequence chain is not a list column.
- **AC-020.1** — Given a catalog editor, when they open the operator menu, then each domain group starts with Painel, and that entry opens the domain dashboard.
- **AC-020.2** — Given foods whose protein is zero and foods whose calories are absent, when the editor opens the Nutrição dashboard, then the zero is not counted as a gap and the absent calories are counted as a gap.
- **AC-020.3** — Given published peptides without reconstitution and pharmacopoeia supplements without half-life, when the editor opens the Farmacologia dashboard, then the missing reconstitution is a gap and the monograph is not a half-life gap.
- **AC-020.4** — Given the training launch switch, exercises with an unconfirmed muscle, and programs with no confirmed field, when the editor opens the Medicina esportiva dashboard, then those three facts are shown.
- **AC-020.5** — Given published fármacos, stored contexts, and a steroid, when the editor opens the Controle de danos dashboard, then the fármaco and context counts are shown and the steroid is absent.
- **AC-020.6** — Given a gap count on a domain dashboard, when the editor opens that count, then the subdomain desk lists those records.
- **AC-020.7** — Given a domain dashboard, when it is displayed, then it shows that domain's illustration and no member name, e-mail, account, house, diary line, dose value, grams, load, or health datum.
- **AC-020.11** — Given a food already in the diary and unnamed foods outside the diary, when the editor opens the Nutrição dashboard, then the diary food is listed with its macros and the unnamed foods are listed apart.
- **AC-020.12** — Given a peptide in stock without reconstitution and a peptide whose stored half-life names an animal study, when the editor opens the Farmacologia dashboard, then both records are listed with those facts.
- **AC-020.13** — Given an exercise already in a session whose muscle is not confirmed, when the editor opens the Medicina esportiva dashboard, then that exercise is listed with the unconfirmed muscle and the set count.
- **AC-020.14** — Given a product in stock with a stored context and no mitigation, and a steroid in stock, when the editor opens the Controle de danos dashboard, then the context is listed with the absent mitigation and the steroid is absent.
- **AC-020.15** — Given published catalog records outside household use, when the editor opens the Fora do uso tab, then those records are listed by name and the name opens the record. A count alone is not shown in place of the list.
- **AC-020.16** — Given published peptides without reconstitution, when the editor opens the Lacunas tab, then those peptides are listed by name and the name opens the record. A count alone is not shown in place of the list. A pharmacopoeia monograph is not on that list.
- **AC-020.17** — Given a peptide, a steroid, and a supplement in stock, when the editor opens the Farmacologia dashboard, then the peptide row shows reconstitution and vial, the steroid row shows cycle, and the supplement row does not show a reconstitution column. The dose counts are named tomadas, pendentes, and recusadas.
- **AC-020.8** — Given a chart on a domain dashboard, when it is displayed, then its measure, unit, and table alternative are available.
- **AC-020.9** — Given `/controle-de-danos`, when the editor opens it, then the Controle de danos dashboard is shown.
- **AC-020.10** — Given a domain dashboard, when the editor reads it, then the screen states the role of that domain for the member, the professional, and the operator.
- **AC-021.1** — Given a screen that throws while rendering, when the operator is signed in, then the menu stays, the screen shows a failure message, and the rest of the backoffice stays usable.
- **AC-021.2** — Given a failed catalog read, when the message is shown, then it names the failure and the next action, and it does not show a stack, a token, or a health datum.
- **AC-022.1** — Given the peptide desk, when the editor opens it, then the list is shown and the provenance list is not on that same view.
- **AC-022.2** — Given open provenance issues, when the editor opens the Proveniência tab, then each issue is under its product, the Portuguese fact name is shown, and the line names the missing fact or the two stored values.
- **AC-022.3** — Given a recorded import run, when the editor opens the Importações tab, then the run counts are shown.
- **AC-022.4** — Given a domain dashboard, when the editor opens it, then the records already in use are shown and the catalog outside that use is on another tab.
- **AC-022.5** — Given a product sheet, when the editor opens it, then identity is shown and the provenance of that product is on the Proveniência tab.
- **AC-022.6** — Given harm-control contexts, when the editor opens them, then the stored contexts are shown and the control stacks are on another tab.
- **AC-023.1** — Given an open route conflict on BPC-157, when the editor opens the peptide provenance tab, then both stored values are shown with the source key, and the editor can confirm a value.
- **AC-023.2** — Given the BPC-157 sheet, when the editor opens the provenance tab, then the use panel is not on that tab, and the history says the product is published when no publication version is stored.
- **AC-023.3** — Given the peptide row edit, when the editor opens it, then the example dose is named dose de exemplo, and reconstitution and syringe stay in that form.
- **AC-023.4** — Given Arroz Branco with stored fiber, when the editor expands the food, then fiber is shown, and the estimate list does not offer a nutrient that already has a working value.
- **AC-023.5** — Given Levantamento terra, when the editor opens the exercise desk, then the row shows the Portuguese muscle and equipment labels, and expanding the row opens the view and the edit.
- **AC-023.6** — Given a stored program, when the editor expands it, then each day names the exercise, the set count, and the repetition range.
- **AC-023.7** — Given a stored harm-control context, when the editor opens Contextos, then the product name is shown, and the form chooses the product by name.
- **AC-023.8** — Given the sports dashboard, when the editor reads Levantamento terra, then muscle and equipment use the Portuguese labels.
- **AC-024.1** — Given BPC-157 with stored route SubQ, when the editor opens the peptide list, then the row reads Subcutânea, and the open row still shows SubQ.
- **AC-024.2** — Given Abacate with no glycemic index and Arroz Branco with fat 0.3, when the editor opens the food list, then Abacate reads Sem índice and Arroz Branco reads 0.3 g. The open Abacate row reads Falta o índice glicêmico.
- **AC-025.1** — Given Abacate, when the editor opens the food list, then the row reads Abacate, 160 kcal, 2 g, 9 g, 15 g, and 6.7 g, and the row does not show Avocado, ativo, Proveniência, or Aposentar.
- **AC-025.2** — Given BPC-157, when the editor opens the peptide list, then the row reads 10 mg, Subcutânea, 15.2 minutes (rats, IV), and 4 passos, and the row does not show Publicado.
- **AC-025.3** — Given Oxandrolone with stored frequency twice-daily and route Oral, when the editor opens the steroid list, then the row reads 2 vezes ao dia, and the open row still shows twice-daily.
- **AC-025.4** — Given Levantamento terra with an unconfirmed back muscle and barbell equipment, when the editor opens the exercise list, then the row reads Costas, Sem confirmação, and Barra, and the row does not show the normalized key or ativo.
- **AC-025.5** — Given the Atorvastatin context with no stored mitigation, when the editor opens Contextos, then the row reads Sem mitigação gravada.
- **AC-025.6** — Given a signed-in editor, when the window reloads, then the desk opens without asking for sign-in again.
- **AC-026.1** — Given the food desk with the menu open, when the editor reads Abacate, then the row shows Abacate, 100 g, 160 kcal, 2 g, 9 g, 15 g, 6.7 g, and Sem índice, and Sem índice is on the screen without a sideways scroll. The row does not show Frutas as its own column.
- **AC-026.2** — Given Abacate, when the editor opens the row, then Dados is the open tab, and the row reads Falta o índice glicêmico, Avocado, and Frutas.
- **AC-026.3** — Given Oxandrolone, when the editor opens the steroid list, then the class, the half-life, and the cycle each read on one line, and the open row still shows the full stored class.
- **AC-026.4** — Given BPC-157, when the editor opens the peptide list, then the half-life reads on one line, and the open row still shows 15.2 minutes (rats, IV).
- **AC-026.5** — Given a signed-in editor, when the window reloads, then the desk opens without asking for sign-in again.
- **AC-027.1** — Given Abacate, when the editor reads the food list, then the row shows Frutas, 160 kcal with its state, and Sem índice with sem dado. The stored text is not cut.
- **AC-027.2** — Given Abacate, when the editor opens the row, then Dados reads Falta o índice glicêmico and the state of each nutrient. A click on that state opens Proveniência.
- **AC-027.3** — Given Oxandrolone, when the editor opens the steroid list, then the class, the half-life, and the cycle read in full, and the row shows the stored lifecycle.
- **AC-027.4** — Given BPC-157, when the editor opens the peptide list, then the half-life reads 15.2 minutes (rats, IV) in full.
- **AC-027.5** — Given a signed-in editor, when the window reloads, then the desk opens without asking for sign-in again.
- **AC-028.1** — Given Abacate with no glycemic index, when the editor clicks sem dado on Sem índice, then the panel sits outside the scrolling table and reads Abacate · Índice glicêmico, sem dado, Falta o índice glicêmico, and Nenhuma fonte trouxe este dado when no source brought the index. The address keeps the fact.
- **AC-028.2** — Given Abacate, when the editor clicks the calorie state, then the panel reads Abacate · Calorias, 160 kcal, and importado. Estimate does not appear. The nutrient table of every field is not the first screen.
- **AC-028.3** — Given the BPC-157 route conflict, when the editor clicks the route state, then the panel reads BPC-157 · Via principal, SubQ, subcutaneous, cópia importada, the source keys, em uso, and outra fonte. The list still reads Subcutânea.
- **AC-028.4** — Given BPC-157, when the editor clicks the half-life state, then the panel reads 15.2 minutes (rats, IV) in full.
- **AC-028.5** — Given the peptide Proveniência tab, when the editor opens it, then each product with an open fact is one row, and the wall of every fact is not the first screen. Search finds BPC-157.
- **AC-028.6** — Given the BPC-157 sheet, when the editor opens Proveniência, then one fact is shown, the other facts stay in a list with their state, citations and publication history stay below, and Salvar rascunho is not on that tab.
- **AC-028.7** — Given a signed-in editor, when the window reloads, then the desk opens without asking for sign-in again.
- **AC-029.1** — Given the food desk before the list arrives, when the editor opens Alimentos, then the screen shows the skeleton of the filter and the table, and the bar reads Carregando alimentos. No food name is invented.
- **AC-029.2** — Given the peptide desk before the list arrives, when the editor opens Peptídeos, then the skeleton follows the count strip and the peptide columns, and the bar reads Carregando peptídeos.
- **AC-029.3** — Given Abacate, when the editor opens the glycemic fact and the provenance has not arrived, then the panel shows its skeleton and the bar reads Carregando proveniência. The panel then reads Abacate · Índice glicêmico.
- **AC-029.4** — Given BPC-157, when the editor opens the sheet before the product arrives, then the sheet shows its skeleton and the bar reads Carregando a ficha. The sheet then reads BPC-157.
- **AC-029.5** — Given a signed-in editor, when the window reloads, then the shell skeleton reads Abrindo a sessão, the desk opens, and the sign-in form does not appear.
- **AC-029.6** — Given a food list already on the screen, when a later read is in flight, then the rows stay and the bar reads Carregando alimentos until that read finishes.
- **AC-030.1** — Given the Atorvastatin context with no cycle, complaint, sex, or mitigation, when the editor opens Contextos, then the row reads Sem ciclo gravado, Sem queixa gravada, Sem sexo gravado, and Sem mitigação gravada, and the row has no bare dash.
- **AC-030.2** — Given the CoQ10 context and the Serenoa contexts, when the editor opens Contextos, then CoQ10 reads Durante o ciclo, one Serenoa row reads Próstata, and the other reads Virilização and Feminino.
- **AC-030.3** — Given Aesthetic Lean Bulk SARM Stack, when the editor opens Stacks, then the row reads the stored summary, Moderate, weeks 1 to 12, 6 compounds, and Sem marca. Opening the stack shows RAD-140, 15 mg, and AM daily.
- **AC-030.4** — Given the context form, when the editor chooses Colesterol, then the form shows O HDL cai e o LDL sobe and Medir HDL e LDL periodicamente, and the mitigation field stays empty.
- **AC-030.5** — Given Clascoterone with no half-life source, when the editor opens Fármacos provenance, then the product row reads Meia-vida and sem dado. Opening the product shows Clascoterone · Meia-vida, Falta a meia-vida, and Nenhuma fonte trouxe este dado. The full drug list is not on that screen.
- **AC-030.6** — Given Abacate, when the editor opens the food row, then the Portuguese name, the English name, and the fiber do not use a bare dash. The row reads Falta o índice glicêmico.
- **AC-030.7** — Given BPC-157, when the editor opens the peptide row, then the sequence, the four reconstitution lines, and the syringe units are shown. Given Acetic acid water, the list reads Sem via and Sem meia-vida.
- **AC-030.8** — Given Agachamento, when the editor opens the exercise row, then the stored keys legs and barbell are shown. Given Força base 5×5, the open row shows Dia A and Agachamento with 5 séries.
- **AC-030.9** — Given an editorial title, an account email, and a feedback message, when the editor opens those lists, then the stored text is not cut. A missing audit justification reads Sem justificativa gravada.
- **AC-030.10** — Given a signed-in editor, when the window reloads, then the desk opens without asking for sign-in again.
- **AC-024.3** — Given the BPC-157 route conflict, when the editor opens the peptide provenance tab, then the issue reads Duas vias gravadas, each value reads cópia importada, the source key stays, and the chosen value reads em uso.
- **AC-024.4** — Given the exercise desk, when the editor opens it, then the library is shown and the public launch switch is on the Lançamento tab.
- **AC-024.5** — Given stored contexts, when the editor opens Contextos, then the table is shown before the form, and Gravar contexto opens the form.
- **AC-024.6** — Given a signed-in editor, when the window reloads, then the desk opens without asking for sign-in again.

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
| 2026-12-26 | Owner rejected the mixed catalog and asked for a separate specialized catalog for each domain, with a reusable grid whose expanded row has a view tab and an edit tab (FR-019, XNU-444). | Grok Build for Eduardo Almeida |
| 2026-12-26 | Owner approved the domain sheets drawn from the stored record and the public sheet: show a fact when it exists, show a gap only when that domain uses the fact, and keep unshown facts on save (FR-019, AC-019.3 to AC-019.8). | Grok Build for Eduardo Almeida |
| 2026-12-26 | Owner said the product heart is not only the public area. The catalog desk prepares the record the member uses in stock, reconstitution, dose, cycle, diary, and harm control (FR-019, AC-019.9 to AC-019.12). | Grok Build for Eduardo Almeida |
| 2026-12-26 | Owner rejected incomplete and magic forms. Each domain form holds the fields that domain uses, including cycle, frequency, reconstitution, and the diary serving and macros (FR-019, AC-019.13 to AC-019.15). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner rejected the type shelves and approved the product domains Nutrição, Farmacologia, Medicina esportiva, and Controle de danos, with specialized subdomains, for the member and the professional (FR-019, AC-019.1, AC-019.12, AC-019.16 to AC-019.19). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner approved a functional illustrated dashboard for each product domain, of the catalog facts that member use needs, with no member health datum (FR-020, AC-020.1 to AC-020.9, XNU-447). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner required each domain screen to explain the domain role in the product, and an Error Provider so a screen failure stays on that screen (FR-020, FR-021, AC-020.10, AC-021.1, AC-021.2). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner approved complete BI dashboards that open with the catalog records the household already uses, then the catalog outside that use, with aggregate counts and no member identity (FR-020, AC-020.11 to AC-020.14). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner required long backoffice screens to be divided into tabs, and rejected the provenance list that sat under the catalog as a magic widget (FR-022, AC-022.1 to AC-022.6). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner rejected the outside-stock counts that named no catalog record (FR-020, AC-020.15). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner rejected the gap panel that named no catalog record (FR-020, FR-022, AC-020.16). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner scored the backoffice 40/100. The peptide list shows the vial use, and stock on the pharmacology dashboard is split by that use (FR-019, FR-020, AC-019.20, AC-020.17). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner asked for a complete audit of every domain, then asked to build the enterprise desk. Provenance shows the stored values, each domain form names the use, and exercises, programs, and contexts use the rich grid (FR-023, AC-023.1 to AC-023.8, XNU-460). Diluent, stack, and category identity stay as stored. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner approved the desk shell, the rich table, the intelligent cells, and plain Portuguese (FR-024, AC-024.1 to AC-024.6, XNU-463). The stored route stays on the open row. The source key stays. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner scored the desks 40/100 and approved the list cell of each desk: unit, short gap, stored key on the open row, and no normal state on the list (FR-025, AC-025.1 to AC-025.6, XNU-468). FR-024 list gap wording yields to FR-025. The open row keeps the FR-024 sentence. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner scored the desks 50/100 and approved the table that fits the work area: food columns on the screen, open row on Dados, class and half-life on one line, search with the list (FR-026, AC-026.1 to AC-026.5). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner asked that no datum be hidden and that each datum show its state, then approved the full stored text, the state on each use cell, and the click that opens provenance (FR-027, AC-027.1 to AC-027.5). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner rejected the provenance screens, asked for the one-fact panel in more detail, then approved that panel (FR-028, AC-028.1 to AC-028.7, XNU-475). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner asked for a skeleton and a progress bar while data loads, asked for more detail, then approved that loading state (FR-029, AC-029.1 to AC-029.6, XNU-482). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner rejected magic screens, forms, and fields, asked for a domain redesign that includes the other magic screens, then approved that redesign (FR-030, AC-030.1 to AC-030.10, XNU-489). | Grok Build for Eduardo Almeida |

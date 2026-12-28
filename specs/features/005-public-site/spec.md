# Spec 005: Public website

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-06
- **Last updated:** 2026-12-24
- **Related:** [decision 0005](../../decisions/0005-web-platform-and-code-standard.md), [spec 001](../001-mvp-domain/spec.md) (catalog, calculators, news, protocol link, affiliate, public calendar), [spec 003](../003-backoffice/spec.md) (content editing), spec 006 (seed and catalog import), XNU-218, XNU-230

## 1. Problem

People who use peptides and supplements look for reference data before they buy or use a product: what it is, its half-life, how to reconstitute it, typical vial sizes, storage, risks, and the evidence behind it. They also need quick arithmetic for concentration and syringe units. Today x-nurse shows its catalog only inside the signed-in app, so search engines cannot find it and a visitor has no reason to try the product.

A public website that search engines can index, with the catalog, product pages, comparisons, a guide, a glossary, calculators, and news, brings visitors in and leads them to the free customer app.

## 2. Goals

- Every published catalog product has its own public page, in English and Portuguese, that search engines can index.
- A visitor finds a product by name, synonym, type, or category.
- A visitor compares two products side by side.
- A visitor reads guide articles and glossary terms.
- A visitor uses the calculators without an account.
- A visitor reads the public news feed.
- Every page leads to the customer app to create an account or sign in, or, when the visitor already has a session, to the private area.
- The home page shows the live published counts of the public catalogs, including foods.
- The public links defined in spec 001 (protocol link, affiliate link, public news feed) are served by this site.

## 3. Non-goals

- Signing in or creating an account on this site. Those screens live in the customer app (spec 001). The site may show that a session already exists and offer shortcuts into the private area (FR-033).
- Selling, prices, carts, checkout, or supplier links. The product is free and does not sell substances.
- Personalized advice or prescription addressed to one visitor. A personal suggestion belongs to the signed-in member in spec 025. General clinical recommendations sourced from identified scientific publications are in scope (FR-026); advice that tells a specific visitor what to take or dose is not.
- Comments, ratings, or any content written by visitors.
- Editing content. Operators edit it in the backoffice (spec 003).

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Anyone, without an account | Find and read products, guide, glossary, and news; use calculators; go to the customer app |
| Search engine | Crawler | Readable pages, stable addresses, language alternates, a list of all public pages |
| Customer | Person with an account | Same as the visitor, plus a shortcut to their own inventory from a product page, and a signed-in header that opens the private area |
| Content operator | Catalog editor in the backoffice (spec 003) | See their published change on the site soon after publishing |

## 5. User scenarios

### Scenario 1: From search result to account

1. A visitor searches the web for a peptide name and lands on its product page.
2. They read the summary, the key facts, and the reconstitution table, and use the calculator on the page.
3. They choose "Add to my inventory", land on the customer app's sign-up, and after creating the account the product is preselected for the new inventory item.

### Scenario 2: Browse and compare

1. A visitor opens the peptide catalog, filters by a category, and searches by a synonym.
2. They open two products and compare them side by side.

### Scenario 3: Learn a term

1. On a product page a visitor meets "bacteriostatic water", opens the glossary term, and from there a guide article about reconstitution.

### Scenario 4: Shared protocol

1. A customer shares a read-only protocol link (001/FR-030). The recipient opens it on the site without an account and sees name, substances, doses, and times.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The site has a home page that presents the product, offers a catalog search, shows featured products and categories, and leads to the customer app. | Must |
| FR-002 | The site lists published peptides, published steroids, and published supplements on separate catalog pages. Each list can be filtered by category and searched by name or synonym, and shows how many items match. A catalog page, the guide, or the news page with no published item is left out of the navigation and of the page list for search engines, and its address shows not-found. | Must |
| FR-003 | Each published product has one page with: name, synonyms, type, category, class, evidence grade, safety grade, regulatory status, key facts (half-life, presentation, usual dose range, frequency, route, storage, shelf life after reconstitution, molar mass, formula), and the sections that have content among summary, mechanism, usage overview, described dose ranges and protocol tiers, titration, cycle, reconstitution steps and table, required materials, administration steps, benefits, risks, contraindications, drug interactions, food timing, expectation timeline, storage instructions, stacks and combinations, questions and answers, and references. Empty sections are not shown. | Must |
| FR-004 | A blend product page lists its components, each linking to that component's page. | Must |
| FR-005 | A product page shows related products from the same category. | Should |
| FR-006 | A product page offers "Add to my inventory". It opens the customer app at the inventory screen with that product named in the address. If the visitor has no session, they sign up or sign in first, the return path and its query survive that step, and the product stays preselected. An unknown product name opens the inventory with no product selected and says the product was not found. Nothing is written until the person confirms. | Must |
| FR-007 | A visitor compares two published products side by side on one page, attribute by attribute. The comparison page has its own address that can be shared and indexed. | Must |
| FR-008 | The site suggests comparison pairs within a category. The backoffice curates the suggested pairs; the site shows up to six per category. | Should |
| FR-009 | The site publishes guide articles. Each article has a title, a summary, a body, a guide category, a publication date, related products, and related glossary terms. The guide address opens while at least one article is published or at least one domain of FR-028 has a published item. | Must |
| FR-010 | The site publishes a glossary. Each term has a name, a short definition, an optional longer explanation, and related terms, products, and articles. Terms are listed alphabetically and searchable. | Must |
| FR-011 | The site offers, without an account, the calculators of 001/FR-028 that do not need saved data: concentration and syringe units for a U-100 syringe, blend of two to six components, unit converter between milligrams, micrograms, and international units, and a dose titration scheduler. Nothing a visitor types leaves their device. | Must |
| FR-012 | The site shows the public news feed of 001/FR-036: title, date, source, and summary, newest first, with a link to the destination. | Must |
| FR-013 | The site serves the read-only protocol link of 001/FR-030 and nothing beyond what that requirement allows. A revoked link shows that it is no longer available. | Must |
| FR-014 | The site serves the affiliate landing of 001/FR-037: opening an affiliate link records one click for that affiliate and leads to the customer app's sign-up, carrying the affiliate code. | Must |
| FR-015 | The site has about, terms of use, and privacy policy pages. Terms and privacy show the version published in the backoffice. | Must |
| FR-016 | Every page exists in English and Portuguese with its own address. A visitor switches the language from any page and lands on the same page in the other language. The first visit follows the browser language, falling back to English. Both languages use the same English path and slugs; only the language prefix changes, for example `/en/peptides/<slug>` and `/pt/peptides/<slug>`. | Must |
| FR-023 | A product, article, or glossary term can be published only when every text it has in one language also exists in the other. The backoffice refuses to publish an item that is incomplete, and names the missing texts. | Must |
| FR-024 | The site sets no cookie of its own and stores nothing on the visitor's device. The browser may send the customer session cookie to the API when the site asks whether a session exists. Visits are measured, if at all, by a cookieless analytics service that keeps only aggregate counts, stores no IP address or identifier, and needs no consent banner. | Must |
| FR-017 | Every indexable page declares its canonical address, its language alternates, a title, a description, and a social sharing preview. Product pages also carry structured data describing the product. | Must |
| FR-018 | The site publishes a list of every indexable page for search engines and a robots policy. Protocol links, affiliate landings, and preview pages are not indexable. | Must |
| FR-019 | A product, article, term, or news item changed and published in the backoffice appears on the site immediately: the backoffice confirms the publication only after the site has refreshed every affected page and the page list, so the next load after the confirmation shows the change. An unpublished or archived item disappears the same way. If the site does not confirm within 10 seconds, the item stays published, the operator sees that the site update is pending, and the refresh is retried every minute until it succeeds. The pages are files made after each change (spec 039). | Must |
| FR-020 | When a product's address changes, its former addresses redirect permanently to the new one. | Must |
| FR-021 | Catalog, product, comparison, guide, calculator, and harm-control pages do not show the former fixed informational notice. No page turns a described dose range into a dose for the visitor. Guide content may still present general clinical recommendations under FR-026; what stays prohibited is turning content into a personal usage recommendation, instruction, or dose for the visitor. Spec 023 records the removal of the notice. | Must |
| FR-022 | An address that does not exist shows a not-found page with a search and links to the catalogs. | Must |
| FR-025 | The product page's references follow 001/FR-051. A scientific publication keeps its title, journal, year, and public identifier even when it agrees with another citation. A community report is labeled community and is not labeled as a scientific publication. No reference peptide app is named. A cited dose is not copied into a visitor's data and is not a calculator input. Food, library-exercise, and program pages are specified by specs 007 and 008. They stay out of this spec's sitemap and send `noindex` until the launch switch of 007/FR-009 is on, and after that only a page with a confirmed field is listed. | Must |
| FR-026 | Peptide guide content — the guide sections of a product page (FR-003) and guide articles (FR-009) — may present general clinical recommendations. A recommendation must be linked to a stored scientific publication and is shown with that publication's title, journal, year, and public identifier, reusing the citation components of 001/FR-051. No commercial source, other guide, or reference app is ever named in or around a recommendation. Each recommendation states the evidence context reported by its source — the studied population and the kind of evidence — and asserts nothing beyond it. Recommendations are phrased as what studies report, never as an instruction or a dose addressed to the visitor; the former fixed notice of FR-021 is not shown, and no recommendation prefills a calculator field, a form, or any visitor data. Publishing is refused while a recommendation has no linked stored publication, and the refusal names the missing link. | Must |
| FR-027 | The home page sells the published compound catalogs first. It opens with an illustrated map of the peptide, steroid, SARM, supplement, supply, and stack catalogs, then shows each one with its illustration, its real count, published entries that link to their pages, and one real published sheet with the facts it holds. It then presents every other public page with an illustration, and every app of the customer area, grouped by the four roles of constitution XIII (compounds, nutrition, training, and high performance) and by what a group shares; the public name of the harm containment catalog on this page is "Controle de danos". The copy is affirmative: it says what the visitor gets, and uses no term of harm, risk, or fear except that catalog name, which the owner chose. The former informational notice of FR-021 is not shown. The risk sections of the product pages do not change. Every entry comes from the public API, and one whose content is empty or unreachable is left out. The page names no feature without a working screen, shows no invented personal record, makes no claim about the effect of a compound, shows no dose, does not say the product replaces a professional, and promises no result. Beside the call to sign up it states that the customer area is for people aged 21 or older (decision 0024), without claiming that age is verified today. | Must |
| FR-028 | Each domain with a published item has one illustrated guide at `/guia/<domain>`: peptides, steroids, SARMs, supplements, harm control, stacks, foods, exercises, and programs. The public name of the harm-control guide is Controle de danos. The first screen is an interactive scene built from published data, one sentence, and the way to the list. The guide address `/guia` shows every such domain. A scene shows no dose and no promised result. A value that a scene calculates is labeled as calculated, and a value that cannot be read without doubt is left out of the scene. A guide article cannot take the address of a domain guide or of the reconstitution guide. | Must |
| FR-029 | Each catalog list has its own identity: its own color, its own opening scene, and its own card drawing, all built from the published data of the items the list shows. Search, filters, sorting, views, comparison, and addresses work as FR-002 states in every list. | Must |
| FR-030 | Each item page opens with a scene of its own domain, drawn from that item's published data. An item without the data of the scene opens without it. Every section, risk, and reference of FR-003, FR-021, and FR-025 stays on the page. The former fixed notice is not shown. | Must |
| FR-031 | The page of a steroid, a SARM, or a supply without a peptide guide opens a compound dossier under the domain hero, built from the stored record: class, route, frequency, half-life, cycle weeks, horizon, weekly rates, flags, and trial counts, each in its own cell. A supply that carries a peptide guide (an evidence grade, a sequence, or protocol tiers — the hCG pattern) keeps the peptide reading of FR-003. On a compound page the peptide-only sections the dossier replaces stay out; the molecular canvas opens only when the structure draws, while a peptide page always mounts the explorer so unusable geometry is shown as invalid, never hidden (009/AC-018.1). A stored SDF bond block is carried over as CONECT records, and the catalog index and the canvas read the same definition of a drawable structure. A cited syringe target keeps its number and its unit together. | Must |
| FR-032 | On a window of at least 1280×800, the opening of every public page, including a list, an item page, a domain guide, and the home page, is read in one glance below the site header, without scrolling the page. An item page shows the name, the scene when the item has one, the published opening facts, and the stock action when the page offers it. A domain guide shows the title, the scene, and the way to the list. The home page shows the title, the catalog search, and the catalog map. A list shows its title and its controls. The scene stays operable by pointer and keyboard. Text stays readable. Contrast and visible focus stay. A 390 px wide screen stacks the opening and keeps AC-030.2. The desktop header stays on one row. | Must |
| FR-033 | When the visitor has no customer session, the public site offers sign-in and account creation in the customer app. When the visitor has a session, those offers are absent and a control with the visitor's avatar opens a menu of the private area: today, inventory, schedule, training, nutrition, profile, settings, and sign-out. Sign-out ends the session and returns the header to the anonymous offers. The site shows no health record. | Must |
| FR-034 | The home page reads the published catalog counts from the public API in the browser after the first paint, including the food count, and updates those counts when the published catalog changes, at least as often as FR-019 refreshes a missed publication. A failed read keeps the count already shown. An empty catalog stays off the page (FR-002). | Must |
| FR-035 | The site header stays on one row on every window from 320 px wide, whatever the number of published catalogs, with a session and without one. On a wide window the compound and stack catalogs open from one control named Catálogos; foods, calculators, and the guide are direct links, followed by the search and the account. On a narrow window the row holds the brand, the search, the account, and the menu; the search and the menu open over the page and do not push it. Every panel opens and closes by pointer, touch, and keyboard, closes on Escape, on an outside press, and on navigation, and returns the focus to its control on Escape. The current page is marked. Catálogos follows FR-002: it names only catalogs with a published item, and is absent when there is none. When the visitor enlarges the text, content wraps instead of being cut. | Must |
| FR-036 | The body of the harm-control scenes is an anatomical model in 3D, of a man or of a woman, of muscles and bones, and never a likeness of a real person. The visitor changes the sex, and the model, the points, and the names of the organs follow. The model of the woman has the pelvis, the uterus, the ovaries, and the breasts of a woman; where a part is adapted from the atlas of the man, the page says so. A collateral that shows on the outside of the body, on the hair or on the skin, is shown on a synthetic body with skin, dressed, with that collateral on it (023/FR-023). The models come from openly licensed sources, with their credit and licences in view. A chosen organ is seen in its place inside the body. A visitor can put one system in focus: muscular, skeletal, cardiovascular, respiratory, digestive, urinary, nervous, endocrine, or reproductive. The other parts step back, and the page names the organs in focus. The drawing that stands in for the scene shows the same system. | Must |
| FR-037 | The opening of Controle de danos shows how the catalogs relate. Two choices written as one sentence (the compound in use and the collateral) drive it, and the address keeps both. Before a choice, every collateral is a name joined by a line to its place on the body. A chosen collateral shows where it acts on the body, in men and in women (023/FR-022), and the items that act on it, joined through the body. The compounds that cause it and the collateral it comes from are named with it. Each compound, item, and collateral is a link to its own case or sheet. Only stored records and sources draw a line. | Must |

### Acceptance criteria

- **AC-001.1** — Given the home page, when a visitor submits a search for "bpc", then they land on the peptide catalog filtered by that term.
- **AC-002.1** — Given three published peptides and one draft peptide, when a visitor opens the peptide catalog, then they see three items and the count "3".
- **AC-002.2** — Given a peptide with the synonym "PL 14736", when a visitor searches "pl 14736", then that peptide is listed.
- **AC-002.3** — Given a category filter, when a visitor selects it, then only products of that category are listed and the address reflects the filter.
- **AC-003.1** — Given a published product without risks text, when its page is opened, then the risks section is absent and every section with content is present.
- **AC-003.2** — Given a draft or archived product, when its address is opened, then the not-found page is shown.
- **AC-004.1** — Given a blend of two components, when its page is opened, then both components are listed and each links to its page.
- **AC-006.1** — Given a visitor without a session, when they choose "Add to my inventory" on a product, then they reach the customer app's sign-up, and after sign-up the new inventory form has that product selected.
- **AC-006.2** — Given a visitor without a session who already has an account, when they choose "Add to my inventory" and sign in, then the inventory form opens with that product selected.
- **AC-006.3** — Given a signed-in customer, when they choose "Add to my inventory", then the inventory form opens with that product selected and nothing is written until they confirm.
- **AC-006.4** — Given an inventory address whose product name is unknown, when the page opens, then no product is selected and the page says the product was not found.
- **AC-006.5** — Given a return path that is absolute or starts with `//`, when sign-in finishes, then the customer app opens today instead of that path.
- **AC-007.1** — Given two published products, when a visitor opens their comparison address, then both appear side by side with the same attribute rows.
- **AC-009.1** — Given a published article related to a product, when the article is opened, then the product appears among its related links.
- **AC-010.1** — Given the glossary, when a visitor searches "bacteriostatic", then the matching term is listed and opens its page.
- **AC-011.1** — Given a 10 mg vial, 2 ml of diluent, and a 250 mcg dose, when the visitor uses the concentration calculator, then it shows 5 mg/ml, 5 units on a U-100 syringe, and 40 doses per vial.
- **AC-011.2** — Given the visitor types values into any calculator, when they calculate, then no request carrying those values leaves the browser.
- **AC-012.1** — Given a published news item, when a visitor opens the news page, then they see its title, date, source, and summary.
- **AC-013.1** — Given a revoked protocol link, when it is opened, then the page says the link is no longer available and shows no protocol data.
- **AC-014.1** — Given an affiliate link, when a visitor opens it, then one click is recorded for that affiliate and the visitor reaches sign-up with the affiliate code.
- **AC-016.1** — Given a product page in Portuguese, when the visitor switches to English, then the same product opens in English.
- **AC-017.1** — Given any product page, when its markup is read, then it declares a canonical address, English and Portuguese alternates, a title, a description, a sharing preview, and structured product data.
- **AC-018.1** — Given the page list for search engines, when it is read, then it contains every published product, article, term, and news page in both languages and no protocol link or affiliate landing.
- **AC-019.1** — Given an operator publishes a change to a product, when the backoffice confirms the publication, then the next load of the product page, the catalog, and the page list shows the change.
- **AC-019.2** — Given the site does not answer the refresh, when an operator publishes, then the backoffice shows the update as pending, retries it, and the site shows the change within 60 seconds after it answers again.
- **AC-020.1** — Given a product whose slug changed, when its former address is opened, then the visitor is redirected permanently to the new address.
- **AC-002.4** — Given no published supplement, when a visitor opens the home page, then the navigation has no supplements entry and the supplements address shows not-found.
- **AC-016.2** — Given a product page in English at `/en/peptides/<slug>`, when the visitor switches to Portuguese, then the address is `/pt/peptides/<slug>`.
- **AC-023.1** — Given a product with a Portuguese summary and no English summary, when an operator publishes it, then publishing is refused and the missing English summary is named.
- **AC-024.1** — Given any page of the site, when it is loaded, then the response sets no cookie of the site and the page writes nothing to browser storage.
- **AC-021.1** — Given any catalog, product, comparison, guide, or calculator page, when it is shown, then the former informational notice is absent, and no described dose range is written as the visitor's dose.
- **AC-025.1** — Given a product with an agreeing paper and a community citation, when a visitor opens the page, then the paper shows its title, journal, year, and public identifier, and the community citation is labeled community and not as a scientific publication.
- **AC-025.2** — Given a citation from a reference peptide app, when the page is rendered, then that app's name and address are absent.
- **AC-025.3** — Given the launch switch off, when the sitemap is read, then it includes no food, exercise, or program page from specs 007 and 008.
- **AC-026.1** — Given a published product guide section or guide article with a recommendation linked to a stored scientific publication, when a visitor reads the recommendation, then it shows the publication's title, journal, year, and public identifier.
- **AC-026.2** — Given guide content carrying a recommendation, when the page is rendered, then no commercial source, other guide, or reference app is named in or around the recommendation.
- **AC-026.3** — Given a guide page that shows recommendations, when it is shown, then the former fixed informational notice of FR-021 is absent and no recommendation is phrased as an instruction or a dose addressed to the visitor.
- **AC-026.4** — Given an operator attempts to publish content whose recommendation has no linked stored publication, when publishing is attempted, then it is refused and the refusal names the missing link.
- **AC-026.5** — Given a recommendation whose source reports a studied population, when it is shown, then the recommendation text states that population and the kind of evidence as reported by the source.
- **AC-026.6** — Given any page that shows a recommendation, when it renders, then no calculator field, form, or personal record is prefilled from the recommendation.
- **AC-027.1** — Given published content, when a visitor opens the home page, then the compound catalogs come first, each with an illustration, published entries, and a link to its catalog; every other public page follows; the customer apps follow under the four roles, each role with an illustration; and every link of these sections opens a working page.
- **AC-027.2** — Given a catalog with published items, when the home page is loaded, then that catalog appears with its real count; when an item is published or archived, the next load shows the new count; and a catalog with no published item does not appear.
- **AC-027.3** — Given the home page, when it is read, then it shows no personal record, no dose, no claim of replacing a professional, no promised result, and no term of harm, risk, or fear except the official catalog name "Controle de danos", and it states that the customer area is for people aged 21 or older.
- **AC-027.4** — Given a 390 px wide screen, when the home page is shown, then nothing scrolls horizontally; and given a visitor who asks for reduced motion, then every illustration is shown finished.
- **AC-028.1** — Given a domain with a published item, when a visitor opens its guide, then the scene shows published data, answers to pointer and keyboard, and leads to the list and to the item pages.
- **AC-028.2** — Given a domain with no published item, when a visitor opens its guide address, then the site shows not-found, and the guide address, the navigation, and the page list do not name it.
- **AC-028.3** — Given a browser without WebGL or a visitor who asks for reduced motion, when a scene is shown, then its drawing stays visible and every control of the scene works.
- **AC-028.4** — Given a domain guide, when it is read, then it shows no dose and the former fixed notice of FR-021 is absent.
- **AC-028.5** — Given an operator who saves or publishes a guide article with the address of a domain guide, then the backoffice refuses it and says that the address is in use.
- **AC-028.6** — Given an item with a published half-life that states a number or a range for people, when a scene shows time, then it shows only the share that remains, computed from that half-life, with both limits of a range, and labeled as computed; and given an unknown, animal-only, or ambiguous half-life, then the scene leaves the item out and its page keeps the published text.
- **AC-028.7** — Given a stack with published weeks, when a visitor moves the week, then the tower holds exactly the compounds published for that week; a compound without weeks stays the whole time; and no dose is shown in the scene.
- **AC-028.8** — Given a food with the four published values of the plate (energy, protein, carbohydrate, and fat), when a visitor adds it, then the plate adds its 100 g to the total; and given a food without one of them, then the plate does not offer it.
- **AC-028.9** — Given a muscle or a macronutrient with two published values, then no scene shows it and the item page labels both; given the launch switch on, when the food, exercise, and program lists and their guides are read, then a macronutrient, a main muscle, or a training volume shows only when an operator confirmed it, and equipment does not show; and given the switch off, then these guides are `noindex` and absent from the page list.
- **AC-028.10** — Given the harm-control guide, when a visitor picks a collateral, by pointer, by keyboard, or by its name, then the scene brings its place to the front and shows the items that act on it, each with its kind and a link to its own sheet. The place is a fixed drawing for each collateral, and the page says that it does not state where an item acts. A collateral without a known place stays reachable by its name and has no point on the body.
- **AC-028.11** — Given published stacks that cite a supply with weeks, when the harm-control guide is read, then each of these stacks shows the published weeks of the supply beside those of its other compounds, without a dose and without a post-cycle label (023/FR-009); and given a stack whose weeks have no common ruler, then the guide leaves it out.
- **AC-029.1** — Given a list, when a visitor filters or searches it, then the opening scene and the cards show only the items of that result.
- **AC-029.2** — Given a list with items that have a published 3D structure, when a card comes into view, then it draws that structure; and given an item without one, or one whose published mass is too low for its published sequence, then the card draws the sequence or the symbol of the domain.
- **AC-029.3** — Given the supplement list, when a visitor picks an objective on the shelf, then the list shows only the supplements whose published score for it is 3 or more, and keeps the search and the other filters.
- **AC-029.4** — Given the steroid, SARM, peptide, supply, stack, or program list, when a visitor picks a band of its scene (how long it lasts, the size of its chain, its class, or its training days), then the scene and the cards show only the items of that band, the address keeps it, and the other filters stay; each band counts the items left by the other filters; and given fewer than two bands with items and none chosen, then no band is offered.
- **AC-029.5** — Given the scene of one of these lists, when a visitor picks an item, then its published facts show, and the visitor can open it or, for a compound, add it to the comparison. The harm-control list opens instead with the map of FR-037: picking a collateral applies its band and shows its items, each with a link to its sheet.
- **AC-029.6** — Given the food list, then each card shows energy, the three macronutrients with their part of the energy, the protein for 100 kcal, and its place in its category, all computed from the published 100 g; the opening ranks the foods of the result by each value; the list sorts by protein and by energy; and a food without the four values shows none of these and goes last in those orders.
- **AC-030.3** — Given an item page, then the name of the item and its scene are in the same hero.
- **AC-030.1** — Given an item with the data of its scene, when its page opens, then the scene shows that item's published data; and given an item without it, then the page opens without the scene.
- **AC-030.2** — Given a 390 px wide screen, when a domain guide, a list, or an item page is shown, then the page does not scroll horizontally.
- **AC-031.1** — Given a published steroid, SARM, or supply without a peptide guide, when its page opens, then the compound dossier under the hero shows the stored class, route, frequency, half-life, and cycle weeks, and the peptide guide records do not render.
- **AC-031.2** — Given a published supply that carries a peptide guide, when its page opens, then the peptide guide sections render and the compound dossier does not.
- **AC-031.3** — Given a peptide page whose stored structure does not parse as usable geometry, when the page opens, then the molecular explorer reports the invalid state instead of disappearing.
- **AC-031.4** — Given a stored structure converted from SDF, when the catalog index or the canvas reads it, then both agree on whether the structure draws, because the bond block is stored as CONECT records.
- **AC-033.1** — Given a visitor with no session, when any public page is shown, then the header offers sign-in and account creation.
- **AC-033.2** — Given a signed-in customer, when any public page is shown, then the header shows no sign-in and no account-creation offer, and an avatar control opens a menu with today, inventory, schedule, training, nutrition, profile, settings, and sign-out.
- **AC-033.3** — Given a signed-in customer, when they sign out from that menu, then the session ends and the header offers sign-in and account creation again.
- **AC-033.4** — Given a signed-in customer, when a public page that offered account creation is shown, then that offer is replaced by a link to the private area.
- **AC-034.1** — Given the home page already painted, when a food is published, then the food count on the home page updates without a full reload, within the FR-019 bound.
- **AC-034.2** — Given the public API does not answer the browser read, when the home page is shown, then the counts from the first paint stay and no empty catalog is announced.
- **AC-032.1** — Given a window of 1280×800 and a published peptide with a scene, a published opening fact, and the stock action, when its page opens, then the name, the scene, that fact, and the stock action are fully visible below the site header, and the page has not been scrolled.
- **AC-032.2** — Given a window of 1280×800 and a published food or exercise with a scene, when its page opens, then the name and the scene are fully visible below the site header, and the page has not been scrolled.
- **AC-032.3** — Given a window of 1280×800, when the peptide domain guide opens, then the title, the scene, and the button to the list are fully visible below the site header, and the page has not been scrolled.
- **AC-032.4** — Given a 390 px wide screen, when an item page, a domain guide, or the home page is shown, then the page does not scroll horizontally.
- **AC-032.5** — Given a window of 1280×800, when the home page opens, then the title, the catalog search, and the catalog map are fully visible below the site header, and the page has not been scrolled.
- **AC-035.1** — Given every catalog published, when a public page is shown at 320, 390, 768, 1024, 1280, 1440, or 1920 px, with a session or without one, then the header is one row, nothing in it is cut or overlaps, and the page does not scroll horizontally.
- **AC-035.2** — Given a wide window, when a visitor opens Catálogos by pointer or keyboard, then it lists each published compound or stack catalog and no other, each link opens its page, and the panel closes after the navigation.
- **AC-035.3** — Given an open header panel, when the visitor presses Escape, then it closes and its control has the focus; and when the visitor presses outside it, then it closes.
- **AC-035.4** — Given a 390 px wide screen, when the visitor opens the menu, then it covers the page without moving it, names every published catalog, and offers sign-in when there is no session; and when the visitor opens the search, then the field has the focus.
- **AC-035.5** — Given a catalog page, when the header is shown, then the link of that catalog is marked as the current page.
- **AC-035.6** — Given text enlarged to 200%, when the header is shown, then no text of it is cut and the page does not scroll horizontally.
- **AC-036.1** — Given a harm-control scene, when a visitor chooses a system, then that system is in focus and its organs are named; and when a collateral with a system of its own is chosen, then that system comes into focus.
- **AC-036.2** — Given a scene of the atlas, when it is shown before any choice, then the credit and the licence of each source are in view, each with a link.
- **AC-036.3** — Given a harm-control scene, when no system is chosen, then the body is an anatomical model of muscles and bones, without skin or clothes; and when a place with a system is in focus, then that system is seen inside the body.
- **AC-036.4** — Given a harm-control scene, when the visitor changes the sex, then the model of that sex shows, the organs named are the ones of that sex, and the page says which parts of the woman are adapted.
- **AC-036.5** — Given an effect on the hair or on the skin, when it is in focus, then the body with skin of that sex shows it at its place; and when an internal effect is in focus, then the anatomical model returns.
- **AC-036.6** — Given a machine without a graphics card, when a scene opens, then it draws from its first picture without shadows, at half the resolution, and less often, and the page answers in between. A slow graphics card gets there within a few seconds.
- **AC-037.1** — Given Controle de danos before a choice, when it opens, then each collateral of the result is a link joined by a line to its place, with the count of its items when there is one and never a zero, and no name is cut on a screen of 1280 by 800 or 1280 by 720.
- **AC-037.2** — Given a chosen collateral, when the opening shows it, then the places where it acts stand on one side and its items on the other, its causes are named under the body, and a cause opens the case of that compound with the collateral kept.
- **AC-037.3** — Given a collateral that comes from another (virilization from DHT), when it is chosen, then an item that lowers the driver is shown as acting there, and its line goes to the driver; and given a compound that a source leaves out of that path, then those items are not offered for it.
- **AC-037.4** — Given a collateral without an item, when it is chosen, then the opening says so and shows the sourced advice on what to do.
- **AC-037.5** — Given Controle de danos on a slow connection, when a visitor chooses a collateral, then the opening, the address, and the list show its case at once, without a request (039/FR-005).

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Pages are delivered already rendered, so their content is readable without running scripts. | Fetch the page without scripts; main content present |
| NFR-002 | Fast pages. Largest Contentful Paint under 1.8 s and Cumulative Layout Shift under 0.05 on a mid-range phone over 4G, at the 75th percentile. | Lighthouse in CI and field data |
| NFR-003 | Search-engine readiness. Lighthouse SEO score of 100 on home, catalog, and product pages. | Lighthouse in CI |
| NFR-004 | Accessibility: WCAG 2.1 AA. | Automated checks plus manual review per release |
| NFR-005 | Security headers on every response: strict content security policy, HSTS, no framing by other sites, no MIME sniffing, a restrictive referrer and permissions policy. | Header test and OWASP ZAP baseline with no high alerts |
| NFR-006 | The site never sets a session cookie of its own. The browser may send the API session cookie on a credentialed call to the API. The site never reads the cookie value. | Cookie test |
| NFR-007 | Imported or edited rich text is rendered only from an allowlist of safe elements; scripts and inline handlers never reach the page. | Test with hostile markup |
| NFR-008 | Works on the two latest releases of Chrome, Safari, Firefox, and Edge, desktop and mobile. | Browser test matrix |
| NFR-009 | The visual base follows the approved layout (decision 0005). | Owner review |
| NFR-010 | Every acceptance criterion is proven by a Playwright test that drives the real site, which calls the real API, which reads real Postgres. No page reads fixtures or a mocked API at run time (AGENTS.md section 9). | Playwright suite in CI against Postgres |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Product | Catalog entry, peptide or supplement, following the catalog model of spec 006. Only published products appear here. |
| Category | Grouping of products, with a name in English and Portuguese. |
| Guide article | Editorial text about a topic, linked to products and glossary terms. Draft, published, archived. |
| Guide category | Grouping of guide articles, separate from product categories, with names in English and Portuguese. |
| Glossary term | Short definition of a word used in the catalog, linked to other terms, products, and articles. Draft, published, archived. |
| Comparison | Two products shown side by side. Not stored, except curated suggested pairs. |
| Suggested pair | Two products of the same category that the backoffice recommends for comparison. |
| Informational notice | Fixed text stating that the content does not recommend use. |

## 9. Health data and privacy

- **Data involved:** none from visitors. Calculators run on the visitor's device and send nothing. The protocol link shows only what 001/FR-030 allows. An affiliate click stores the moment and the affiliate, no personal or health data (001 §8).
- **Who can see it:** anyone. A signed-in header may show the account e-mail on the avatar control. The site shows no health record.
- **Retention and deletion:** affiliate clicks follow spec 001. Analytics, if any, are aggregate counts without cookies or identifiers (FR-024).

## 10. Edge cases and errors

- A product is unpublished while a visitor has its page open: the next load shows not-found.
- A comparison with the same product twice, a draft product, or an unknown slug shows not-found.
- A product exists in one language only: it cannot be published (FR-023), so it never reaches the site.
- The content service is unavailable: already generated pages keep being served; new pages show a temporary error page.
- A calculator receives zero, negative, or empty values: it shows no result and explains what is missing, without an error dialog.
- A protocol link token is malformed: same page as a revoked link.
- A recommendation whose linked publication is missing or archived cannot be published; the refusal names the missing link (AC-026.4).
- A publication linked from a recommendation keeps its title, journal, year, and public identifier even when it agrees with another citation, the same rule the references section follows (001/FR-051).

## 11. Open questions

None.

Settled by the owner on 2026-12-06:

- Publications appear on the site immediately (FR-019).

- Domain names are a deployment setting, chosen before the production deployment (milestone M6). The site, the customer app, and the backoffice each keep their own origin (decision 0005); nothing in this spec depends on the names.
- The site sets no cookie of its own; cookieless aggregate analytics at most (FR-024). The browser may send the API session cookie when the site asks whether a session exists (FR-033, decision 0030).
- Publishing requires both languages (FR-023).
- Initial content: glossary terms seeded from the x-synth catalog vocabulary as drafts (006/FR-019); the guide and the news start empty and stay hidden until they have published items (FR-002).
- Curated suggested pairs, up to six per category (FR-008); English paths in both languages (FR-016); stricter performance and search targets (NFR-002, NFR-003).

Defaults chosen by the drafting agent on 2026-12-08, reversible by the owner before this amendment is approved (AGENTS.md section 7):

- Recommendations live only in peptide guide content: the guide sections of a product page (FR-003) and guide articles (FR-009). Catalog lists, comparison pages, glossary, and calculator pages carry none.
- "Kind of evidence" is stated in the source's own terms as stored with the citation; the spec does not invent a numeric evidence grade for recommendations.
- Spec 009/FR-010 still keeps a public page from addressing a visitor with a personal dose. Spec 025 lets the signed-in member see a suggested dose that is not accepted.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-06 | Created from the approved end-to-end web plan (XNU-31) | Claude for Eduardo Almeida |
| 2026-12-06 | Owner answers applied: pairs, English paths, both languages to publish, no cookies, stricter targets, initial content (XNU-31) | Claude for Eduardo Almeida |
| 2026-12-06 | Publications appear immediately (FR-019); no open question left (XNU-31) | Claude for Eduardo Almeida |
| 2026-12-06 | Approved by the owner | Eduardo Almeida |
| 2026-12-06 | Owner: guide articles use their own guide categories (XNU-35 gaps) | Eduardo Almeida |
| 2026-12-06 | Accepted decision 0007: product citations follow 001/FR-051, and food, exercise, and program pages stay out of the sitemap until launch (FR-025) | Eduardo Almeida |
| 2026-12-06 | Owner: NFR-010, every acceptance criterion is proven end to end against the real API and Postgres (AGENTS.md section 9) | Eduardo Almeida |
| 2026-12-08 | Amendment (XNU-104, owner decision 2026-12-07): general clinical recommendations allowed in peptide guide content under new FR-026 with AC-026.1 to AC-026.6; FR-021 clarified; non-goal on personalized advice narrowed; status back to In Review for owner approval | Kimi for Eduardo Almeida |
| 2026-12-16 | Amendment (XNU-178): FR-027 with AC-027.1 to AC-027.4, the home page presents the four roles of decision 0023 and every published catalog. Approved by the owner on 2026-12-16 with the implementation plan; FR-026 stays in review | Claude for Eduardo Almeida |
| 2026-12-16 | Amendment (XNU-178): FR-027, AC-027.1, and AC-027.3 now put the compound catalogs first and require affirmative copy. The owner reviewed the published page on 2026-12-16 and asked for no negative terms, for the compound catalogs to be sold, for the whole page to be rethought, and for the customer apps and the public pages to be sold properly | Claude for Eduardo Almeida |
| 2026-12-16 | Amendment (XNU-179): FR-028 to FR-030 with their criteria, one illustrated guide per domain and an identity of its own for each list and item page; FR-009 states when the guide address opens. Approved by the owner on 2026-12-16 with the implementation plan; FR-026 stays in review | Claude for Eduardo Almeida |
| 2026-12-16 | Amendment (XNU-179): AC-029.4 to AC-029.6 and AC-030.3. The owner used the preview on 2026-12-16 and asked for more informative food cards, scenes with a real function, a richer food opening, and the illustration inside the hero of each item page. | Claude Code for Eduardo Almeida |
| 2026-12-17 | Amendment (XNU-179): AC-029.4 also covers the stack list (published weeks) and the program list (training days), and AC-029.5 their facts. The owner asked on 2026-12-17 for nothing to be left out. | Claude Code for Eduardo Almeida |
| 2026-12-17 | Amendment (XNU-55, owner decision 2026-12-17): the product is single-language — the owner answered "tudo ingles" to the open i18n question — so the language-alternate requirements of FR-017, AC-016.2, AC-017.1, and AC-018.1 are superseded: every indexable page declares one canonical address and no hreflang pairs, and the page list carries each page once. If a second language ever launches, those requirements return in full. | Kimi for Eduardo Almeida |
| 2026-12-17 | Amendment (XNU-191): FR-031 with AC-031.1 to AC-031.4, the compound dossier under the domain hero for steroids, SARMs, and supplies without a peptide guide, recorded retroactively for PR #198 (the feature was built under the owner's compound-guides direction, as #181 before it). | Kimi for Eduardo Almeida |
| 2026-12-18 | Amendment (XNU-211): FR-032 with AC-032.1 to AC-032.5. The owner reviewed the published item page on 2026-12-18, asked for the hero to fit the screen and for the empty space inside it to carry the opening, and accepted the implementation plan. FR-026 stays in review. | Cursor for Eduardo Almeida |
| 2026-12-19 | Amendment (XNU-218): FR-006 gains the sign-in return and the live inventory address; FR-024 and NFR-006 allow the API session cookie on a credentialed call; FR-033 signed-in header; FR-034 live home counts; comparison stays available on every compound catalog; the comparison tray writes no browser storage. The owner approved the implementation plan on 2026-12-19. FR-026 stays in review. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Owner approved FR-026 as written (XNU-230). Spec stays In Review while XNU-218 is open. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Amendment for spec 023: FR-021 drops the fixed notice and keeps the personal-dose rule; FR-027 and FR-028 name Controle de danos; FR-032 includes every public list and a one-row desktop header. | Grok for Eduardo Almeida |
| 2026-12-22 | Spec 025: a visitor still receives no personal suggestion. | Grok Build for Eduardo Almeida |
| 2026-12-22 | The historical note on 009/FR-010 now matches the signed-in suggestion of spec 025. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Amendment (XNU-322): FR-035 with AC-035.1 to AC-035.6. The owner reported on 2026-12-24 that the menu breaks on desktop and mobile, chose the grouped Catálogos control, and approved the implementation plan. Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Amendment (XNU-329): AC-028.10, AC-028.11, and the supply part of AC-029.5. The owner asked on 2026-12-24 for a hero that represents Controle de danos and for a better guide, chose the body with signals, and approved the implementation plan. Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Amendment (XNU-329): FR-036 and FR-037 with their criteria; AC-028.10 and AC-029.5 follow them. On 2026-12-24 the owner asked for a realistic 3D body, for a focus on each system, for a list by collateral, for the relations between the domains in the hero, and approved the download of the two anatomical sources (decision 0051). Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-24 | XNU-318: AC-027.3 still requires the official catalog name on the map and the card, and exempts every occurrence of that name, including the category chip. Status stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-318 review: AC-027.3 names the official catalog exception; the test expands the category list and does not rename a fixture category. Status stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-318 follow-up: when the official supply category exists, AC-027.3 requires that GoalFinder chip after the list is expanded. Status stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-318 review: the chip is required only when a published product already used that category before the page load. Status stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-318 review: if the official chip is missing after expand, AC-027.3 re-reads the listed category and fails only when a published product remains. Status stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-329): FR-036 with AC-036.3; AC-028.10 follows 023/FR-019. The owner asked on 2026-12-25 for a realistic body and approved the download of the MakeHuman files (decision 0051). Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-329): FR-036, FR-037, AC-036.3, and AC-037.2. The owner reversed the realistic person on 2026-12-25 ("the human must look like a 3D anatomical model, as before, and not like a real person") and asked that the opening show where and how a collateral acts on the body. Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-329): FR-036 with AC-036.4 and AC-036.5. The owner asked on 2026-12-25 for a better anatomy of the head, the body, and the female and male parts, approved the download of the female models, and asked that the skin be used, with realism, for outer collaterals such as hair and skin problems (decision 0051). Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-25 | AC-037.1 (XNU-329), clarified: no collateral name is cut on a laptop. The author's own review of pull request 325 found the last one under the foot of the scene. | Claude Code for Eduardo Almeida |
| 2026-12-26 | AC-036.6 (XNU-329). CI without a graphics card showed that the scene waited for thirty slow frames before it got lighter, so the page did not answer. | Claude Code for Eduardo Almeida |
| 2026-12-27 | FR-019 follows spec 039: the pages are generated files, and a missed refresh is repeated by the queue. The owner decided it on 2026-12-27. | Claude Code for Eduardo Almeida |
| 2026-12-27 | AC-037.5 follows 039/FR-005: the browser already holds every collateral, so a choice asks nothing of the server and there is no busy state. | Claude Code for Eduardo Almeida |
| 2026-12-28 | Source of the AC-037.5 change. The plan of spec 039, approved by the owner on 2026-12-27, says of search, filters, and order: "Passam a funcionar no navegador, com os mesmos endereços". The plan does not name AC-037.5; the change is the consequence of that sentence, because no page is awaited and the busy state would never show. The owner approved the change of AC-037.5 by name on 2026-12-28 ("Aprovo"). | Claude Code for Eduardo Almeida |

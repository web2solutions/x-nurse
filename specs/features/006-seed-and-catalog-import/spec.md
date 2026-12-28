# Spec 006: Seed and catalog import

- **Status:** Implementing (approved by Eduardo Almeida on 2026-12-06)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-06
- **Last updated:** 2026-12-28
- **Related:** [decision 0005](../../decisions/0005-web-platform-and-code-standard.md), [spec 001](../001-mvp-domain/spec.md) §8 Product and Public product guide, [spec 003](../003-backoffice/spec.md) (catalog editing), [spec 005](../005-public-site/spec.md) (public site), XNU-231

### Implementation evidence (XNU-231)

The command and several snapshot paths are implemented, but the complete acceptance
matrix remains open in [tasks.md](tasks.md). The 2026-12-09 amendment permits the
compound and food files and FR-024 permits SARM, supply and stack files; that is not
a blanket retirement of the source, image, checklist, password or preflight rules
below. Unproved requirements remain required until implemented or explicitly amended.
This documentation reconciliation changes no runtime behavior.

Read the original production refusal alongside the later explicit demo exception in
FR-023 and 035/FR-004. Without `DEMO_PASSWORD`, production still omits demo data.
The own-server demo uses that separate password, never the fixed local password.

## 1. Problem

A new x-nurse environment starts empty: no catalog, no operator, no customer. The owner wants the MVP to start with the full catalog of peptides and supplements and with ready accounts for testing. The peptide catalog already exists, curated, in the owner's x-synth application, and its data model is richer than the one in spec 001. Loading it by hand would be slow and error-prone, and copying commercial or internal fields from x-synth would break the product rules (no prices, no selling).

## 2. Goals

- One command prepares any environment: it loads the full catalog and, in local and test environments only, the test accounts.
- The catalog follows the x-synth data model and is imported from x-synth.
- Running the command twice changes nothing the second time.
- The import keeps only what x-nurse may show and rejects content that breaks the product rules.
- The MVP starts with the peptides that exist in x-synth at the first import (103 products, including 8 blends, on 2026-12-06) and with the supplements of the x-synth supplement table. The owner's private tooling fills that table before the first import. Peptides that x-synth does not hold yet arrive in later imports, once they reach x-synth.
- The glossary starts with terms taken from the x-synth catalog vocabulary; the guide and the news start empty.

## 3. Non-goals

- Ongoing two-way sync with x-synth. Imports run on demand; after import, operators edit the catalog in the backoffice.
- Importing prices, stock, variants, suppliers, or anything commercial.
- Seeding customer health data beyond the test customer's sample inventory.
- Seeding guide articles or news items. Operators write them in the backoffice (spec 003).
- A live connection from the running product or from the seed to a third-party site or to x-synth. The owner reversed the earlier ban on a recorded snapshot: on 2026-12-09 the seed applies a compound snapshot (steroids and supplements) and the x-synth food snapshot, both files in the repository. The seed does not fetch either source. Peptides remain the x-synth catalog import. SARMs and supplies are imported from `seed/sarms-supplies.json` (FR-024). Operators can still create those records. A stack is not a product and is not an offer.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner or engineer | Prepares an environment | One safe, repeatable command and a clear report |
| Catalog editor | Operator (spec 003) | Imported products ready to review, publish, and edit |
| Tester | Person testing the MVP | A super admin and a customer account that work right after seeding |

## 5. User scenarios

### Scenario 1: Fresh local environment

1. An engineer runs the seed on an empty local database.
2. The command imports categories, products, blends, molecule descriptions, images, and glossary terms from x-synth, creates the test super admin and the test customer, and prints a report.
3. The engineer signs in to the backoffice as the super admin and to the customer app as the customer.

### Scenario 2: Production catalog

1. The owner runs the seed against production.
2. Only the catalog is imported. No test account is created.

### Scenario 3: Re-run after x-synth changed

1. A product's texts changed in x-synth and two new products were added.
2. The engineer runs the import again. The two new products are created, the changed product is updated unless an operator edited it in x-nurse, and the report lists each case.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A single seed command prepares an environment: catalog import, then test accounts when the environment allows them. It prints a report with counts of created, updated, unchanged, skipped, and rejected records, and the reason for each rejection. | Must |
| FR-002 | The command is idempotent: a second run with the same source creates and changes nothing. Products and categories are matched by slug; former slugs of a product are matched too. | Must |
| FR-003 | The catalog source is x-synth: its product catalog, its supplement catalog, product categories, blend components, molecule descriptions, and product images. Only products published in x-synth are imported as published; the others arrive as drafts. | Must |
| FR-004 | Each imported product carries the x-synth attributes listed in §8 (identity and chemistry, classification, usage facts, structured tables, texts in English and Portuguese, references). The import fills the days of each shelf life and the hours of the half-life from the text when the text holds one clear number with a unit; otherwise they stay empty and the report lists them. | Must |
| FR-005 | The import never stores variant identity, stock, markups, cost bands, the raw cycle-cost text, supplier or organization data, internal memos, text history, source maps, or source address lists. It does store the computed cycle estimate for each protocol level that can be computed: level name, dose, frequency, day span, vial size, amount, vial count, reference unit price in USD, and total. The row is labeled an estimate. The variant code is not stored with that price. When ten or more vials are needed and a second, lower reference price is present, that price is used for that end and the row says which price was used. The arithmetic is decision 0007. | Must |
| FR-006 | Every product imported from x-synth has a type: peptide or supplement. Operators can still create steroid, SARM, and supply records in the backoffice (spec 003). The compound snapshot imports steroids and supplements (FR-022). The SARM and supply seed imports those two types (FR-024). The x-synth type comes from the table the record is read from: products from the product catalog are peptides, records from a separate supplement catalog table are supplements. Supplements use the same x-nurse model; fields a supplement does not have stay empty. The supplement table is required: the seed fails, and changes nothing, when it is missing. | Must |
| FR-007 | Every product records where its content came from and when it was imported. | Must |
| FR-008 | Rich text is sanitized on import: only an allowlist of formatting elements stays; scripts, styles, inline handlers, and external embeds are removed. | Must |
| FR-009 | The import rejects any record whose stored text contains a term from a confidential deny list kept outside the repository. A rejected record is not stored, and the report says which field matched without printing the term. | Must |
| FR-010 | When an operator edited a product in x-nurse after its last import, a new import does not overwrite it; the report lists it as skipped. An explicit "force" option overwrites such products; each overwrite is recorded in the audit log with the previous version. | Must |
| FR-011 | The seed fails, and changes nothing, when a slug of the owner's catalog checklist is missing from the result. The checklist lives outside the repository; for the MVP it lists the peptides published in x-synth and the supplements staged in the x-synth supplement table before the first import. | Must |
| FR-012 | In local and test environments, the seed creates one super admin operator (spec 003) and one customer account (spec 001) with a group, one member, and a small sample inventory and protocol. | Must |
| FR-013 | Test account passwords come from environment settings. When a setting is absent, the seed generates a strong password and prints it once. No password is stored in the repository or in logs. | Must |
| FR-014 | The seed refuses to create test accounts in production, even when asked. | Must |
| FR-015 | The test super admin must enroll a second factor at first sign-in, as any super admin (spec 003). | Must |
| FR-016 | Categories are imported with their names in English and Portuguese. | Must |
| FR-017 | Every import run is recorded in the audit log with who ran it, when, the source, and the report counts. | Must |
| FR-018 | Product images are copied from x-synth into x-nurse storage and served by x-nurse; the site never links to x-synth. Each image is checked by its content (allowed image formats only) and by a maximum size, and its embedded metadata is removed. An image that fails the check or cannot be fetched is skipped and reported; the product is still imported. | Must |
| FR-019 | The seed creates glossary terms from the x-synth catalog vocabulary: product categories, guide categories, peptide classes, routes, regulatory statuses, and evidence and safety grades. Each term has its name in English and Portuguese and arrives as a draft without a definition; an operator writes the definition and publishes it (spec 003). Terms are matched by slug, so a second run creates no duplicate. | Must |
| FR-020 | The test accounts use the addresses `admin@x-nurse.test` (super admin) and `cliente@x-nurse.test` (customer). | Must |
| FR-021 | After the catalog import, the seed applies the food snapshot file of 008/FR-011 through the nutrition food importer. It upserts by the food row id, keeps the original snapshot, and follows the improvement rules of 008/FR-011 and 008/FR-012. The file is produced outside the product: the running product and the seed never connect to x-synth or call a model for foods (008/FR-018). Both snapshot files are read and checked before either write; a missing file, invalid JSON, or a root that is not a list fails before any write. The compound write and the food write are each one transaction. A failure after the compound transaction commits is recovered by running the seed again: both stages skip rows that already match. The committed file is the x-synth Food Items table as read on 2026-12-09 (233 rows). | Must |
| FR-022 | The seed also applies a committed compound snapshot of steroids and supplements. Each row becomes a published product of that type when both language summaries exist. The public summary and description are written from the structured fields. The first sentence says the public text is not a personal dose offer, because the public header shows that sentence. Spec 025 keeps a personal suggestion inside the signed-in area. A synonym that is only a chemical position marker is dropped. Source prose is stored and is not copied into those texts. A public read returns the synonyms and the class, and does not return the source prose or the source identifier. Fields the short product row cannot hold are stored on the import profile: class, synonyms, external id, described frequency, cycle span, source flags, decay, efficacy horizon, source scores, and the source mass figures. An operator edit, an archived product, or a product whose origin is operator is not overwritten. A second run with the same file changes nothing. The seed reads the file and does not fetch the catalog. | Must |
| FR-023 | Outside production, the seed also prepares twelve customer accounts so the product can be tried without hand-made data. The addresses are `cliente@x-nurse.test` and `cliente-2@x-nurse.test` through `cliente-12@x-nurse.test`. Each account is confirmed, owns a group, and stocks three reference peptides (BPC-157, TB-500, Ipamorelin), Oxandrolone, Testosterone, vitamin C, vitamin E, and magnesium taurate, each in use with an active protocol. Each account has a nutrition profile, a goal, a body weight, and one local day of five foods from the food snapshot (oats, chicken fillet, white rice, carioca beans, banana). Each account has a two-day training plan, three daily doses at 08:00 of which two are confirmed and one stays pending, one finished training session, waist neck and hip measurements, and fourteen days of weight. The local password is `x-nurse-local-seed` and is refused if it is on the breached-password list. When `MIGRATION_DATABASE_URL` is set, the seed also creates the operator `admin@x-nurse.test` with that password; the first backoffice sign-in still enrolls a second factor. A second run changes nothing. The seed also creates a partner, a dependent, and a child in the group of `cliente-4@x-nurse.test`, and one professional of each kind plus one that waits for the check. Production creates these accounts only when `DEMO_PASSWORD` is set, with that password and never the local one (035/FR-004). The customer and operator sign-in forms of a development build show the first customer and the operator already filled in. A production build does not. | Must |
| FR-024 | After the compound snapshot, the seed applies `seed/sarms-supplies.json` and `seed/stacks.json`. A SARM row becomes a published product of type SARM. A supply row becomes a published product of type supply. Public text is written from the structured fields and starts with the same notice as FR-022: not a personal dose offer. Source prose is not copied. A stack is not a product and not a blend. It has a slug, a name, the index categories, a risk only when the record states one, a short summary, phases (label, week or day span), and members (compound slug, name, span, dose minimum, dose maximum, unit, frequency, note). A dose range stays a range. A week stays a week, and a day span stays a day span. When the record states no span, the member is kept and the span stays empty. The seed does not store a host name, a shop, a coupon, or a purchase offer. A member points at a product slug; the public page links it only when that product is published. An operator edit of a product is not overwritten. A second run with the same files changes nothing. The seed reads the files and does not fetch them. | Must |

### Acceptance criteria

- **AC-001.1** — Given an empty local database, when the seed runs, then the report shows the created counts and both test accounts exist.
- **AC-002.1** — Given a seeded database, when the seed runs again with the same source, then every count except "unchanged" is zero.
- **AC-002.2** — Given a product whose x-synth slug changed and whose former slug is listed, when the import runs, then the existing product is updated and keeps its identifier.
- **AC-003.1** — Given an unpublished x-synth product, when it is imported, then it is a draft in x-nurse and does not appear on the public site.
- **AC-004.1** — Given an x-synth product with a reconstitution table and protocol tiers, when it is imported, then both appear in the product with the same rows.
- **AC-004.2** — Given a shelf life text "28 days" and a half-life text "4-6 hours", when the product is imported, then the shelf life is 28 days, the half-life hours stay empty, and the report lists the half-life.
- **AC-005.1** — Given an x-synth product with variants, a raw cycle-cost text, a memo, and a source map, when it is imported, then none of the variant codes, the raw cycle-cost text, the memo, or the source map exists. A computed cycle estimate may exist, is labeled an estimate, and contains no variant code, supplier, stock, or organization.
- **AC-008.1** — Given a text containing a script element and an inline handler, when it is imported, then the stored text has neither.
- **AC-009.1** — Given a record with a deny-listed term in any text field, when the import runs, then the record is not stored and the report names the field.
- **AC-010.1** — Given a product edited by an operator after the last import, when the import runs, then the product keeps the operator's version and the report lists it as skipped.
- **AC-011.1** — Given a checklist slug missing from the source, when the seed runs, then it fails, reports the slug, and the database is unchanged.
- **AC-013.1** — Given no password settings, when the seed creates the test accounts, then it prints each generated password once and the logs do not contain them.
- **AC-014.1** — Given the production environment, when the seed is asked to create test accounts, then it refuses and creates none.
- **AC-006.1** — Given a record in the x-synth supplement table, when the import runs, then it exists in x-nurse with the type supplement and appears in the supplement catalog once published.
- **AC-006.2** — Given x-synth without a supplement table, when the seed runs, then it fails, names the missing source, and the database is unchanged.
- **AC-010.2** — Given a product edited by an operator after the last import, when the import runs with the force option, then the product holds the x-synth version and the audit log holds the overwrite with the previous version.
- **AC-018.1** — Given a product whose image is not an allowed image format, when the import runs, then the product is imported without that image and the report names it.
- **AC-019.1** — Given a seeded database, when the seed runs again, then no glossary term is duplicated and terms an operator already defined keep their definitions.
- **AC-021.1** — Given a catalog source and a food snapshot file, when the seed runs, then the foods are imported as 008/AC-011.1 to AC-011.7 describe, and the food stage makes no call to x-synth or to a model; the catalog stage still reads its source as FR-003 says. Given no food file, when the seed runs, then it fails before any write and the database is unchanged.
- **AC-022.1** — Given the compound snapshot, when the seed runs, then each steroid is a published product of type steroid and each supplement is a published product of type supplement, and the public summary does not contain the stored source prose.
- **AC-022.2** — Given the same snapshot run again, when the seed finishes, then those products are unchanged. Given an operator edit or an archived product, when the seed runs, then that product is skipped.
- **AC-022.3** — Given a public read of an imported product, when the response is returned, then the source prose is absent and the structured profile is present.
- **AC-023.1** — Given a non-production database with the compound snapshot, the three reference peptides, and the food snapshot, when the seed runs, then twelve confirmed customers each have eight in-use items, an active protocol per item, a nutrition goal, five diary foods, a training plan, two confirmed doses with one still pending, one finished session, measurements, and fourteen weight days, and the operator exists when the migration URL is set.
- **AC-023.2** — Given that seed run again, when it finishes, then no account, item, meal, or plan is created again. Given production, when the seed runs, then it creates none of these accounts.
- **AC-023.3** — Given a development build of the customer app and of the backoffice, when the sign-in form is shown, then the email and password of the demo account are already filled. A production build leaves both empty.
- **AC-024.1** — Given the SARM and supply seed, when the seed runs, then each SARM is a published product of type SARM and each supply is a published product of type supply. Given the stack seed, when the public stack is read, then a stated dose range is still a minimum and a maximum. Given the same files again, when the seed finishes, then those rows are unchanged.
- **AC-015.1** — Given the seeded super admin, when they sign in for the first time, then they must enroll a second factor before reaching the backoffice.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Atomic: a failed run leaves the database as it was. | Test with an injected failure mid-run |
| NFR-002 | The import reports its duration. No time limit in the MVP. | Duration in the report |
| NFR-003 | Secrets (x-synth access, passwords) come from environment settings and never appear in logs or reports. | Log scan test and secret scan |
| NFR-004 | The import reads x-synth with read-only access. | Credential scope review |
| NFR-005 | After a seed run on real Postgres, a Playwright test proves the result through the real screens and API: both test accounts sign in, a published imported product shows on the site, and a draft does not. Recorded x-synth responses are allowed only in tests, never at run time (AGENTS.md section 9). | Playwright suite in CI against Postgres |

## 8. Domain terms and data

This spec replaces the attributes of 001 §8 Product and Public product guide with the catalog model below. The amendment of spec 001 (XNU-33) records the change there.

| Term | Meaning |
| --- | --- |
| Product | Catalog entry. Identity and chemistry: name, slug, former slugs, synonyms, chemical formula, molar mass, CAS number, amino acid sequence, public chemistry identifiers, molecule structure and its format, images. Classification: type (peptide, steroid, SARM, supplement, or supply; x-synth imports bring peptide or supplement, the compound snapshot brings steroids and supplements, and the SARM and supply seed brings SARMs and supplies), category, guide category, class, regulatory status, evidence grade (A to D), safety grade (A to D), difficulty, primary route. A stack is a separate informative record: it cites products by slug, keeps dose ranges as ranges, and is not a personal acceptance and not an offer. Usage facts: half-life as text and in hours, shelf life sealed and shelf life reconstituted each as text and in days, mixed shelf life minimum and maximum in days with its basis (tested, label, sheet, estimate, premixed, none, owner) and explanation, vial size, common dose, dose ceiling, frequency, routes, concentration, storage temperature, syringe example, reviewed on. Lifecycle: draft, published, archived. Content origin and import date. |
| Product guide | The product's texts, each in English and Portuguese: description, summary, mechanism, usage overview, usage protocol, dosing by objective, dosing protocol, titration protocol, cycle, benefits, risks, contraindications, timeline, expectation timeline, application technique, administration steps, storage instructions, important notes, combinations, stacks, questions and answers, reconstitution steps, required materials, drug interactions, food timing, consensus, evidence note. Public guide text stays informational. Spec 025 keeps a personal suggestion inside the signed-in area. |
| Reconstitution table | Rows of vial mass, diluent volume, and resulting concentration. |
| Protocol tier | Named level with dose, frequency, duration, route, source, and source type. Informational. |
| Cycle estimate | Computed quantity and reference cost for one protocol level, labeled an estimate. It is not a stored shop price, not an offer, and not a member dose. Decision 0007 states the arithmetic. |
| Reference | Citation with authors, title, outlet, year, and public identifier. |
| Blend component | A product that is part of a blend product, with its amount. When the component is not imported, the link keeps its source id without a product, and a later import completes it. |
| Group product | A compounded product created by a group: the group is its creator, and only that group sees it until a catalog editor makes it public (spec 003). |
| Molecule description | Text about one atom, bond, or region of a product's molecule, per language and structure version. |
| Category | Name in English and Portuguese, and a color. |
| Glossary term | A word from the catalog vocabulary, with its name and definition in English and Portuguese. Drafts until an operator defines and publishes them. |
| Product image | An image copied from x-synth into x-nurse storage, with its order on the product. |
| Import run | One execution of the import, with its source, operator, time, and report counts. |
| Deny list | Confidential terms that must never be stored; kept outside the repository. |
| Catalog checklist | The owner's list of product slugs the MVP must contain; kept outside the repository. |

## 9. Health data and privacy

- **Data involved:** catalog data is not personal. The test customer's sample inventory and protocol are fictitious and created only in local and test environments.
- **Who can see it:** published catalog data is public (spec 005); drafts are visible to operators only.
- **Retention and deletion:** test accounts are deleted with their environment. Import runs are kept in the audit log for its retention period (spec 003).

## 10. Edge cases and errors

- x-synth is unreachable: the seed fails before writing anything.
- A blend lists a component that is not imported: the blend is imported as a draft and the report names the missing component.
- Two products share a slug in the source: both are rejected and reported.
- A product has a text in one language only: it is imported as a draft, even when published in x-synth, because publishing needs both languages (005/FR-023); the report lists the missing texts.
- A category referenced by a product does not exist: the product is rejected and reported.

## 11. Open questions

None. Owner answers of 2026-12-06: catalog as it exists in x-synth, supplements from a separate x-synth table, filled by the owner's private tooling before the first import and part of the MVP, images imported, glossary seeded from the x-synth vocabulary, force option, no import time limit, test addresses on `x-nurse.test`.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-06 | Created from the approved end-to-end web plan (XNU-32) | Claude for Eduardo Almeida |
| 2026-12-06 | Owner answers applied: x-synth catalog as is, supplement table, images, glossary seed, force option, test addresses (XNU-32) | Claude for Eduardo Almeida |
| 2026-12-06 | Supplements are part of the MVP: the x-synth supplement table is filled before the first import and required by the seed (XNU-32) | Claude for Eduardo Almeida |
| 2026-12-06 | Approved by the owner | Eduardo Almeida |
| 2026-12-06 | Owner: the catalog keeps the five types of spec 001; imports bring peptides and supplements (FR-006, §8) (XNU-33) | Eduardo Almeida |
| 2026-12-06 | Owner: shelf lives in text and days, half-life in text and hours (XNU-35 gaps) | Eduardo Almeida |
| 2026-12-06 | Accepted decision 0007 amends FR-005: the computed cycle estimate is stored; raw cycle-cost text, variants, stock, markups, supplier, and organization are still not stored | Eduardo Almeida |
| 2026-12-06 | Spec 008 approved by the owner: FR-021 adds the food snapshot import, read from a file, never from a live x-synth connection | Eduardo Almeida |
| 2026-12-06 | Owner: NFR-005, the seed result is proven end to end through the real screens, API, and Postgres (AGENTS.md section 9) | Eduardo Almeida |
| 2026-12-09 | Owner: the seed publishes the steroid and supplement compound snapshot and the x-synth food snapshot. The product reads files, not the sources. Public text is normalized and is not a copy of source prose (FR-021, FR-022) | Eduardo Almeida |
| 2026-12-09 | Owner: the seed emulates five users, each with peptides, steroids, supplements, a meal day, and a training plan. Development sign-in forms open filled with the local demo account (FR-023) | Eduardo Almeida |
| 2026-12-09 | The public notice is the first sentence of the summary. A chemical position marker is not stored as a synonym. The public response includes synonyms and class and omits source prose and the source identifier (FR-022) | Grok for Eduardo Almeida |
| 2026-12-10 | SARMs and supplies are imported from a seed file. A stack is an informative record, not a product and not an offer (FR-024) | Grok for Eduardo Almeida |
| 2026-12-11 | Owner answered the data-model gaps (decision 0019): blend links wait for missing components, and group products have a creator group. | Claude Code for Eduardo Almeida |
| 2026-12-13 | Owner: the demo stocks twelve customers, with confirmed doses, one pending dose, a finished session, measurements, and fourteen weight days (FR-023) | Grok for Eduardo Almeida |
| 2026-12-22 | Spec 025: public guide text stays informational. A personal suggestion stays in the signed-in area. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner: the first release on the own server has the demo data and an account of every user type, with a password of its own (FR-023, 035/FR-004) | Claude Code for Eduardo Almeida |
| 2026-12-28 | Status aligned to partial implementation. tasks.md now distinguishes snapshot, glossary, account, report and browser evidence without retiring unimplemented approved requirements (XNU-231). | Codex |

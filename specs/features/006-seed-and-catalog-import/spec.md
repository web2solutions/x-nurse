# Spec 006: Seed and catalog import

- **Status:** Draft
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-06
- **Last updated:** 2026-12-06
- **Related:** [decision 0005](../../decisions/0005-web-platform-and-code-standard.md), [spec 001](../001-dominio-mvp/spec.md) §8 Product and Public product guide, [spec 003](../003-backoffice/spec.md) (catalog editing), [spec 005](../005-public-site/spec.md) (public site)

## 1. Problem

A new x-nurse environment starts empty: no catalog, no operator, no customer. The owner wants the MVP to start with the full catalog of peptides and supplements and with ready accounts for testing. The peptide catalog already exists, curated, in the owner's x-synth application, and its data model is richer than the one in spec 001. Loading it by hand would be slow and error-prone, and copying commercial or internal fields from x-synth would break the product rules (no prices, no selling).

## 2. Goals

- One command prepares any environment: it loads the full catalog and, in local and test environments only, the test accounts.
- The catalog follows the x-synth data model and is imported from x-synth.
- Running the command twice changes nothing the second time.
- The import keeps only what x-nurse may show and rejects content that breaks the product rules.
- The MVP starts with every product of the owner's checklist: [PROPOSAL: 226 peptides and 76 supplements].

## 3. Non-goals

- Ongoing two-way sync with x-synth. Imports run on demand; after import, operators edit the catalog in the backoffice.
- Importing prices, stock, variants, suppliers, or anything commercial.
- Seeding customer health data beyond the test customer's sample inventory.
- Extracting data from any third-party site. Items missing in x-synth reach x-synth through the owner's private tooling, outside this product and this repository.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner or engineer | Prepares an environment | One safe, repeatable command and a clear report |
| Catalog editor | Operator (spec 003) | Imported products ready to review, publish, and edit |
| Tester | Person testing the MVP | A super admin and a customer account that work right after seeding |

## 5. User scenarios

### Scenario 1: Fresh local environment

1. An engineer runs the seed on an empty local database.
2. The command imports categories, products, blends, and molecule descriptions from x-synth, creates the test super admin and the test customer, and prints a report.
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
| FR-003 | The catalog source is x-synth: its product catalog, product categories, blend components, and molecule descriptions. Only products published in x-synth are imported as published; the others arrive as drafts. | Must |
| FR-004 | Each imported product carries the x-synth attributes listed in §8 (identity and chemistry, classification, usage facts, structured tables, texts in English and Portuguese, references). | Must |
| FR-005 | The import never stores prices, variants, stock, markups, cost bands, cycle cost, supplier or organization data, internal memos, text history, source maps, or source address lists. | Must |
| FR-006 | Every product has a type: peptide or supplement, read from x-synth. [PROPOSAL: x-synth gains a "Product Type" field before the first import; until it exists, every x-synth product is a peptide.] | Must |
| FR-007 | Every product records where its content came from and when it was imported. | Must |
| FR-008 | Rich text is sanitized on import: only an allowlist of formatting elements stays; scripts, styles, inline handlers, and external embeds are removed. | Must |
| FR-009 | The import rejects any record whose stored text contains a term from a confidential deny list kept outside the repository. A rejected record is not stored, and the report says which field matched without printing the term. | Must |
| FR-010 | When an operator edited a product in x-nurse after its last import, a new import does not overwrite it; the report lists it as skipped. [PROPOSAL: an explicit "force" option overwrites and records it in the audit log.] | Must |
| FR-011 | The seed fails, and changes nothing, when the published catalog would end with fewer products than the owner's checklist, or when a checklist slug is missing. The checklist lives outside the repository. | Must |
| FR-012 | In local and test environments, the seed creates one super admin operator (spec 003) and one customer account (spec 001) with a group, one member, and a small sample inventory and protocol. | Must |
| FR-013 | Test account passwords come from environment settings. When a setting is absent, the seed generates a strong password and prints it once. No password is stored in the repository or in logs. | Must |
| FR-014 | The seed refuses to create test accounts in production, even when asked. | Must |
| FR-015 | The test super admin must enroll a second factor at first sign-in, as any super admin (spec 003). | Must |
| FR-016 | Categories are imported with their names in English and Portuguese. | Must |
| FR-017 | Every import run is recorded in the audit log with who ran it, when, the source, and the report counts. | Must |

### Acceptance criteria

- **AC-001.1** — Given an empty local database, when the seed runs, then the report shows the created counts and both test accounts exist.
- **AC-002.1** — Given a seeded database, when the seed runs again with the same source, then every count except "unchanged" is zero.
- **AC-002.2** — Given a product whose x-synth slug changed and whose former slug is listed, when the import runs, then the existing product is updated and keeps its identifier.
- **AC-003.1** — Given an unpublished x-synth product, when it is imported, then it is a draft in x-nurse and does not appear on the public site.
- **AC-004.1** — Given an x-synth product with a reconstitution table and protocol tiers, when it is imported, then both appear in the product with the same rows.
- **AC-005.1** — Given an x-synth product with variants, prices, a memo, and a source map, when it is imported, then none of those values exists anywhere in the x-nurse database.
- **AC-008.1** — Given a text containing a script element and an inline handler, when it is imported, then the stored text has neither.
- **AC-009.1** — Given a record with a deny-listed term in any text field, when the import runs, then the record is not stored and the report names the field.
- **AC-010.1** — Given a product edited by an operator after the last import, when the import runs, then the product keeps the operator's version and the report lists it as skipped.
- **AC-011.1** — Given a checklist slug missing from the source, when the seed runs, then it fails, reports the slug, and the database is unchanged.
- **AC-013.1** — Given no password settings, when the seed creates the test accounts, then it prints each generated password once and the logs do not contain them.
- **AC-014.1** — Given the production environment, when the seed is asked to create test accounts, then it refuses and creates none.
- **AC-015.1** — Given the seeded super admin, when they sign in for the first time, then they must enroll a second factor before reaching the backoffice.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Atomic: a failed run leaves the database as it was. | Test with an injected failure mid-run |
| NFR-002 | [PROPOSAL: a full import of about 300 products finishes in under 2 minutes.] | Timed run in CI |
| NFR-003 | Secrets (x-synth access, passwords) come from environment settings and never appear in logs or reports. | Log scan test and secret scan |
| NFR-004 | The import reads x-synth with read-only access. | Credential scope review |

## 8. Domain terms and data

This spec replaces the attributes of 001 §8 Product and Public product guide with the catalog model below. The amendment of spec 001 (XNU-33) records the change there.

| Term | Meaning |
| --- | --- |
| Product | Catalog entry. Identity and chemistry: name, slug, former slugs, synonyms, chemical formula, molar mass, CAS number, amino acid sequence, public chemistry identifiers, molecule structure and its format, images. Classification: type (peptide or supplement), category, guide category, class, regulatory status, evidence grade (A to D), safety grade (A to D), difficulty, primary route. Usage facts: half-life, shelf life sealed, shelf life reconstituted, mixed shelf life minimum and maximum in days with its basis (tested, label, sheet, estimate, premixed, none, owner) and explanation, vial size, common dose, dose ceiling, frequency, routes, concentration, storage temperature, syringe example, reviewed on. Lifecycle: draft, published, archived. Content origin and import date. |
| Product guide | The product's texts, each in English and Portuguese: description, summary, mechanism, usage overview, usage protocol, dosing by objective, dosing protocol, titration protocol, cycle, benefits, risks, contraindications, timeline, expectation timeline, application technique, administration steps, storage instructions, important notes, combinations, stacks, questions and answers, reconstitution steps, required materials, drug interactions, food timing, consensus, evidence note. All informational, never a prescription. |
| Reconstitution table | Rows of vial mass, diluent volume, and resulting concentration. |
| Protocol tier | Named level with dose, frequency, duration, route, source, and source type. Informational. |
| Reference | Citation with authors, title, outlet, year, and public identifier. |
| Blend component | A product that is part of a blend product, with its amount. |
| Molecule description | Text about one atom, bond, or region of a product's molecule, per language and structure version. |
| Category | Name in English and Portuguese, and a color. |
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
- A product has text in one language only: it is imported; the missing language stays empty (see 005 §10 for display).
- A category referenced by a product does not exist: the product is rejected and reported.

## 11. Open questions

- [NEEDS CLARIFICATION: confirm the checklist size: 226 peptides and 76 supplements, as in the owner's request.]
- [NEEDS CLARIFICATION: names and e-mail addresses for the test super admin and the test customer.]
- [NEEDS CLARIFICATION: should the seed also load initial guide articles, glossary terms, and news items (spec 005)? From which source?]
- [NEEDS CLARIFICATION: images from x-synth: import them into x-nurse storage, or leave products without images in the MVP?]

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-06 | Created from the approved end-to-end web plan (XNU-32) | Claude for Eduardo Almeida |

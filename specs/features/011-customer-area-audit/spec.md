# Spec 011: Customer area audit and demo data density

- **Status:** Implementing (approved by the owner's direct order of 2026-12-12)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-12
- **Last updated:** 2026-12-30
- **Related:** 001-mvp-domain, 006-seed-and-catalog-import, 007-weight-training, 008-nutrition, 009-interface-experience; decision 0005; XNU-223

> Approved by the owner's direct order of 2026-12-12 (audit the logged customer area page
> by page, fix everything found, enrich the demo seed, re-audit, single pull request).

### Current scope and evidence (XNU-223)

This audit retains its acceptance criteria and remains Implementing. The Portuguese
screen cases below are read alongside the later approved language contract in
032/FR-001–003: other account languages keep their own copy and formatting. The
twelve customer accounts of 006/FR-023 replace the original five-account baseline.
The ordinary production seed omits demo data; the explicit own-server demo exception
is governed by 006/FR-023 and 035/FR-004, using its separate `DEMO_PASSWORD`.

`e2e/customer-area-audit.spec.ts` contains screen/API/database assertions for
011/AC-001.1–AC-006.1. It creates its own test records and does not prove that a fresh
demo seed satisfies 011/FR-007–008 or 011/AC-007.1–AC-008.1. Seed integration counts
and the writing API regression are separate evidence; their remaining browser proof
stays open in [tasks.md](tasks.md) under XNU-223. This reconciliation changes no
runtime behavior and does not close this specification.

## 1. Problem

A full visual and UX audit of the logged customer area (29 routes) on desktop and mobile
found real defects: the nutrition diary renders a wall of raw, English, mostly-zero
micronutrient keys per entry; numbers and dates use English formatting in a Portuguese
interface; the mobile bottom navigation spends one of four slots on a coming-soon page;
wide tables overflow the mobile viewport; the estimate form shows English placeholders;
and the demo seed leaves whole screens (training history, ranking, social, measurements,
weight history, group) empty, so the product demo looks broken.

## 2. Goals

- Every finding of the audit is mitigated in code or data, not noted (AGENTS.md section 7).
- Numbers and dates in the customer area follow the account language (pt-BR defaults).
- The nutrition diary shows useful detail: relevant nutrients, in the account language,
  with correct units, without noise.
- The mobile experience has a working bottom navigation and readable tables.
- The local demo seed fills the customer screens with realistic history for the twelve demo
  accounts, so every screen shows real content.

## 3. Non-goals

- The public site (`apps/site`) and its training catalogs: owned by another session.
- New features beyond the audit findings (no new routes, no new APIs).
- The original audit kept the coming-soon areas (Protocolos, Progresso, Exames, Pedidos,
  Compartilhar) in that state and adjusted only their navigation presentation. Spec 012 later
  implemented those areas; this historical scope statement does not reopen or change their current
  behavior.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Customer (member) | A person using the logged area | Readable, consistent screens in Portuguese, on desktop and phone |
| Developer/demo viewer | Anyone running the local seed | A demo that shows the product full of real data |

## 5. User scenarios

### Scenario 1: Member logs a meal and reads the diary

1. The member opens Nutrição, registers a food.
2. The entry shows the food name, protein and calories, and a short relevant nutrient
   detail in Portuguese, without zero-valued noise or raw English keys.

### Scenario 2: Member uses the phone

1. The member opens the app at 375 px wide.
2. The bottom navigation offers four working areas.
3. Tables such as Agenda and Estoque scroll horizontally instead of breaking the layout.

### Scenario 3: A developer seeds the demo

1. The developer runs the seed on a fresh database.
2. Every demo account has inventory with real consumption, dose schedules with times,
   weeks of weight, measurements and diary history, completed training sessions with
   sets, social follows with reactions, and writing entries.
3. Hoje, Agenda, Estoque, Treinos, Histórico, Ranking, Social, Nutrição and Medidas all
   show content.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The nutrition diary entry must show secondary nutrients only when their value is greater than zero, with a Portuguese label and the nutrient's unit, and must collapse the full detail behind an explicit disclosure. | Must |
| FR-002 | Quantities, rates and dates shown in the customer area must use pt-BR formatting (decimal comma, day/month/year). | Must |
| FR-003 | The mobile bottom navigation must contain only working destinations: Hoje, Agenda, Treinos and Nutrição. | Must |
| FR-004 | Data tables must remain readable at 375 px: the row content scrolls horizontally inside its container and never pushes the page wider than the viewport. | Must |
| FR-005 | The estimate form placeholders and microcopy must be in Portuguese. | Must |
| FR-006 | The inventory list must not render a stray underscore under a product without a subcategory. | Must |
| FR-007 | The seed must give every demo customer: dose schedules with dose and time for the stocked items; inventory usage history with at least one item below 25% and one archived item; 90 days of body weight; at least 8 measurement days; 30 days of diary entries with at least 3 foods per day; at least 12 completed training sessions with recorded sets; social links between the demo accounts with reactions and comments; a named group with at least 2 members; and at least one writing entry per writing area. | Must |
| FR-008 | The seed must publish at least two catalog training programs so the Treinos screen shows the published section populated. | Must |
| FR-009 | The changes must keep WCAG 2.1 AA (decision 0005): visible focus, contrast, labeled controls. | Must |
| FR-010 | The member writing list (`GET /v1/app/posts`) must return only the requester's own texts: Blogs and Aparência state "texts stored in your account", and the pass-2 sweep showed every demo account's texts to every other account. | Must |

### Acceptance criteria

- **AC-001.1** — Given a diary entry whose food has 30+ nutrients, most zero, when the
  member opens Nutrição, then the entry line shows only non-zero secondary nutrients with
  Portuguese labels and units, and the complete list appears only after activating the
  detail disclosure.
- **AC-002.1** — Given the demo account, when the member opens Nutrição › Meta, then the
  basal rate reads with a decimal comma (for example `1359,0 kcal`) and the weight date
  reads day/month/year.
- **AC-003.1** — Given a 375 px viewport, when the member looks at the bottom
  navigation, then it shows Hoje, Agenda, Treinos and Nutrição, and all four navigate to
  working pages.
- **AC-004.1** — Given a 375 px viewport, when the member opens Agenda and Estoque, then
  `document.documentElement.scrollWidth` equals the viewport width and the table region
  scrolls horizontally.
- **AC-005.1** — Given the Estimativa page, when the member reads the form, then every
  placeholder and hint is in Portuguese.
- **AC-006.1** — Given an inventory item whose product has no subcategory, when the
  member opens Estoque, then no underscore appears under the product name.
- **AC-007.1** — Given a freshly seeded database, when the member opens Treinos ›
  Histórico, then at least 12 sessions with recorded sets appear; when they open Ranking,
  the board shows at least two members; when they open Nutrição › Medidas, a measurement
  history appears.
- **AC-008.1** — Given a freshly seeded database, when the member opens Treinos, then at
  least two published programs appear in the catalog section.
- **AC-009.1** — Given two accounts, one with a published text, when the second account
  lists the texts of the same area, then the list is empty.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The seed stays idempotent: a second run changes nothing. | Seed CLI test |
| NFR-002 | Ordinary production seeding creates no demo data. The later approved own-server demo exception follows 006/FR-023 and 035/FR-004 with a separate server password. | Production-default refusal and explicit-demo guard tests |
| NFR-003 | Changed screens keep the e2e proof of AGENTS.md section 9: real screen, real API, real database. | Playwright specs on PGlite/Postgres |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Secondary nutrient | Any nutrient that is not calories, protein, carbohydrate or fat |
| Demo customer | One of the twelve `cliente*@x-nurse.test` accounts of 006/FR-023; the local and explicit own-server password rules remain separate |

## 9. Health data and privacy

- **Data involved:** the same health and training data the app already stores; the seed
  writes fabricated demo values for fictitious local accounts only.
- **Who can see it:** the existing access rules of each record apply; writing remains
  requester-only under FR-010.
- **Retention and deletion:** demo records follow their environment. Ordinary production
  seeding omits them; the approved own-server demo exception follows 035/FR-004.

## 10. Edge cases and errors

- A food with no nutrient detail shows an em dash in the detail line, as today.
- A nutrient key without a Portuguese translation keeps a readable fallback label.
- A group that already has data keeps it: the seed adds only what is missing.

## 11. Open questions

None. The owner ordered the audit, the fixes and the seed enrichment directly.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-12 | Created from the customer-area audit | Kimi (audit agent) |
| 2026-12-27 | Status header aligned to `Implementing` to match the README index. The named browser suite covers AC-001.1–AC-006.1; seed density and writing isolation require their separate evidence. The spec is not closed (XNU-223). | Kimi |
| 2026-12-28 | Corrected the evidence scope and recorded the existing 006/FR-023, 032/FR-001–003 and 035/FR-004 precedence. Kept seed and writing browser acceptance open in tasks.md (XNU-223). | Codex |
| 2026-12-30 | Marked the five coming-soon areas as historical scope after spec 012 landed. No requirement or behavior changed; this closes the documentation finding retained by the XNU-488 review (XNU-556). | Kimi |

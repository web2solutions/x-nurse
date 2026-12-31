# Plan 023: Food explorer, harm control, and professional attendance

## PR 351 completion (XNU-522, XNU-445)

The unreleased food-diet migration is named `20270108130000-food-diets.cjs`,
after the migrations landed on dev and those reserved by PR 350, preserving
019/FR-010 and decision 0041. Fresh PostgreSQL migration and browser runs
verify the final sequence before delivery.

The public server reader passes the published bank and diet notes to `FoodList`;
the browser computes the existing filters and counts (039/FR-005). Names and
alphabetic ordering follow the active locale (032/FR-004). A failed diet
read is shown while the food collection remains usable. A food with missing
macronutrients stays selectable and displays an absent-data state rather than a
different food or fabricated numbers. No-script zero-result choices are disabled
by the same count rule as the scripted controls (FR-001, FR-002, AC-002.1,
AC-002.10, AC-002.11). Extend `food-list.test.ts`, `food-hero.test.ts` and
`e2e/food-hero.spec.ts` before marking the existing T-030 complete again.

- **Spec:** [spec.md](spec.md) (Approved; the owner approved the amendment of 2026-12-25)
- **Status:** Approved
- **Author:** Grok for Eduardo Almeida
- **Last updated:** 2026-12-30

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the amendment of 2026-12-24. Product implementation of that amendment landed in pull request 305, merged to `dev` at `433585d2`. The owner approved the amendment of 2026-12-25. XNU-358 implements the approved amendment. |
| II. Spec is source of truth | Pass | Behavior below follows spec 023 |
| III. Testable requirements | Pass | Each FR has an acceptance criterion |
| IV. Traceability | Pass | Tasks name FR and AC |
| V. Explicit uncertainty | Pass | Section 11 is closed by the defaults of 2026-12-25: published table, then peer-reviewed study, then community; community enters only when no operator has confirmed that glycemic index and neither higher rank declares that food and preparation; two sources of the same rank keep the more recent publication; an incomparable date leaves a hold a later source does not fill; a confirmed glycemic index stays the working value, a later source does not replace it, and that index's source rank stays; WHO cutoff stays; public response has no source key; copyright page stays out |
| VI. Health data is sensitive | Pass | Recordings stay sealed. The patient may delete a recording kept while the account exists. |
| VII. Simplicity | Pass | Existing catalog flags and food list are extended |
| VIII. Decisions are recorded | Pass | No new architecture decision beyond this plan |
| IX. Public artifacts stay neutral | Pass | Community sources stay unnamed |

## 2. Approach

The food list keeps its current query and adds group-scoped rankings, searchable
controls, and cards that show a glycemic value or a diet mark only when the public
record has one. A glycemic index is stored only when a published table, a
peer-reviewed study, or a community source declares the same food and the same
preparation. A published table wins over a peer-reviewed study and over a
community source. A peer-reviewed study wins over a community source. A community
value enters only when neither a published table nor a peer-reviewed study
declares that food and that preparation. The card and the glycemic filters
follow the launch switch of 008/FR-014. While the switch is off, the card shows
the accepted value, and a community value is shown with the community label.
After launch, an unconfirmed published-table, peer-reviewed, or community
glycemic index is omitted from the card and does not place the food in those
filters. A confirmed published-table or peer-reviewed value is shown without a
community label. A confirmed community value is shown with the community label.
A glycemic index an operator has confirmed stays the working value. A later
source does not replace it and does not leave that confirmation on a number
the operator never accepted. The source rank of that confirmed index stays
with the number. A community value enters only when no operator has confirmed
that glycemic index. Two sources of the same rank, including two
community sources, keep the more recent publication. An incomparable date
leaves a hold that a later source does not fill until an operator confirms
one value.
The WHO cutoff stays. The public response has no source key. A Chinese supplement stores a name, a stable
identifier from the source used, and the source. An official Chinese
Pharmacopoeia identifier is not required. Classical medicine from another country
and a biohacker source follow the community rule. The owner approved the 2026-12-24
amendment. Product implementation of that amendment landed in pull request 305.
The owner approved the 2026-12-25 amendment. XNU-358 implements the approved amendment. The seed publishes pharmacopoeia items only as supplements.
A database that already holds the earlier dual import excludes those earlier food
rows by the leftover food row's stored `sourceId` in `food_source_ids.source_id`.
That key is not the pharmacopoeia `identifier` stored on the supplement. The public food list, rankings, search,
title count, home food count, public food page, and nutrition sitemap omit them.
The exclusion does not drop the whole Suplementos category and does not match by
name. Diary meals already saved stay.
Diary search `/v1/app/nutrition/foods` omits that leftover row. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it.
Ordinary nutrient rows stay. A second seed leaves each supplement listed. The
supplies routes redirect to the harm-control address. The harm-control
list crosses the catalogs (FR-007): each item stays on its own sheet. Steroid and SARM stay on their own
lists; a collateral of those types stays on that type's sheet. The page opens on a body
with one signal for each class group (005/FR-028), the signal filters both the list and the
collaterals, and the collateral section is absent when nothing is published. Scientific names
and community citations are stored fields. Serenoa is stored as a supplement, not
as a food. The attendance screen signals through the API and carries media between
the two browsers. Recording waits for both consents.

Later verification follows spec 024 and decision 0039: local Bun tests on PGlite,
Playwright on the real screen and API, CI on real Postgres with the four browser
slices, and the 99% coverage gate on CI. A new Playwright case belongs in
`e2e/*.spec.ts` unless it is an isolated catalog suite.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Food query, rankings, search, list title, home count, public food page, and sitemap; pharmacopoeia items excluded by the leftover food row's stored `sourceId` in `food_source_ids.source_id` | Unit and Playwright |
| FR-002 | `food-controls.tsx`, `food-search.tsx`, and `list-choice.tsx` choose; `food-board.tsx` lists and focuses, with a version for wide screens and one for phones; `daily-needs.tsx` reads vitamins and minerals; `use-amounts.ts` asks for one food when it is chosen; one count for every option in `lib/food-list.ts` | Unit over every group and diet; Playwright `e2e/food-hero.spec.ts` |
| FR-003 | Glycemic filter hidden without accepted values; card shows a published, peer-reviewed, or community value for the same food and preparation; community label when the value is community; published table, then peer-reviewed study, then community; same-rank ties, including two community sources, keep the more recent publication; card and filters follow the launch switch of 008/FR-014; AC-003.2 is the switch-off card for a published or peer-reviewed value; AC-003.13 is the switch-on card and filters for that value; after launch an unconfirmed published, peer-reviewed, or community value is omitted and does not place the food in those filters; a confirmed glycemic index stays the working value and a later source does not replace it; that index's source rank stays with the number; AC-003.5 applies only when no operator has confirmed the index; an incomparable same-rank date leaves a hold a later source does not fill; AC-003.14 covers the confirmed case; WHO cutoff stays; public response has no source key | Unit and Playwright |
| FR-004 | `tools/seed/data/food-diets.json` (reviewed), `foods.diets` (null without a review), `PostgresFoodDietStore`, card and page marks | Seed test, store test, Playwright |
| FR-005 | Hero fit and one-row header | Playwright |
| FR-006 | Public labels and redirect | Playwright |
| FR-007 | One list of supplies, and of peptides, supplements, and plants that a record or a source ties to a collateral (`harm-items.ts`) | Unit and Playwright |
| FR-008 | Reading by collateral without invented mitigation; the published effects of a sheet stay on it; the section follows the filter and is absent when empty | Unit and Playwright |
| FR-016 | `uso` filter: `harmOf` keeps the collaterals of the compound and drops what a limit leaves out | Unit and Playwright |
| FR-017 | `collaterals`, `collateral_evidence`, `collateral_paths`; read by `/v1/public/collaterals` | Unit and Playwright |
| FR-023 | `collateral_effects.look`; `atlas-person.ts` draws it on the body with skin | Unit and Playwright |
| FR-019 | `body_places`, `body_place_points` (one point for each sex), `product_classes`, `collaterals.place`; read by `/v1/public/collaterals`; the points are written by `tools/anatomy` into `seed/body-places.json` | Unit and Playwright |
| FR-022 | `collateral_effects`; read by `/v1/public/collaterals`; `effectsIn` and `pointsOf` in `harm-map.ts`; `SignalBoard` and `CollateralGroups` | Unit and Playwright |
| FR-018 | `product_facts`; read by `/v1/public/product-facts` | Unit and Playwright |
| FR-009 | No invented post-cycle link | Unit |
| FR-010 | Serenoa repens as a supplement only, with a source | Seed test and Playwright |
| FR-011 | Scientific name field, ingredient names from a source, unnamed community label; Chinese, classical-medicine, and biohacker identifiers from the source used | Unit and Playwright |
| FR-012 | Pharmacopoeia or Chinese item as supplement only; Chinese item needs no official Chinese Pharmacopoeia identifier; upgraded database and second seed; identifier stored; monograph not copied; public page does not link | Seed test and Playwright |
| FR-013 | Notice removed; dose range stays a range | Playwright |
| FR-014 | Spec 021 attendance, operator identity-check and test sessions, ungated harm-control page | Playwright |
| FR-015 | Dual consent before recording; patient may delete a stored recording | Unit and Playwright, including AC-015.1 and AC-015.2 with a signed-in professional (XNU-274) |

### Attendance acceptance follow-up (XNU-274)

Use the existing approved professional and confirmed grant flow in
`e2e/session-021.spec.ts`. Exercise each sole consenting party separately through
the real screen. Check refusal by both recording endpoints and verify that no
sealed recording exists in PostgreSQL. Retain the existing zero-consent check.

After both parties consent, save a test recording, attempt deletion with the
professional's own credential and verify the same sealed value remains. The
patient then deletes through the screen. Verify the API state and database
after deletion. Keep the separate operator test. No application or schema change.

### Public acceptance follow-up (XNU-274)

Exercise both matching and excluded food groups in the browser. Compare the two contexts of one supply to isolate their saved text. Check the later stack phase against its stored weeks and keep a published supplement with stack membership alone out of the list. Inspect the rendered food links as well as the server response. These tests use the existing public routes, API and PostgreSQL. No new product rule or data migration is required.

## 4. Data model

- Food: optional scientific name, scientific-name source, glycemic index, glycemic source, and a community mark when the glycemic value is a community value.
- Prepared food: scientific names of ingredients a source named. The dish itself stays unnamed.
- Supplement and other products: optional scientific name and source.
- Stack: boolean control-stack mark, default false.
- Harm-control context: item slug, collateral label, cycle compound slugs, complaint, sex.
- Attendance: professional or operator, patient member, both consents, sealed recording. An operator session names the purpose identity check or test.

## 5. Interfaces and contracts

- Public food summary may include glycemic index, a community label when that value is community, and diet slugs when present. The public response has no source key.
- Public harm-control list returns published supplies, and each peptide or supplement that a
  stored context or public evidence ties to a collateral.
- Public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap omit pharmacopoeia supplements by the leftover food row's stored `sourceId` in `food_source_ids.source_id`.
- Former `/insumos` and `/guia/insumos` redirect.
- Attendance signaling stays on the API. Media stays between the two browsers.

## 6. Security and privacy

Attendance consent and recordings follow the sealed health-field store. A professional
session cannot read a patient record before the release. Public pages return no source
key and no community source name.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Invented glycemic values | Store a glucose-scale value only when a published table, a peer-reviewed study, or a community source states it for the same food and the same preparation. A published table wins over a peer-reviewed study and over a community source. A peer-reviewed study wins over a community source. A community value enters only when no operator has confirmed that glycemic index and neither higher rank declares that food and that preparation. Two sources of the same rank, including two community sources, keep the more recent publication. An incomparable date leaves a hold that a later source does not fill until an operator confirms one value. A confirmed glycemic index stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. The source rank of that confirmed index stays with the number. The card and the glycemic filters follow the launch switch of 008/FR-014. After launch, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted from the card and does not place the food in those filters. A confirmed published-table or peer-reviewed value is shown. The public page does not name the source. The public response has no source key. The copyright page stays out. |
| Invented scientific names | Store a name only when USDA, FoodOn with NCBI Taxonomy, NCBI, or PubChem states it |
| Copied pharmacopoeia text | Store name, identifier, and source only. A Chinese item uses a stable identifier from the source used. An official Chinese Pharmacopoeia identifier is not required. Classical medicine from another country and a biohacker source follow the community rule and copy no monograph |
| Pharmacopoeia item still listed as food | Seed writes the item as a supplement only. An upgraded database excludes the earlier food row by the leftover food row's stored `sourceId` in `food_source_ids.source_id`. Playwright checks list, rankings, search, title count, home count, public food page, sitemap, and `/suplementos`, including after a second seed. |
| Exclusion drops ordinary nutrient rows | Match the leftover food row's stored `sourceId` in `food_source_ids.source_id` only. Do not match the pharmacopoeia `identifier` stored on the supplement, the whole Suplementos category, or the name. |
| Marked steroid still listed on Controle de danos | `harm-items.ts` never lists a steroid or a SARM; Playwright checks the list and the steroid list |
| A sentence says more than its source | One sentence per source, the kind of source and class scope in view, the link beside it; a health professional reviews the Portuguese text before launch (default: the text stays as descriptive, never as advice or dose) |
| An item is offered where it does not act | `limit` evidence removes it from the path for that compound |
| Attendance blocking urgent reading | Harm-control page opens without the call |
| Recording without consent | Both consents required before capture starts |

## 8. Decisions

None beyond this plan. The owner approved the spec on 2026-12-21, the exclusive-list amendment on 2026-12-24, and the 2026-12-25 amendment.

## 9. Rollout

The owner approved the amendment on 2026-12-24. Pull request 305 delivered that amendment. The owner approved the 2026-12-25 amendment. XNU-358 implements the approved amendment. The integration pull request targets `dev`. No hosted seed of invented rows. Rollback is the revert of that pull request.

### T-021 and T-022 implementation (XNU-358)

The seed accepts explicitly matched food and preparation pairs. Published tables rank
above single studies, then community reports. The resolver compares date intervals at
the winning rank only. A tied or incomparable disagreement remains a hold, including
through later imports. The authenticating operator chooses among stored candidates
through food provenance. The write locks the food, checks the selected value and rank
and records the operator. Neither the choices nor their citations reach the public API.
The list and the sheet expose the same value, subject to the launch switch. The WHO
cutoff does not change.

The supplement import registers the source IDs for exact exclusions, while retaining
the historical prefix rule for older Indian rows. The public label for a classical or
biohacker record is `Comunidade`. No monograph is imported. The additional records
store only identifying facts from [GCMTI FS:2020-1](https://www.cmro.gov.hk/files/gcmti/research/btc/dna_sequences/Factsheet-Panax_ginseng.pdf)
and [PM039-00](https://bibliotecadigital.anvisa.gov.br/jspui/bitstream/anvisa/568/1/Espinheira-santa%2C%20folha_PM039-00_6ed_2019.pdf).

## How the foods were classified by diet (FR-004, 2026-12-26)

The stored limits of a diet say what it leaves out. "Not left out" is not "fits": they accept
a caramel in low carb and lard in detox. Each food was read in this order:

1. The limits of the diet leave it out: it does not fit.
2. A published recipe of the diet uses it: it fits.
3. Cetogênica, low carb, and Atkins: carbohydrate in 100 g up to the ceiling the diet has for
   one portion (10, 40, and 30 g). Grains, sweets, cola, and fruit juice do not fit, because the
   published texts name them as what is reduced.
4. DASH: up to 600 mg of sodium in 100 g, meat and poultry up to 10 g of fat, dairy up to 5 g,
   and no tropical oil. Fish keeps its fat.
5. Mediterrânea, paleo, vegana, and detox: the published text of the diet, food by food.

| Finding | Mitigation |
| --- | --- |
| The limits let lard and other animal fat into detox, fatty cuts and tropical oils into DASH, and corn oil, rice oil, and clarified butter into paleo | Corrected in `diets.json`, so recipes, the diet game, and this list use the same rule. The seed test refuses a recipe that the correction would break |
| Some foods divide the guides, or change with the maker | They do not fit, and `doubts` in the file says why. The owner may reverse each one |
| The classification was written by an agent, by kind of food | The criteria are above, the file is reviewed data, and the screen says that the portion counts too |
| An operator may create a food, and a new import may add one | `foods.diets` is null, and the screen says that it has no classification |

## PR 351 final review maintenance (XNU-522)

For FR-002, preserve the current same-result expansion when the food opening
pages, focuses or returns to its list; a filter change still resets expansion.
Native initial selection reaches nested opening consumers. Leaving focus for
an empty result cannot access an unmounted root, and focus navigation keeps
complete published names readable without page overflow. Verify these edges
with focused regressions and the real food opening against API/PostgreSQL.

## T-031 — glycemic absence with a real published food (XNU-522)

Keep the AC-003.1 browser fixture's list precondition explicit after launch
(008/FR-014): create one owned food with confirmed nutrient fields and no glycemic
index. Clearing every glycemic index must not remove that positive control from
the public API. Require a successful typed public-bank response containing the
owned food and an HTTP 200 food opening before preserving the existing ordering
and absent-glycemic-control assertions. Keep the full snapshot/restoration of all
other glycemic values and remove only the owned fixture. Verify the original
ordered browser prefix; no runtime behavior, title, timeout or gate changes.

## T-032 — retain migration order as dev advances (XNU-522)

019/FR-010 and decision 0041 require every new migration to follow origin/dev.
The first post-350 correction placed egg-group at 20270108110000, followed by
public-diet-notes at 20270108120000 and food-diets at 20270108130000, preserving
all SQL. Dev ad0ba423 subsequently lands operator-session-id-default at
20270108110000. Move only the still-unmerged egg-group to 20270108110100, after
that landed migration and before the unchanged notes/food migrations. Every
landed filename, applied ledger and SQL byte stays unchanged.

Before committing, prove the order guard, a separate fresh PostgreSQL database
and an upgrade from the exact 128 current dev migrations to 131 with existing
eggs, other foods, nutrients and diet text. Preserve ids/values, diet body,
limits/quiz, the operator-session id default and every baseline ledger entry.
Only the intended egg category changes; unreviewed diets stay null and the
public role retains only its approved diet columns. A repeated migration run
must be a no-op. All proof databases are owned and isolated; never rename an
applied migration or rewrite an existing ledger.

## T-033 — late review: suggestion focus keeps result expansion (XNU-522)

FR-002 and AC-002.2/AC-002.5 keep the same result while a suggested food enters
focus. Pass the current address state to plateHref so mostrar survives the
suggestion path as it already does for board navigation. Preserve the existing
focus address contract: inicio is omitted while focused, and explore computes
the page containing the selected food. Verify expansion, focus/return and
Back/Forward; do not invent a new preserved-inicio semantic.

## T-034 — close acceptance evidence gaps (XNU-351)

Add focused real-screen/API/PostgreSQL proofs for AC-003.6, AC-007.4,
AC-010.2, AC-017.5, AC-018.1, AC-019.2 and AC-022.2. Exercise the WHO
55/56/69/70 boundaries for every stored source rank without letting community
values create another cutoff; inspect permanent redirect responses before
following them; trace Serenoa, product-fact sources, stored class labels and
single-sex effects through the public UI.

For AC-017.5, revoke only the public role's collateral read inside the
single-worker, isolated guide-seed database and restore it in `finally`. Require
the harm-control request to fail without a missing-record message and the home
HTML to omit its supply count. Write the browser proof before any runtime
correction. If it exposes a failure, make the smallest approved change: the
server and live home counts must both omit supply when a required collateral
read fails, while successful reads retain the stored harm-item count. Do not
mock the product or weaken another catalog's failure handling.

For AC-019.2, the harm-control product card maps its `Classe` fact through the
already stored `domain.classes` with `classLabel`; an unknown class remains
literal. Other catalogs retain their existing `itemFacts` behavior. The
single-sex proof locates only exact `Homem`/`Mulher` button names so the effect
button's descriptive text cannot masquerade as a sex choice. The cutoff proof
waits for the search input to contain its unique address token before counting
cards, so the static first paint cannot be mistaken for applied filters.
Cold-start hook and navigation waits may be bounded for local compilation
without weakening any functional assertion. The three long glycemic flows use
`domcontentloaded`, explicit search-token hydration where cards are counted,
and a 300 s overall budget after isolated runs showed `load` and 120 s timeouts
with the correct HTML already rendered.

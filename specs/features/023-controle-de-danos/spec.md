# Spec 023: Food explorer, harm control, and professional attendance

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-27
- **Related:** constitution VI and XIII, 001, 005, 008, 015, 017, 019, 020, 021, decisions 0023 and 0024, Linear XNU-312, Linear XNU-348

> On 2026-12-19 the owner asked for one delivery covering the public food list, the
> rename of the supplies domain to Controle de danos, published collateral control,
> scientific names, accepted sources, removal of the fixed FR-021 notice, and a
> professional attendance screen. This spec states the product behavior. The owner
> closed section 11 and approved this spec on 2026-12-21. Nothing in this spec invents
> a glycemic value, a monograph, a post-cycle therapy, a scientific name, or a
> professional credential.
>
> On 2026-12-24 the owner asked that each catalog type stay on its own public list.
> Pharmacopoeia items are supplements only. The public food list does not show them.
> The owner approved this amendment on 2026-12-24, and pull request 305 carried it to
> `dev`. Later on the same day the owner replaced one of its rules: Controle de danos
> crosses drugs, peptides, plants, and supplements, each linked to its own sheet
> (FR-007, XNU-329). Steroids and SARMs stay on their own lists.
>
> On 2026-12-25 the owner asked that later catalog work may accept more glycemic-index
> and pharmacopeia sources, including community sources, and that a copied value from
> another food is no longer allowed. FR-003 accepts a glycemic index from a published
> table, a peer-reviewed study, or a community source, always for the same food and the
> same preparation. A community value is shown with the community label. A glycemic
> index an operator has confirmed stays the working value. A later source does not
> replace it and does not leave that confirmation on a number the operator never
> accepted. The source rank of that confirmed index stays with the number. FR-011
> and FR-012 no longer require an official Chinese Pharmacopoeia identifier. The
> owner approved this amendment on 2026-12-25. Implementation and acceptance are tracked under XNU-358.

## 1. Problem

The food list hides filters behind a horizontal scrollbar, and a selected group does
not yet own the whole reading of that list. The supplies domain is named as a shelf,
while the catalog already stores post-cycle and ancillary marks on other product
types. The fixed notice tells the visitor the product only informs, while the owner
now wants the product to help control published collaterals and to offer optional
professional attendance. Published information must stay reachable without that
attendance, because the need is urgent.

The public food list currently also shows pharmacopoeia items that the catalog
publishes as supplements, and Controle de danos currently also lists marked
steroids and SARMs. The owner now requires each type on its own list.

## 2. Goals

- The food list uses controls only. A selected group limits the list and the rankings.
- Diet and group are two searchable controls. The food card shows an accepted glycemic
  index and the diets whose published recipes include that food, when those facts exist.
  An accepted glycemic index comes from a published table, a peer-reviewed study, or a
  community source, always for the same food and the same preparation. The card and the
  glycemic filters follow the launch switch of 008/FR-014. While the switch is off, the
  card shows the accepted value, and a community value is shown with the community
  label. After launch, an unconfirmed published-table, peer-reviewed, or community
  glycemic index is omitted from the card and does not place the food in those filters.
  A confirmed published-table or peer-reviewed value is shown without a community label.
  A confirmed community value is shown with the community label. A glycemic index an
  operator has confirmed stays the working value. A later source does not replace it
  and does not leave that confirmation on a number the operator never accepted. The
  source rank of that confirmed index stays with the number.
- Every page hero fits below the site header in one glance on a wide screen.
- The public name of the former supplies domain is Controle de danos, everywhere.
- The harm-control list includes every published supply. Peptide, steroid, and SARM
  stay on their own lists. A post-cycle mark, an ancillary mark, a marked control
  stack, or a stored context does not move those types onto Controle de danos.
- The page opens on the published collateral. A missing mitigation is shown as missing.
- Saw palmetto is named Serenoa repens. Foods and supplements carry a scientific name
  when a source states it. Serenoa is not published as a food.
- At least 200 items known in the Ayurvedic Pharmacopoeia of India, Part I, or named
  by a Chinese, classical-medicine, or biohacker source, may enter as supplements.
  An Ayurvedic item stores the name, the pharmacopoeia identifier, and the source.
  A Chinese item stores the name, a stable identifier from the source used, and the
  source. An official Chinese Pharmacopoeia identifier is not required. They do not
  enter as foods.
- A community source may support a fact. The public screen labels it community and
  does not name the source. Classical medicine from another country and a biohacker
  source follow that same rule: the fact is recorded, the public screen does not
  name the source, and no monograph is copied.
- The fixed informational notice leaves the public pages. A cited dose range still
  does not become the visitor's dose.
- A professional can attend a patient by real-time voice and video. Recording starts
  only after both parties consent. Attendance is not required to open harm control.

## 3. Non-goals

- Inventing a glycemic index, a glycemic cutoff, a scientific name, a collateral, a
  mitigation, or a post-cycle therapy.
- Copying a glycemic index, a nutrient, or a scientific name from a different food
  or a different preparation.
- Copying a pharmacopoeia monograph or a community page into public text.
- Naming a community source on the public screen.
- Making telemedicine a gate for reading published harm-control information.
- Editing the diet catalog pull request or the cycle-estimate pull request.
- A promise of result. Spec 025 owns the personal prescription suggestion. A cited range stays visible beside a suggested dose.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Reads public pages without an account | Food list, harm-control list, published collaterals |
| Member | Signed-in person aged 21 or older | Own collateral record, optional attendance |
| Professional | Spec 021 account whose registration the operator checked, with access in force | The attendance screen and only the record the patient released |
| Operator | Backoffice | Marks a control stack, checks the spec 021 registration, starts a customer identity-check session or a test session, publishes sourced facts |

## 5. User scenarios

### Scenario 1: grains

1. The visitor opens the food list and selects Grãos.
2. The rankings Mais proteína, Mais carboidrato, Mais gordura, and Menos kcal list only grains.
3. The title counts the current result. No horizontal scrollbar is shown.

### Scenario 2: harm control without a call

1. The visitor opens Controle de danos.
2. The page lists published supplies. A published steroid, peptide, or SARM is absent
   from that list and remains on its own list.
3. The page opens without a professional call.

### Scenario 3: attendance

1. A professional and a patient join the attendance screen.
2. Voice and video run between the two parties.
3. Recording does not start until both have consented.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The food list shows no scrollbar. Group, diet, sort, and view are controls. When a group is selected, the list and its orders Mais proteína, Mais carboidrato, Mais gordura, and Menos kcal contain only foods of that group. The title counts the current result. The list, the rankings, the search, the title count, the home food count, the public food page, and the nutrition sitemap contain shared foods only. A pharmacopoeia item is excluded by the leftover food row's stored `sourceId` from the earlier food import, kept in `food_source_ids.source_id`. That key is not the pharmacopoeia `identifier` stored on the supplement. The exclusion does not drop the whole Suplementos category and does not match by name. An ordinary nutrient row in Suplementos stays. | Must |
| FR-002 | The opening of the food list holds one search, one row of labelled choices (group, diet, and order), the foods of the result a page at a time in the chosen order, and the chosen food: drawn in 3D with its protein, carbohydrate, and fat as named columns beside it, and the vitamins and minerals 100 g covers most. Wide screens and phones have a version each. The search suggests foods while the visitor types. Choosing a food keeps the visitor in the opening and puts that food in focus: the camera goes near it, the list leaves, every vitamin, mineral, and the fiber show the amount in 100 g against the daily need of the stated profile (008/FR-014), the other foods of the result stay in one row to change to, and one button opens the page of the food. The address holds each of these states, so the browser goes back and forward through them. The number of each group, diet, and glycemic option counts the foods left by the search and by the other filters, so it equals the result of choosing it. An option with no food stays in its place and cannot be chosen. An information control says what each diet is, in the words of the catalog. A failed read of those words keeps the food list and says that the diets could not be read. A search, or more than one filter, shows each filter as a label that removes it, and one action removes all of them. Eggs are a group. Milk to drink is found in dairy and in drinks. What the screen does not show at first is announced by the control that opens it, and is read from the server only when it is asked for. | Must |
| FR-003 | The food list offers Baixo índice glicêmico and Alto índice glicêmico only when at least one listed food has an accepted glycemic index and a cutoff taken from a regulatory body or from WHO. The cutoff stays the WHO cutoff already stored. A community source does not create a new cutoff. An accepted glycemic index is a value from a published table, a peer-reviewed study, or a community source, always for the same food and the same preparation. A different preparation does not match. A compiled glycemic-index table, including one published in a journal, is a published table. A single experimental paper is a peer-reviewed study. Precedence is a published table, then a peer-reviewed study, then a community source. When a published table and another source disagree, the published-table value is kept. When a peer-reviewed study and a community source disagree and no published table declares that food and that preparation, the peer-reviewed value is kept. A community value enters only when no operator has confirmed that glycemic index and neither a published table nor a peer-reviewed study declares that food and that preparation. When two published tables disagree, the more recent publication is kept. When two peer-reviewed studies disagree and no published table declares that food and that preparation, the more recent study is kept. When two community sources disagree and neither a published table nor a peer-reviewed study declares that food and that preparation, the more recent community publication is kept. When the publication dates of two disagreeing sources of the same rank cannot be compared, the field stays empty until an operator confirms one value. The product does not invent a value to break that tie. A glycemic index an operator has confirmed stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. The source rank of that confirmed index stays with the number, so a confirmed community value keeps the community label and a confirmed published-table or peer-reviewed value keeps the community label absent. The precedence and same-rank rules above apply only when no operator has confirmed that glycemic index. When the publication dates of two disagreeing sources of the same rank cannot be compared, the empty field is a hold: a later source does not fill it under the precedence or same-rank rules, and the field stays empty until an operator confirms one value. A food without an accepted value is left out of those filters. The card and those filters follow the launch switch of 008/FR-014. While the switch is off, the card shows the accepted value, and a community value is shown with the community label and does not name the source. When the switch is on, the card shows only a glycemic index an operator confirmed, and the filters use only a glycemic index the card is allowed to show. An unconfirmed published-table, peer-reviewed, or community glycemic index is omitted from the card and does not place the food in those filters. A confirmed published-table or peer-reviewed value is shown without a community label and may place the food in those filters. A confirmed community value is shown with the community label and may place the food in those filters. The public response has no source key. The product does not invent a value or a cutoff. | Must |
| FR-004 | A food card and the page of the food show one illustrated mark for each diet the food fits. The fit is reviewed data stored with the food, for cetogênica, low carb, Atkins, mediterrânea, paleo, vegana, DASH, and detox. The page of the food reads that stored review, so the mark stays when the public food list cannot be read. A write of reviewed diets updates only the foods it names. It is read by the kind of food and by its published 100 g; the screen says that the portion counts too. A food without a review says that it has no diet classification and enters no diet. A doubt is recorded in the reviewed data and is never read as a fit. Intermittent fasting and flexible dieting do not remove foods, so they are neither a mark nor a filter. If the marks do not fit, a control opens the list. The card shows no scrollbar. | Must |
| FR-005 | On a window of at least 1280×800, the hero of every public page, including a list, fits below the site header without scrolling the page. The desktop header stays on one row. | Must |
| FR-006 | The public name of the former supplies domain is Controle de danos in the menu, search, guide, home, list, and item page. The former address redirects permanently to the new address. | Must |
| FR-007 | Controle de danos crosses substance types. Its list holds every published supply, and every published peptide or supplement (herbs and plants included) that a stored harm-control context or public evidence (FR-017) ties to a collateral. Each item shows its kind (Fármaco, Peptídeo, Planta, or Suplemento) and opens its own sheet in its own catalog. An item has one address: a peptide lives in Peptídeos and a supplement or plant in Suplementos, and a harm-control address of such an item redirects permanently to that sheet. A steroid or SARM never enters, with or without a post-cycle mark, an ancillary mark, a control stack, or a stored context. A stack adds no item by itself. | Must |
| FR-008 | The harm-control page opens with the scene of its signals (005/AC-029.5), and the published collaterals come right after it, before the list. A collateral is shown for an item only when a stored record ties them: a stored context, public evidence or a path (FR-017), or an effect on the sheet of a supply. An effect published on the sheet of a peptide, supplement, steroid, or SARM stays on that sheet. A collateral without a stored mitigation is shown without an invented mitigation. The sheet of an item of this domain names its signals, links to them, and links to the other items of the same signal, of any type. | Must |
| FR-009 | Post-cycle therapy is stored as a record that names the cycle compounds it follows. The product does not invent that link. Until the record exists, the page shows the stored post-cycle mark and any later phase a published stack already stores. | Must |
| FR-010 | Serenoa repens is the scientific name of saw palmetto. It may be published as a supplement only when an accepted pharmacopoeia or a community fact supports the record. It is not published as a food. Its stored contexts are a cycle of DHT-based steroids, a prostate complaint, and women's control of virilization. Those contexts are stored records and place Serenoa on Controle de danos under DHT, with a link to its supplement sheet. Without the matching context, it does not appear in that context. | Must |
| FR-011 | Every food and every supplement stores a scientific name when a source states one. A plant or fungus uses the binomial. A mineral, vitamin, or chemical uses the published chemical name. A prepared food that is not one organism stores no scientific name for the dish. It stores the scientific name of each ingredient the source names. The product does not invent a name. A community source may support the fact. The public screen labels that source community and does not name it. A Chinese supplement, a classical-medicine item from another country, and a biohacker item store a stable identifier from the source used. An official Chinese Pharmacopoeia identifier is not required. Classical medicine from another country and a biohacker source follow the community rule: the fact is recorded, the public screen does not name the source, and no monograph is copied. | Must |
| FR-012 | The catalog may add items named by the Ayurvedic Pharmacopoeia of India, Part I, as supplements only, when the stored record has the name, the pharmacopoeia identifier, and the source. The catalog may add a Chinese item as a supplement only, when the stored record has the name, a stable identifier from the source used, and the source. An official Chinese Pharmacopoeia identifier is not required. Classical medicine from another country and a biohacker source follow the community rule already written: the fact is recorded, the public screen does not name the source, and no monograph is copied. The product stores those identifiers and does not copy the monograph. A new seed does not write those items as foods. A database that already holds the earlier dual import still excludes each of those items from the public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap, by the leftover food row's stored `sourceId` in `food_source_ids.source_id`. That `sourceId` is not the identifier stored on the supplement. A second seed leaves the supplement listed and does not restore the food row to those public surfaces. A visitor who opens the leftover food address does not receive a public food page. Diary meals already saved from an earlier food row stay. Diary search `/v1/app/nutrition/foods` omits that leftover row. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it. An ordinary nutrient row stays. A public food page does not link a Suplementos food to a catalog product. Logging that food keeps the product-id rule of 008/FR-010 and decision 0014, and the diary does not link the row to a compound. | Must |
| FR-013 | Public catalog, product, comparison, guide, calculator, and harm-control pages do not show the former fixed informational notice. No page turns a described dose range into a dose for the visitor. | Must |
| FR-014 | Attendance opens from a spec 021 professional account whose registration the operator checked, with access in force. No extra attendance credential is required. A member grant in force is still required. An operator may also start an attendance session for a customer identity check and for a test session. The screen carries real-time voice and video between those two parties. If the direct connection does not open, the call ends and the screen says so. The call does not use a relay. The published harm-control page opens without that screen. | Must |
| FR-015 | Attendance recording starts only after the professional and the patient have both consented. One consent is not enough. The recording is health data, sealed at rest. It stays while the patient account exists. The patient may delete it. The professional may not. Deleting the patient account removes it. The professional reads a patient record only after that patient releases it for the attendance. | Must |
| FR-016 | Controle de danos can be read from the compound in use. The visitor chooses a steroid or a SARM that a record or a source ties to a collateral, and the page shows only the collaterals of that compound and the items that act on them. | Must |
| FR-017 | A collateral is a stored record with a name, a summary, and, when a source supports it, what to do. Public evidence ties a product to a collateral as a cause, as a control, or as a limit (it does not reach that case, or it brings a risk there). Each piece of evidence stores its kind, whether it is about the compound or its class, one sentence, and the title and address of its public source. The public read leaves out evidence about a product that is not published. A path ties a collateral to the one it comes from, with its own source. An item that controls the cause is shown for the effect and says so, unless a limit leaves out the compound in use. The seed writes these records and no route edits them. | Must |
| FR-018 | A product sheet shows its sourced facts (such as formula, molar mass, approval, storage, plant family, and the count of indexed studies), each with its public source. A value without a public source is not stored. A traditional use is shown as traditional and not as proof. | Must |
| FR-019 | Nothing about a collateral or an item is decided in the code of the site. The point of a collateral on the body of a man and on the body of a woman, the organ it was measured on, and the system that shows that organ are stored records, measured on the anatomical atlas with the concepts of the Foundational Model of Anatomy. The Portuguese name of a published class, and whether it names a plant, are stored records too. Only a stored context or public evidence ties an item to a collateral; the text of its class never does. | Must |
| FR-022 | A collateral says where it acts on the body, in whom, and how. Each effect is a stored record: the place (FR-019), whether the source describes it in men, in women, or in both, what happens, how it happens, and the title and address of the public source. One collateral may act in many places, and differently in men and in women: DHT makes the scalp recede and the beard grow. Every stored collateral has at least one effect. The place of an effect has a point on the body of each sex the effect speaks about, so an effect in women points to the ovary or the uterus of the woman, and never to an organ of men. | Must |
| FR-023 | An effect that shows on the outside of the body says how it looks, as a stored value: the hairline recedes, the crown thins, coarse hair grows, or spots appear. Such an effect is shown on the body with skin (005/FR-036). An effect without that value is internal and stays on the anatomical model. The picture illustrates the effect, and the page says that it is an illustration. | Must |

### Acceptance criteria

- **AC-001.1** — Given the food list filtered to Grãos, when the visitor chooses Mais proteína, then every listed food is in Grãos and the title count equals that result.
- **AC-001.2** — Given the food list, when the page is shown, then the group strip has no horizontal scrollbar.
- **AC-001.3** — Given a published pharmacopoeia supplement, when the food list, a ranking, the search, the home count, the public food page, and the nutrition sitemap are read, then that item is absent from each, and the title count does not include it. An ordinary nutrient row remains listed. The exclusion uses the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not the pharmacopoeia `identifier` stored on the supplement, not the Suplementos category, and not the name.
- **AC-002.1** — Given a search, a group, or a diet is active, when the visitor opens a choice, then the number of each option equals the foods listed after choosing it, and an option without foods stays in its place and cannot be chosen.
- **AC-002.2** — Given the food list, when the visitor types part of a name, then foods with that name are suggested; choosing one puts it in focus in the opening, and sending the text alone lists the foods with that name or alias, with the other filters kept.
- **AC-002.3** — Given a search, a group, and a diet are active, when the visitor removes one label, then only that filter leaves; and when the visitor clears all of them, or clears them from an empty result, then every filter leaves and the order stays.
- **AC-002.4** — Given an old address with `dieta=iifym` or `dieta=jejum-intermitente`, when it opens, then the full list is shown and no diet appears as active.
- **AC-002.5** — Given the food list, when the visitor chooses a food of the opening, then the page stays the food list, the food is in focus with its 12 vitamins, its minerals, and its fiber, and a button opens its page; and when the visitor goes back, by the button or by the browser, then the list returns with the food still on the plate.
- **AC-002.6** — Given a group is chosen and a food is in focus, when the visitor chooses another food in the row, then that food takes the focus; the row holds only foods of the result, fills its width, and has no scrollbar.
- **AC-002.7** — Given a wide screen, then the opening lists ten foods a page; given a phone, then it lists five and nothing scrolls sideways; and in both the filters, the focus, and the way back work with the keyboard and pass WCAG 2.1 AA in the light and dark modes.
- **AC-002.8** — Given a food that the page did not open with, when it is chosen, then its vitamins and minerals are asked for once; a failed read says so and can be tried again; and the cards of the list come 24 at a time.
- **AC-002.9** — Given the seeded catalog, then Ovos is a group with the eggs, and milk to drink is listed in Leite e laticínios and in Bebidas.
- **AC-002.10** — Given the diet choice, when the visitor opens its information control, then each diet of the choice is explained with the text of the catalog; and given a failed read of that text, then the food list still opens and the page says that the diets could not be read.
- **AC-002.11** — Withdrawn on 2026-12-31 (XNU-571, decision 0089): picking a group, a diet, or an order needs JavaScript. A browser without scripts sees the generated list and a notice that says so.
- **AC-003.1** — Given no food with an accepted glycemic index, when the food list opens, then the low and high glycemic filters are absent. Given the launch switch on and no food whose glycemic index the card is allowed to show, when the food list opens, then those filters are absent.
- **AC-003.2** — Given the launch switch off and a food with an accepted glycemic index from a published table or a peer-reviewed study, when its card is shown, then the card shows that value and does not show a community label.
- **AC-003.3** — Given the launch switch off and a food whose accepted glycemic index is a community value, when its card is shown, then the card shows that value and the community label, and the source name is absent. The public response has no source key.
- **AC-003.4** — Given no operator-confirmed glycemic index, and a published table and a community source that declare different glycemic values for the same food and the same preparation, when the food is stored, then the published-table value is kept. Given no operator-confirmed glycemic index, and a published table and a peer-reviewed study that declare different glycemic values for the same food and the same preparation, when the food is stored, then the published-table value is kept.
- **AC-003.5** — Given no operator-confirmed glycemic index, a community source that declares a glycemic index for a food and a preparation, and neither a published table nor a peer-reviewed study that declares that food and that preparation, when the food is stored, then the community value is kept. Given a source that declares a different preparation, when the food is stored, then that value is not used. Given an operator-confirmed glycemic index, when a community source declares a different glycemic value for the same food and the same preparation, then the confirmed value stays, as AC-003.14 requires.
- **AC-003.6** — Given the glycemic filters, when the cutoff is read, then it is the stored WHO cutoff. A community source does not create a new cutoff.
- **AC-003.7** — Given no operator-confirmed glycemic index, a peer-reviewed study and a community source that declare different glycemic values for the same food and the same preparation, and no published table that declares that food and that preparation, when the food is stored, then the peer-reviewed value is kept and the community label is absent.
- **AC-003.8** — Given no operator-confirmed glycemic index and two published tables that declare different glycemic values for the same food and the same preparation, when the food is stored, then the more recent publication is kept. Given no operator-confirmed glycemic index and two published tables whose publication dates cannot be compared, when the food is stored, then the field stays empty until an operator confirms one value.
- **AC-003.9** — Given no operator-confirmed glycemic index, two peer-reviewed studies that declare different glycemic values for the same food and the same preparation, and no published table that declares that food and that preparation, when the food is stored, then the more recent study is kept. Given no operator-confirmed glycemic index and two peer-reviewed studies whose publication dates cannot be compared, when the food is stored, then the field stays empty until an operator confirms one value.
- **AC-003.10** — Given the launch switch on and a community glycemic index that an operator has not confirmed, when the food card is shown, then that glycemic index is omitted. Given the launch switch on and a community glycemic index that an operator confirmed, when the food card is shown, then the confirmed value and the community label are shown, and the source name is absent.
- **AC-003.11** — Given no operator-confirmed glycemic index, two community sources that declare different glycemic values for the same food and the same preparation, and neither a published table nor a peer-reviewed study that declares that food and that preparation, when the food is stored, then the more recent community publication is kept. Given no operator-confirmed glycemic index and two community sources whose publication dates cannot be compared, when the food is stored, then the field stays empty until an operator confirms one value.
- **AC-003.12** — Given the launch switch on and a food whose only glycemic index is an unconfirmed community value, when Baixo índice glicêmico or Alto índice glicêmico is applied, then that food is absent from the result. Given the launch switch on and a food whose community glycemic index an operator confirmed, when the matching glycemic filter is applied, then that food may appear, and the card shows the confirmed value.
- **AC-003.13** — Given the launch switch on and a published-table or peer-reviewed glycemic index that an operator has not confirmed, when the food card is shown, then that glycemic index is omitted. Given the launch switch on and a published-table or peer-reviewed glycemic index that an operator confirmed, when the food card is shown, then the confirmed value is shown and the community label is absent. Given the launch switch on and a food whose only glycemic index is an unconfirmed published-table or peer-reviewed value, when Baixo índice glicêmico or Alto índice glicêmico is applied, then that food is absent from the result. Given the launch switch on and a food whose published-table or peer-reviewed glycemic index an operator confirmed, when the matching glycemic filter is applied, then that food may appear, and the card shows the confirmed value.
- **AC-003.14** — Given an operator-confirmed glycemic index, when a later source declares a different glycemic value for the same food and the same preparation, then the working value stays the confirmed number, the confirmation stays on that number, and the source rank of that confirmed index stays. The later source does not replace the confirmed value, does not leave the confirmation on a number the operator never accepted, and does not attach a different source rank to that number. A confirmed community value keeps the community label. A confirmed published-table or peer-reviewed value keeps the community label absent.
- **AC-004.1** — Given a food reviewed as fitting a diet, when its card and its page are shown, then both show that diet mark. Given that same food, when the public food list cannot be read, then its page still shows that diet mark.
- **AC-004.2** — Given the reviewed data, then every food the public list seeds has a row; no food fits a diet whose stored limits leave it out; and every food of a published recipe fits the diets of that recipe.
- **AC-004.3** — Given a food without a review, when its card and its page are shown, then they say it has no diet classification, and no diet filter lists it.
- **AC-005.1** — Given a 1280×800 window, when a public list opens, then the hero fits below the header without scrolling the page.
- **AC-006.1** — Given the public site, when the menu is read, then it says Controle de danos and does not say Insumos.
- **AC-006.2** — Given the former supplies address, when it is opened, then the visitor lands on the harm-control address.
- **AC-007.1** — Given a published supply, a published peptide and a published supplement with a stored context, and a published steroid with the post-cycle mark and a stored context, when Controle de danos opens, then the first three are listed with their kinds and the steroid is absent.
- **AC-007.2** — Given a stack that is not marked as a control stack, when Controle de danos opens, then that stack adds no item by itself.
- **AC-007.3** — Given a peptide or a supplement on Controle de danos, when the visitor opens it there, then its own sheet opens in Peptídeos or Suplementos; and given a peptide or supplement without a stored context, then it is absent from Controle de danos.
- **AC-007.4** — Given the harm-control address of an item that is a peptide or a supplement, when it is opened, then the visitor lands permanently on its own sheet.
- **AC-008.1** — Given a stored context without a mitigation, when the harm-control page shows its collateral, then no mitigation sentence is invented.
- **AC-008.2** — Given a published collateral of a steroid, when Controle de danos opens, then that collateral is absent from that list and remains on the steroid sheet.
- **AC-008.3** — Given a search, a filter, or a signal on Controle de danos, when the page shows its result, then the published collaterals are those of the items in that result; and given none in that result, then the page shows no collateral section and invents none.
- **AC-008.4** — Given the sheet of a supply, peptide, or supplement of this domain, when it is shown, then it names each of its signals with a link to that signal and to other items of it, whatever their type.
- **AC-008.5** — Given Controle de danos without a chosen collateral, when it is read, then each collateral has one row with its items by name and kind and who causes it, and no count of zero is shown.
- **AC-009.1** — Given no stored post-cycle therapy record, when the page opens, then it does not invent which therapy follows which cycle.
- **AC-010.1** — Given the saw palmetto record, when it is published, then its scientific name is Serenoa repens.
- **AC-010.2** — Given the saw palmetto record, when the public food list opens, then Serenoa is absent from that list. When the supplement list opens, then Serenoa may appear there. When the DHT signal of Controle de danos opens, then Serenoa is there as Planta and links to its supplement sheet.
- **AC-011.1** — Given a community fact, when the public page shows it, then the label is community and the source name is absent.
- **AC-011.2** — Given a prepared food that is not one organism, when its page is read, then the dish has no invented scientific name, and each ingredient name appears only when a source stated it.
- **AC-011.3** — Given a Chinese supplement stored with a name, a stable identifier from the source used, and the source, when the supplement list opens, then that item is present, and an official Chinese Pharmacopoeia identifier is not required.
- **AC-011.4** — Given a classical-medicine item from another country, or a biohacker item, when the public page shows the fact, then the fact is present, the label is community, the source name is absent, and no monograph text is copied.
- **AC-012.1** — Given a food in Suplementos, when its public page is read, then it does not link to a catalog product.
- **AC-012.2** — Given a published pharmacopoeia item, or a Chinese supplement stored with a name, a stable identifier from the source used, and the source, when the public food list opens, then that item is absent, and when the supplement list opens, then that item is present.
- **AC-012.3** — Given a database that already holds the earlier dual import of a pharmacopoeia item as food and as supplement, when the amended seed runs, then that item is absent from the public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap, the supplement remains listed, a visitor who opens the leftover food address does not receive a public food page, a meal already saved from the earlier food row still opens, diary search `/v1/app/nutrition/foods` omits that leftover row, a new log of that leftover row is refused, a copy of that saved meal skips the leftover row and names it, and an ordinary nutrient row remains. The match uses the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not the supplement pharmacopoeia `identifier`. When the seed runs a second time, then the supplement is still listed and the food row stays off those public surfaces.
- **AC-013.1** — Given a public catalog page, when it is shown, then the former fixed informational notice is absent.
- **AC-014.1** — Given the harm-control page, when a visitor opens it, then the page is readable without starting attendance.
- ~~**AC-014.2**~~ — Retired on 2026-12-21. The extra operator attendance grant is not required.
- **AC-014.3** — Given an attendance whose direct connection does not open, when the screen reports the failure, then the call has ended and no relay is used.
- **AC-014.4** — Given a spec 021 professional account whose registration the operator has not checked, when that account opens attendance, then attendance is refused.
- **AC-014.5** — Given a signed-in operator and a customer account, when the operator starts an identity-check session, then that customer can open the attendance.
- **AC-014.6** — Given a signed-in operator and a customer account, when the operator starts a test session, then that customer can open the attendance.
- **AC-015.1** — Given an attendance where only one party has consented, when recording is requested, then recording does not start.
- **AC-015.2** — Given a stored recording, when the patient deletes it, then it is gone; when the professional asks to delete it, then it remains.
- **AC-016.1** — Given a compound with records, when a visitor chooses it, then the page shows only its collaterals and the address keeps it.
- **AC-016.2** — Given a compound without a record or a source, when the choices are shown, then it is not offered, and an address that names it shows the whole domain.
- **AC-016.3** — Given the sheet of a compound with records, when a visitor opens one of its collaterals, then Controle de danos opens with both chosen.
- **AC-017.1** — Given evidence that a compound causes a collateral, when the collateral is read, then the compound, the sentence, the kind of source, and its link are shown on the page and on the sheet of the compound.
- **AC-017.2** — Given a collateral that no item controls, when it is read, then the page says so and invents no item.
- **AC-017.3** — Given saw palmetto stored as a control of DHT and a path from DHT to virilization, when virilization is read, then saw palmetto is shown as acting on DHT with a link to its supplement sheet; and given Primobolan in use, which a source states is not reached by that path, then it is not shown for it.
- **AC-017.4** — Given evidence about a product that is not published, when the public reads the collaterals, then that evidence is not in the answer.
- **AC-017.5** — Given stored collaterals that cannot be read, when Controle de danos is asked for, then the page fails and never says that no collateral is stored, and the home page shows no count of it.
- **AC-018.1** — Given a product with sourced facts, when its sheet is shown, then each fact is shown with a link to its source.
- **AC-019.1** — Given the stored collaterals, when harm control is read, then each one has its own point on the body, measured over a named part of the atlas.
- **AC-019.2** — Given the committed catalog, when an item of harm control is read, then its class and its kind come from the stored classes, and a class without a stored name shows as it was published.
- **AC-019.3** — Given a supply without a context and without evidence, when it is read, then it says that no collateral is stored, and its class gives it none.
- **AC-022.1** — Given a collateral with effects in many places, when it is chosen, then every place in view is a point on the body joined by a line to what happens there.
- **AC-022.2** — Given effects that differ between men and women, when the visitor changes the sex, then the places and what happens in them follow; and given a collateral described in one sex only, then the page says so and offers no choice.
- **AC-022.3** — Given an effect, when the visitor puts it in focus, by pointer or by key, then the body turns to it, its system is seen, and the page says how it happens, with a link to the source.
- **AC-022.4** — Given the committed places and effects, when they are loaded, then every effect has a point on the body of each sex it speaks about, and a file that breaks this is refused.
- **AC-023.1** — Given an effect with a look, when it is in focus, then the body with skin shows it, in the sex chosen; and given an effect without one, then the anatomical model shows it.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Health records of a member, including attendance recordings, stay sealed at rest and are not readable by another member. | Access test |
| NFR-002 | The public harm-control page remains readable if attendance is unavailable. | Page test |
| NFR-003 | Public text names no community source and copies no monograph. | Text test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Controle de danos | Public name of the harm-control domain: what is used to control a collateral, of any type except steroid and SARM. |
| Post-cycle mark | Stored flag that the catalog already calls the post-cycle flag |
| Ancillary mark | Stored flag that the catalog already calls the ancillary flag |
| Control stack | A published stack the operator marked as a harm-control stack |
| Context | Stored record that ties an item to a collateral, with cycle compounds, complaint, or sex when stated. A seeded one keeps its source, which the public read never returns. |
| Signal | Group of the domain: the class of a supply, or the collateral of a stored context |
| Scientific name | Binomial or published chemical name, with its source |
| Community fact | A fact supported by a community source, labeled community, source unnamed |
| Accepted glycemic index | A glycemic index from a published table, a peer-reviewed study, or a community source, for the same food and the same preparation |
| Stable source identifier | An identifier from the source used for a Chinese, classical-medicine, or biohacker supplement. It is not required to be an official Chinese Pharmacopoeia identifier |
| Attendance | Optional real-time voice and video between one professional and one patient |

## 9. Health data and privacy

- **Data involved:** member collateral records, attendance consent, and attendance recordings.
- **Who can see it:** the member; the professional only after that member releases the record for that attendance; the operator who started an identity-check or test session, for that session; the operator otherwise only through the existing audited path.
- **Retention and deletion:** the recording stays while the patient account exists. The patient may delete it. The professional may not. Deleting the patient account removes it.
- Published catalog facts are not personal health data. A member collateral record is.

## 10. Edge cases and errors

- A food with no accepted glycemic index stays out of the glycemic filters and shows no invented value.
- After launch, a food whose glycemic index the card is not allowed to show stays out of the glycemic filters.
- A glycemic value for a different preparation is not used. A community value does not replace a published-table value or a peer-reviewed value for the same food and the same preparation. A peer-reviewed value does not replace a published-table value.
- Two published tables, two peer-reviewed studies, or two community sources that disagree keep the more recent publication. When those dates cannot be compared, the field stays empty until an operator confirms one value. That hold is not filled by a later source.
- A glycemic index an operator has confirmed stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. The source rank of that confirmed index stays with the number.
- After launch, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted from the card and does not place the food in the glycemic filters. A confirmed published-table or peer-reviewed value is shown without a community label and may place the food in those filters. A confirmed community glycemic index is shown with the community label and may place the food in those filters.
- A Chinese supplement without an official Chinese Pharmacopoeia identifier may still enter when it has a name, a stable identifier from the source used, and the source.
- A classical-medicine item from another country, or a biohacker item, follows the community rule: the fact is recorded, the public screen does not name the source, and no monograph is copied.
- A diet with no published recipe membership shows no diet mark.
- An unmarked stack does not enlarge the harm-control list.
- A marked steroid or SARM stays off Controle de danos even with a stored context.
- A stored context of an unpublished item shows nothing.
- A pharmacopoeia item stays off the public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap, and stays on the supplement list. An upgraded database that already stored the earlier food row follows the same exclusion by the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not by the pharmacopoeia `identifier` stored on the supplement.
- Filtering the whole Suplementos category, or matching a pharmacopoeia item by name, is not the exclusion rule.
- A meal already saved from an earlier pharmacopoeia food row still opens. An ordinary nutrient row stays.
- Recording stays off when either party refuses or has not answered.
- If the two parties cannot connect, the call ends. The screen says the direct connection did not open. The call does not use a relay.
- A prepared food that is not one organism shows no scientific name for the dish. An ingredient name appears only when a source stated it.
- No published stack is a control stack until the operator marks it. This spec names no stack.

## 11. Open questions

None. On 2026-12-21 the owner answered the five questions and approved this spec. On 2026-12-24 the owner required exclusive public lists and approved that amendment. On 2026-12-25 the owner asked for this amendment. The defaults that close it are: a published table wins over a peer-reviewed study and over a community source; a peer-reviewed study wins over a community source; a community value enters only when no operator has confirmed that glycemic index and neither a published table nor a peer-reviewed study declares that food and that preparation; two published tables, two peer-reviewed studies, or two community sources keep the more recent publication, and an incomparable date leaves a hold that a later source does not fill until an operator confirms one value; a glycemic index an operator has confirmed stays the working value, a later source does not replace it and does not leave that confirmation on a number the operator never accepted, and that index's source rank stays with the number; a compiled glycemic-index table is a published table and a single experimental paper is a peer-reviewed study; the card and the glycemic filters follow the launch switch of 008/FR-014, and after launch the filters use only a value the card is allowed to show; the WHO cutoff stays; the public response has no source key; the copyright page stays out. The owner approved this amendment on 2026-12-25.

- Attendance keeps spec 021: council, region, registration checked by the operator, and access in force. No extra credential. Operators may also start an attendance session for a customer identity check and for a test session.
- A failed direct connection ends the call. No relay.
- The recording stays while the patient account exists. The patient may delete it. The professional may not. Deleting the account removes it.
- A prepared food stores the scientific names of the ingredients a source names, and no name for the dish.
- No stack is a control stack until the operator marks it. The spec names no stack.
- Pharmacopoeia items are supplements only. The public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap omit them by the leftover food row's stored `sourceId` in `food_source_ids.source_id`, including on a database that already holds the earlier dual import. Diary search `/v1/app/nutrition/foods` omits that leftover row. The leftover row stays only so a saved meal opens. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it.
- Reversed later on 2026-12-24 by the owner: harm control uses drugs, peptides, herbs, plants, and supplements, each linked to its own sheet. Steroid and SARM stay out.
- Serenoa is not published as a food.
- A glycemic index may come from a published table, a peer-reviewed study, or a community source, always for the same food and the same preparation. A community value is shown with the community label. A published table wins over a peer-reviewed study and over a community source. A peer-reviewed study wins over a community source. A community value enters only when no operator has confirmed that glycemic index and neither a published table nor a peer-reviewed study declares that food and that preparation. Two sources of the same rank, including two community sources, keep the more recent publication. An incomparable date leaves a hold that a later source does not fill until an operator confirms one value. The card and the glycemic filters follow the launch switch of 008/FR-014. After launch, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted from the card and does not place the food in those filters. A confirmed published-table or peer-reviewed value is shown without a community label. A confirmed community value is shown with the community label. A glycemic index an operator has confirmed stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. The source rank of that confirmed index stays with the number. The WHO cutoff stays. The public response has no source key.
- FR-011 and FR-012 no longer require an official Chinese Pharmacopoeia identifier. A Chinese item enters as a supplement with a name, a stable identifier from the source used, and the source. Classical medicine from another country and a biohacker source follow the community rule.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-19 | Created from the owner requests of the same day | Grok for Eduardo Almeida |
| 2026-12-19 | Renumbered from 021 after spec 021 landed as professional access | Grok for Eduardo Almeida |
| 2026-12-20 | Attendance can open from a spec 021 professional account and a grant in force | Grok for Eduardo Almeida |
| 2026-12-20 | The WHO Eastern Mediterranean cutoff is stored. A food with no confirmed nutrient opens and is not listed. The operator can mark a control stack and store a harm-control context. Attendance opens only from a spec 021 professional account. The patient releases a record for that attendance. | Grok for Eduardo Almeida |
| 2026-12-21 | The owner closed section 11: attendance also needs an operator grant; a failed direct call ends with no relay; the patient may delete a recording kept while the account exists; a prepared food names ingredients only from a source; no stack is a control stack until the operator marks it. Status stays In Review until the owner approves. | Grok for Eduardo Almeida |
| 2026-12-21 | The owner approved the spec. Attendance keeps spec 021 with no extra credential. Operators may start a customer identity-check session and a test session. AC-014.2 is retired. | Grok for Eduardo Almeida |
| 2026-12-21 | Implementation matches the approved spec. Status Done. | Grok for Eduardo Almeida |
| 2026-12-22 | Spec 025 owns the personal prescription suggestion. A cited range stays visible beside a suggested dose. | Grok Build for Eduardo Almeida |
| 2026-12-22 | AC-002.2: each shown remaining-strip name is fully readable, and a cut with more than six foods pages with previous and next. Status stays Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Amendment for exclusive public lists (XNU-312): pharmacopoeia items are supplements only; the public food list omits them; Controle de danos lists only supplies; peptide, steroid, and SARM stay on their own lists; AC-007.1 no longer requires a marked steroid on that list; FR-010 no longer publishes Serenoa as food. Status In Review until the owner approves. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 302: exclusion uses the stored source identifier on list, rankings, search, title count, and home count, including an upgraded database and a second seed. Diary history and ordinary nutrient rows stay. Public food pages keep the no-link rule. Logging keeps decision 0014. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Bugbot on pull request 302: exclusion uses the food row's stored source id, not the supplement pharmacopoeia identifier. The public food page and the nutrition sitemap omit the leftover row. Diary logging still does not link a Suplementos row to a compound. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-24 | The owner approved the exclusive-list amendment. Exclusion names the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not the supplement pharmacopoeia `identifier`. Status Approved. Product implementation has not started. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Amendment (XNU-329): FR-008 states that the scene of 005/AC-029.5 opens the page and the published collaterals follow it; AC-008.3. The owner approved the implementation plan on 2026-12-24. | Claude Code for Eduardo Almeida |
| 2026-12-24 | The owner replaced the supplies-only rule (XNU-329): "substances of different types can be used as harm control: drugs, peptides, herbs, plants in general, supplements", each with a link to its own sheet. FR-007, FR-008, FR-010, AC-007.1, AC-007.3, AC-008.3, AC-010.2 changed; AC-007.4 and AC-008.4 added. The items the catalog had stored as supplies and that are peptides or supplements take their real type, and the contexts of FR-010 and of the stored source notes are seeded with their source. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Amendment (XNU-329): FR-016 to FR-018 with their criteria, AC-008.5, and AC-008.1 clarified. On 2026-12-24 the owner asked for a list by collateral, for the data model and the sources to grow where needed, for DHT and virilization to be related, for post-cycle compounds and drugs with several uses, for the domains to answer each other, and for the gaps of the seed to be filled from public sources only (decision 0052). | Claude Code for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: diary search `/v1/app/nutrition/foods` omits a leftover pharmacopoeia food row. That row stays only so a saved meal opens. A new log of that row is refused. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: product implementation of the exclusive-list rules is on that pull request. Status stays Approved until merge. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: a copy of a saved leftover pharmacopoeia meal skips that leftover row and names it. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Review of pull request 305: a copy that still cannot log a remaining row skips that row and names it. Status stays Approved. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Pull request 305 merged to `dev` at `433585d2`. Tasks T-001 through T-020 are checked. Status Done. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Amendment for more glycemic-index and pharmacopeia sources, including community sources (XNU-348): FR-003 accepts a published table, a peer-reviewed study, or a community source for the same food and the same preparation; a community value is shown with the community label; FR-011 and FR-012 no longer require an official Chinese Pharmacopoeia identifier. Status In Review until the owner approves. Product implementation has not started. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Review of pull request 315: FR-003 ranks a published table, then a peer-reviewed study, then a community source. A community value enters only when neither higher rank declares that food and that preparation. Two sources of the same rank keep the more recent publication. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Re-review of pull request 315: FR-003 follows the launch switch of 008/FR-014. Two community sources that disagree keep the more recent publication. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: after launch, the glycemic filters use only a value the card is allowed to show. An unconfirmed community glycemic index does not place the food in those filters. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: AC-003.2 is the switch-off card for a published-table or peer-reviewed glycemic index. AC-003.13 is the switch-on card and filters. After launch, an unconfirmed published or peer-reviewed value is omitted and does not place the food in those filters. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: a confirmed glycemic index stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. AC-003.14 covers that case. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: AC-003.5 applies only when no operator has confirmed the glycemic index. A confirmed index keeps its source rank. An incomparable same-rank date leaves a hold that a later source does not fill. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | The owner approved the 2026-12-25 amendment. Status Approved. Product implementation has not started. | Cursor for Eduardo Almeida |
| 2026-12-25 | Independent re-review of pull request 315: pull request 305 merged to `dev` at `433585d2`. The exclusive-list implementation sentence now records that merge. Status stays Approved. The 2026-12-25 amendment stays Approved. | Cursor for Eduardo Almeida |
| 2026-12-25 | XNU-358 implements the approved amendment. Preserve earlier deliveries and require new acceptance evidence before closure. | Codex |
| 2026-12-25 | Amendment (XNU-329): FR-019 with AC-019.1 to AC-019.3. The owner asked on 2026-12-25 that no value or calculation of harm control be hard-coded and that everything come from the database. Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-329): FR-022 with AC-022.1 to AC-022.3; FR-019 and AC-019.1 lose the opening of the skin. The owner asked on 2026-12-25 that the page show how and where a collateral affects the body, in men and in women, with DHT as the example. Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-329): FR-023 with AC-023.1, AC-022.4; FR-019 and FR-022 store a point for each sex. The owner asked on 2026-12-25 for female and male anatomy and for outer collaterals on a realistic skin. Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-25 | FR-007 and FR-010 (XNU-329), clarified: a run of the seed makes the sourced contexts equal to the committed file. A corrected source replaces the old one, a removed context leaves the public read, and a context an operator stored stays as it is. From the review of pull request 325. | Claude Code for Eduardo Almeida |
| 2026-12-25 | FR-017 with AC-017.4 and AC-017.5 (XNU-329). The author's own review of pull request 325, asked by the owner on 2026-12-25, found that evidence of an unpublished product stayed readable and that a failed read looked like missing records. | Claude Code for Eduardo Almeida |
| 2026-12-26 | Amendment (XNU-445, XNU-396): FR-002 and FR-004 with AC-002.1 to AC-002.11 and AC-004.1 to AC-004.3. The owner rated the opening 30 of 100, asked for numbers that match the click, and asked for every food without a diet to be analysed and stored. The owner refused a first version that replaced the opening, because it lost its functions, and then directed this one step by step: focus with the camera, suggestions, ten foods a page, vitamins and minerals against the daily need, and one place to navigate. The owner approved the result on 2026-12-26. Status stays Implementing. | Claude Code for Eduardo Almeida |
| 2026-12-27 | Amendment (XNU-448): FR-002 and AC-002.10. A failed read of the diet notes keeps the food list and says that the diets could not be read. Status stays Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Amendment (XNU-448): FR-004 and AC-004.1. The food page reads the stored diet review, so the mark stays when the public food list cannot be read. A write of reviewed diets updates only the foods it names. Status stays Implementing. | Grok Build for Eduardo Almeida |

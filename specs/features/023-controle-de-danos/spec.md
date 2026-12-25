# Spec 023: Food explorer, harm control, and professional attendance

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-25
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
> Controle de danos lists only supplies. Peptide, steroid, and SARM stay on their own
> lists. The owner approved this amendment on 2026-12-24. Product implementation
> of the new rules landed in pull request 305, merged to `dev` at `433585d2`.
> Pull request 317 closed the prior scope.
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
| FR-001 | The food list shows no scrollbar. Group, diet, sort, and view are controls. When a group is selected, the list and the rankings Mais proteína, Mais carboidrato, Mais gordura, and Menos kcal contain only foods of that group. The title counts the current result. The list, the rankings, the search, the title count, the home food count, the public food page, and the nutrition sitemap contain shared foods only. A pharmacopoeia item is excluded by the leftover food row's stored `sourceId` from the earlier food import, kept in `food_source_ids.source_id`. That key is not the pharmacopoeia `identifier` stored on the supplement. The exclusion does not drop the whole Suplementos category and does not match by name. An ordinary nutrient row in Suplementos stays. | Must |
| FR-002 | Group and diet are two searchable controls. A remaining strip pages with previous and next controls. | Must |
| FR-003 | The food list offers Baixo índice glicêmico and Alto índice glicêmico only when at least one listed food has an accepted glycemic index and a cutoff taken from a regulatory body or from WHO. The cutoff stays the WHO cutoff already stored. A community source does not create a new cutoff. An accepted glycemic index is a value from a published table, a peer-reviewed study, or a community source, always for the same food and the same preparation. A different preparation does not match. A compiled glycemic-index table, including one published in a journal, is a published table. A single experimental paper is a peer-reviewed study. Precedence is a published table, then a peer-reviewed study, then a community source. When a published table and another source disagree, the published-table value is kept. When a peer-reviewed study and a community source disagree and no published table declares that food and that preparation, the peer-reviewed value is kept. A community value enters only when no operator has confirmed that glycemic index and neither a published table nor a peer-reviewed study declares that food and that preparation. When two published tables disagree, the more recent publication is kept. When two peer-reviewed studies disagree and no published table declares that food and that preparation, the more recent study is kept. When two community sources disagree and neither a published table nor a peer-reviewed study declares that food and that preparation, the more recent community publication is kept. When the publication dates of two disagreeing sources of the same rank cannot be compared, the field stays empty until an operator confirms one value. The product does not invent a value to break that tie. A glycemic index an operator has confirmed stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. The source rank of that confirmed index stays with the number, so a confirmed community value keeps the community label and a confirmed published-table or peer-reviewed value keeps the community label absent. The precedence and same-rank rules above apply only when no operator has confirmed that glycemic index. When the publication dates of two disagreeing sources of the same rank cannot be compared, the empty field is a hold: a later source does not fill it under the precedence or same-rank rules, and the field stays empty until an operator confirms one value. A food without an accepted value is left out of those filters. The card and those filters follow the launch switch of 008/FR-014. While the switch is off, the card shows the accepted value, and a community value is shown with the community label and does not name the source. When the switch is on, the card shows only a glycemic index an operator confirmed, and the filters use only a glycemic index the card is allowed to show. An unconfirmed published-table, peer-reviewed, or community glycemic index is omitted from the card and does not place the food in those filters. A confirmed published-table or peer-reviewed value is shown without a community label and may place the food in those filters. A confirmed community value is shown with the community label and may place the food in those filters. The public response has no source key. The product does not invent a value or a cutoff. | Must |
| FR-004 | A food card shows one illustrated mark for each diet whose published recipe includes that food. Intermittent fasting and flexible dieting do not remove foods. If the marks do not fit, a control opens the list. The card shows no scrollbar. | Must |
| FR-005 | On a window of at least 1280×800, the hero of every public page, including a list, fits below the site header without scrolling the page. The desktop header stays on one row. | Must |
| FR-006 | The public name of the former supplies domain is Controle de danos in the menu, search, guide, home, list, and item page. The former address redirects permanently to the new address. | Must |
| FR-007 | The harm-control list includes every published supply and no other product type. Peptide, steroid, and SARM stay on their own lists and on their own sheets. A post-cycle mark, an ancillary mark, membership in a control stack, or a stored context of cycle compounds, complaint, or sex does not add a peptide, steroid, or SARM to Controle de danos. A stack that is not marked as a control stack adds no item. | Must |
| FR-008 | The harm-control page opens on published collaterals of supplies. A supply appears for a collateral only when a stored record ties that supply to that collateral and to the stored context. A collateral of a peptide, steroid, or SARM stays on that type's sheet. A collateral without a stored mitigation is shown without an invented mitigation. | Must |
| FR-009 | Post-cycle therapy is stored as a record that names the cycle compounds it follows. The product does not invent that link. Until the record exists, the page shows the stored post-cycle mark and any later phase a published stack already stores. | Must |
| FR-010 | Serenoa repens is the scientific name of saw palmetto. It may be published as a supplement only when an accepted pharmacopoeia or a community fact supports the record. It is not published as a food. Its stored contexts are a cycle of DHT-based steroids, a prostate complaint, and women's control of virilization. Those contexts stay on the supplement record. They do not place Serenoa on Controle de danos, because that list holds only supplies. Without the matching context, it does not appear in that context. | Must |
| FR-011 | Every food and every supplement stores a scientific name when a source states one. A plant or fungus uses the binomial. A mineral, vitamin, or chemical uses the published chemical name. A prepared food that is not one organism stores no scientific name for the dish. It stores the scientific name of each ingredient the source names. The product does not invent a name. A community source may support the fact. The public screen labels that source community and does not name it. A Chinese supplement, a classical-medicine item from another country, and a biohacker item store a stable identifier from the source used. An official Chinese Pharmacopoeia identifier is not required. Classical medicine from another country and a biohacker source follow the community rule: the fact is recorded, the public screen does not name the source, and no monograph is copied. | Must |
| FR-012 | The catalog may add items named by the Ayurvedic Pharmacopoeia of India, Part I, as supplements only, when the stored record has the name, the pharmacopoeia identifier, and the source. The catalog may add a Chinese item as a supplement only, when the stored record has the name, a stable identifier from the source used, and the source. An official Chinese Pharmacopoeia identifier is not required. Classical medicine from another country and a biohacker source follow the community rule already written: the fact is recorded, the public screen does not name the source, and no monograph is copied. The product stores those identifiers and does not copy the monograph. A new seed does not write those items as foods. A database that already holds the earlier dual import still excludes each of those items from the public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap, by the leftover food row's stored `sourceId` in `food_source_ids.source_id`. That `sourceId` is not the identifier stored on the supplement. A second seed leaves the supplement listed and does not restore the food row to those public surfaces. A visitor who opens the leftover food address does not receive a public food page. Diary meals already saved from an earlier food row stay. Diary search `/v1/app/nutrition/foods` omits that leftover row. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it. An ordinary nutrient row stays. A public food page does not link a Suplementos food to a catalog product. Logging that food keeps the product-id rule of 008/FR-010 and decision 0014, and the diary does not link the row to a compound. | Must |
| FR-013 | Public catalog, product, comparison, guide, calculator, and harm-control pages do not show the former fixed informational notice. No page turns a described dose range into a dose for the visitor. | Must |
| FR-014 | Attendance opens from a spec 021 professional account whose registration the operator checked, with access in force. No extra attendance credential is required. A member grant in force is still required. An operator may also start an attendance session for a customer identity check and for a test session. The screen carries real-time voice and video between those two parties. If the direct connection does not open, the call ends and the screen says so. The call does not use a relay. The published harm-control page opens without that screen. | Must |
| FR-015 | Attendance recording starts only after the professional and the patient have both consented. One consent is not enough. The recording is health data, sealed at rest. It stays while the patient account exists. The patient may delete it. The professional may not. Deleting the patient account removes it. The professional reads a patient record only after that patient releases it for the attendance. | Must |

### Acceptance criteria

- **AC-001.1** — Given the food list filtered to Grãos, when the visitor chooses Mais proteína, then every listed food is in Grãos and the title count equals that result.
- **AC-001.2** — Given the food list, when the page is shown, then the group strip has no horizontal scrollbar.
- **AC-001.3** — Given a published pharmacopoeia supplement, when the food list, a ranking, the search, the home count, the public food page, and the nutrition sitemap are read, then that item is absent from each, and the title count does not include it. An ordinary nutrient row remains listed. The exclusion uses the leftover food row's stored `sourceId` in `food_source_ids.source_id`, not the pharmacopoeia `identifier` stored on the supplement, not the Suplementos category, and not the name.
- **AC-002.1** — Given many groups, when the visitor types in the group control, then only matching groups remain.
- **AC-002.2** — Given a food cut with more than six foods, when the remaining strip is shown, then each shown name is fully readable, the strip has no scrollbar, and previous and next page the remaining foods.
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
- **AC-004.1** — Given a food included in a published diet recipe, when its card is shown, then the card shows that diet mark.
- **AC-005.1** — Given a 1280×800 window, when a public list opens, then the hero fits below the header without scrolling the page.
- **AC-006.1** — Given the public site, when the menu is read, then it says Controle de danos and does not say Insumos.
- **AC-006.2** — Given the former supplies address, when it is opened, then the visitor lands on the harm-control address.
- **AC-007.1** — Given a published supply and a published steroid with the post-cycle mark, when Controle de danos opens, then the supply is listed and that steroid is absent.
- **AC-007.2** — Given a stack that is not marked as a control stack, when Controle de danos opens, then that stack adds no item by itself.
- **AC-007.3** — Given a published peptide, a published steroid, and a published SARM, when their own lists open, then each item is on its own list, and none of them is on Controle de danos.
- **AC-008.1** — Given a published collateral without a stored mitigation, when the harm-control page shows it, then no mitigation sentence is invented.
- **AC-008.2** — Given a published collateral of a steroid, when Controle de danos opens, then that collateral is absent from that list and remains on the steroid sheet.
- **AC-009.1** — Given no stored post-cycle therapy record, when the page opens, then it does not invent which therapy follows which cycle.
- **AC-010.1** — Given the saw palmetto record, when it is published, then its scientific name is Serenoa repens.
- **AC-010.2** — Given the saw palmetto record, when the public food list opens, then Serenoa is absent from that list. When the supplement list opens, then Serenoa may appear there.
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

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Health records of a member, including attendance recordings, stay sealed at rest and are not readable by another member. | Access test |
| NFR-002 | The public harm-control page remains readable if attendance is unavailable. | Page test |
| NFR-003 | Public text names no community source and copies no monograph. | Text test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Controle de danos | Public name of the harm-control domain. The list holds published supplies only. |
| Post-cycle mark | Stored flag that the catalog already calls the post-cycle flag |
| Ancillary mark | Stored flag that the catalog already calls the ancillary flag |
| Control stack | A published stack the operator marked as a harm-control stack |
| Context | Stored cycle compounds, complaint, or sex that decides whether an item appears |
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
- A marked steroid, peptide, or SARM stays off Controle de danos and stays on its own list.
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
- Controle de danos lists only supplies. Peptide, steroid, and SARM stay on their own lists.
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

# Spec 022: Cycle estimate workbench

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-22
- **Related:** [001 — MVP domain](../001-mvp-domain/spec.md) FR-050, [006 — seed and catalog import](../006-seed-and-catalog-import/spec.md) FR-005 and FR-024, [0007 — domain extension](../../decisions/0007-x-coach-domain-extension.md), [011 — customer area audit](../011-customer-area-audit/spec.md) AC-005.1, constitution VI, XNU-222

> The owner asked on 2026-12-19 for the cycle estimate to follow the domain, to pull
> dose and prices from x-synth, and to suggest protocols and stacks. The owner then
> authorized implementation. The arithmetic stays decision 0007. A suggested dose,
> protocol, or stack fills the estimate. Saving the estimate does not rewrite the
> member's protocol and does not create an order. Spec 025 may show the estimate as
> a prescription suggestion. Only the member's acceptance writes a protocol.
>
> A later review on the same day found that the committed seed stores phrases the
> first normalizer did not read, that choosing a compound copied the first protocol
> level, and that a stack total ignored the high band. This revision reads those
> phrases, keeps an unread phrase visible, and shows the estimate as a decision
> board. The arithmetic of 0007 does not change. A missing price stays missing.

## 1. Problem

Estimativa asks the member to type dose, frequency, duration, vial, and price. The
catalog already holds the x-synth dose, frequency, cycle, vial, protocol levels, and
stacks. The committed snapshot does not currently hold a reference price. The member
types again, and a saved estimate never comes back on the screen.

The first cut filled BPC-157 and the typed fixture. It did not read the phrases the
seed actually stores, including `once a day`, a steroid frequency written as
`once-daily`, a thousands comma, an en dash, and a duration that names weeks on
before weeks off. Choosing the compound copied the duration of the first protocol
level. A stack total added only the low band. The saved list omitted the compound
name.

## 2. Goals

- Choosing a compound fills dose, frequency, duration, vial, and price from the
  stored x-synth values when those values exist. Choosing the compound does not
  choose a protocol level.
- The screen suggests that compound's catalog protocol levels, the member's own
  active or paused protocols, and the published stacks that contain the compound.
- Choosing a stack estimates each member compound and shows the total of both
  bands for the compounds that could be estimated. Choosing a stack also fills the
  open compound from that stack member.
- Every filled value stays editable. The fixture of 001/AC-050.1 can still be typed.
- The preview uses the same account and does not save. Saving stores the estimate.
  The screen lists saved estimates, newest first, with the compound name when the
  save stored a product.
- Sold vial masses are suggestions. They are not a price.

## 3. Non-goals

- Changing the arithmetic of decision 0007, except that the screen first turns a
  catalog phrase into a phrase that account already reads.
- Inventing a price, a dose, or a duration that neither the catalog nor the member
  supplied.
- Storing a variant code, stock, markup, or supplier with a price.
- Writing the estimate onto a protocol, a stock item, or an order.
- A hosted database write.
- The group export of 001/FR-049, which has no route in this cut.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | A signed-in person | Suggestions, a filled estimate, a preview, and the saved list |
| Other account | Another signed-in person | None of the first account's saved estimates or own protocols |
| Visitor | Not signed in | Nothing |

## 5. User scenarios

### Scenario 1: Compound, protocol level, and price

1. The member chooses BPC-157.
2. The screen fills the common dose, the frequency, the vial, and the reference
   price when that price is stored. Duration fills only when the catalog stores a
   cycle span. The first protocol level is not chosen.
3. The screen suggests the catalog protocol levels, the member's protocols, and the
   stacks that contain BPC-157.
4. Choosing a level fills that level's dose, frequency, and duration.

### Scenario 2: Stack

1. The member chooses a published stack.
2. Each member compound shows its dose range, frequency, and span.
3. A compound with dose, frequency, duration, vial, and price shows its estimate.
4. The stack total adds both bands of the compounds that were estimated. A compound
   missing a value is named and left out of the total.
5. The open compound fills from the matching stack member.

### Scenario 3: Hand fixture

1. The member types 500 mcg, daily, 28 days, 10 mg, and 50 USD.
2. The result is 14 mg, 2 vials, and 100 USD.

### Scenario 4: Seed phrases

1. A guide that stores `once a day` fills the daily rate.
2. A steroid whose stored frequency is `once-daily` fills the daily rate.
3. A stack member whose frequency is `Daily AM` fills the daily rate.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The seed keeps each compound's stored common dose, frequency, cycle span, vial size, sold vial masses, protocol levels, and stacks. It also keeps the reference unit price and the second reference unit price when the imported x-synth record has them. A missing price stays missing. | Must |
| FR-002 | Choosing a published compound fills dose, frequency, duration, vial, price, and second price from those stored values. Choosing the compound does not choose a protocol level. Duration fills only from a stored cycle span. A catalog phrase is turned into a phrase the cycle account reads when the meaning is the same. The families the seed stores include daily wording such as `once a day`, a steroid frequency written in kebab case such as `once-daily`, a time or route suffix such as `AM`, `SC`, or `· morning`, the multiplication sign, a thousands comma, an en dash, a dose written `per injection`, and a duration that names on weeks or on days before off weeks, including `then N weeks off`. A frequency range has no single rate. The phrase stays visible, and the screen offers each rate the account reads. The account does not pick one rate in silence. | Must |
| FR-003 | After a compound is chosen, Estimativa suggests its catalog protocol levels, the signed-in member's own active or paused protocols, and the published stacks that contain that compound. Choosing a suggestion fills the estimate. | Must |
| FR-004 | Choosing a stack estimates each member compound from that member's dose range, frequency, and span, plus that compound's stored vial and reference price. The stack shows each result and the total of both bands of the results that computed. A member missing a value is named and is not given an invented value. Choosing the stack fills the open compound from the matching member. A stack member joins a published product by exact slug first. The name joins only when exactly one published product has that name. | Must |
| FR-005 | Choosing one of the member's protocols replaces dose, frequency, duration, and vial from that protocol and its stock item when those values exist. The catalog price stays unless the member edits it. | Must |
| FR-006 | Every filled value stays editable. The member can type the inputs of 001/AC-050.1. Dose, duration, and vial accept a number, a unit, and a range. The frequency list contains each rate the account reads once. Sold vial masses appear as suggestions. The member can still type a vial. | Must |
| FR-007 | While the inputs change, the screen shows the account of decision 0007, or names the value that is absent. The preview waits until typing pauses and ignores a response older than the latest inputs. The preview does not store a row. | Must |
| FR-008 | Saving stores the estimate on the member. The result shows mass, vials, and cost, says when the second price was used, and is labeled an estimate. It does not change stock and does not create an order. | Must |
| FR-009 | Estimativa lists the estimates saved on that account, newest first, with the compound name when the save stored a product, mass, vials, cost, price used, and save time. Reopening a saved row shows the stored numbers and does not save again. | Must |
| FR-010 | Saved estimates belong to the account. Deletion removes them. The group export of 001/FR-049 includes them when that export exists. | Must |
| FR-011 | When a chosen protocol is linked to a stock item, the screen reads the item mass beside the vials the account asks. The read does not change stock. | Should |
| FR-012 | When a catalog level and one of the member's protocols are both present, the screen can show both accounts side by side, each with the two bands of decision 0007. | Should |

### Acceptance criteria

- **AC-001.1** — Given the seeded catalog, when BPC-157 is read for the estimate, then its common dose, vial size, and protocol levels are present. Given a stored reference price, then that price is present and has no variant code.
- **AC-002.1** — Given BPC-157 with a stored reference price of 50 USD, when the member chooses it, then the dose, frequency, vial, and price fields fill from the catalog, and the screen says those values came from the catalog.
- **AC-002.2** — Given a protocol level whose duration is 4-8 weeks, when the member chooses that level, then the duration field shows 4-8 weeks.
- **AC-002.3** — Given a compound with no stored price, when the member chooses it, then the price stays empty.
- **AC-002.4** — Given a compound whose frequency is `once a day`, when the member chooses it, then the frequency field shows the daily rate.
- **AC-002.5** — Given a compound whose stored frequency is `once-daily`, when the member chooses it, then the frequency field shows the daily rate.
- **AC-002.6** — Given a compound with protocol levels and no stored cycle span, when the member chooses the compound, then the duration field stays empty.
- **AC-003.1** — Given BPC-157, when the member chooses it, then the screen suggests its catalog protocol levels and at least one published stack that contains BPC-157.
- **AC-003.2** — Given an active protocol of the member, when Estimativa opens, then that protocol is suggested.
- **AC-004.1** — Given a stack whose member compounds have dose, frequency, span, vial, and price, when the member chooses the stack, then each compound shows an estimate and the stack shows the total cost of both bands.
- **AC-004.2** — Given a stack member with no stored price, when the stack is chosen, then that member is named as missing a price and is left out of the total.
- **AC-004.3** — Given a stack member whose frequency is `Daily AM`, when the stack is chosen, then that member's estimate uses the daily rate.
- **AC-005.1** — Given a chosen compound and the member's protocol of 0.5 mg with a 10 mg item, when the member chooses the protocol, then dose shows 0.5 mg, vial shows 10 mg, and the price stays the catalog price.
- **AC-006.1** — Given no suggestion chosen, when the member types 500 mcg, daily, 28 days, 10 mg, and 50 USD and saves, then the result is 14 mg, 2 vials, and 100 USD, and the order list stays empty.
- **AC-007.1** — Given those typed values before save, when the preview shows, then it shows 14 mg, 2 vials, and 100 USD, and the saved list does not gain a row.
- **AC-008.1** — Given that preview, when the member saves, then the saved list gains the row and the result is labeled an estimate.
- **AC-009.1** — Given a saved estimate, when the member opens Estimativa again, then that row is listed newest first, with the compound name when the save stored a product.
- **AC-010.1** — Given two accounts, when one saves an estimate, then the other account's list does not contain it.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | A saved estimate and the member's own protocols are readable only by that account. Catalog suggestions are readable by a signed-in member. | Isolation test on real Postgres |
| NFR-002 | Preview and save use the same cycle account. | The fixture produces the same band in both |
| NFR-003 | The screen language is Portuguese. | 011/AC-005.1 |
| NFR-004 | Estimativa reads stored catalog values. It does not call x-synth. | The request reads the database only |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Catalog dose | Common dose, or the dose of a chosen protocol level or stack member. |
| Reference price | The stored x-synth unit price in USD, when the import kept one. |
| Protocol suggestion | A catalog level, or one of the member's own active or paused protocols. |
| Stack suggestion | A published stack that contains the chosen compound, or a stack the member opens directly. |
| On weeks | The weeks a duration marks as on, when the text also names off weeks. |
| Sold vial mass | A vial mass the catalog lists as sold. It is a suggestion, not a price. |
| Frequency range | A phrase that names two or more rates. The account reads one rate. |

## 9. Health data and privacy

- **Data involved:** catalog dose and price; the member's protocol and stock; the saved estimate.
- **Who can see it:** a signed-in member reads catalog suggestions. Only the owning account reads its protocols, stock, and saved estimates.
- **Retention and deletion:** saved estimates leave with the account. Catalog values stay. The group export includes saved estimates when that export exists.

## 10. Edge cases and errors

- A catalog phrase the account cannot read stays visible, and the preview names the frequency or the duration that did not parse.
- A frequency range stays visible until the member chooses one of the offered rates.
- A compound with no price leaves the price empty and says the catalog holds no price.
- A stack member whose product is unpublished is named and left out of the total.
- A stack member whose name matches more than one published product does not join by name.
- A result above 800 vials is refused and nothing is stored.
- An IU dose converts only for somatropin, HGH 191, and oxytocin.
- Choosing a compound with protocol levels and no cycle span leaves duration empty.

## 11. Open questions

None. On 2026-12-19 the owner said to pull dose and prices from x-synth, to suggest protocols and stacks, and authorized implementation. A price is filled only when it is stored. The committed snapshot currently has no reference price, and the screen does not invent one. A frequency range is offered as a choice. The account does not pick one rate.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-19 | Created. Status In Review. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Owner: pull dose and prices from x-synth. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Owner authorized implementation and required protocol and stack suggestions. Status Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Implemented. Status Done. The group export of 001/FR-049 has no route in this cut; deletion removes the saved rows. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Review: the seed phrases, the first-level duration, the stack high band, and the saved compound name were missing. Status Implementing. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Revision proved. Status Done. The group export of 001/FR-049 still has no route. | Grok Build for Eduardo Almeida |
| 2026-12-22 | Spec 025: the estimate may appear as a suggestion. Saving the estimate still writes no protocol. Acceptance is the act that writes. | Grok Build for Eduardo Almeida |

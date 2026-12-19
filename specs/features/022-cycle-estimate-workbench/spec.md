# Spec 022: Cycle estimate workbench

- **Status:** In Review
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-19
- **Related:** [001 — MVP domain](../001-mvp-domain/spec.md) FR-050, [0007 — domain extension](../../decisions/0007-x-coach-domain-extension.md), [011 — customer area audit](../011-customer-area-audit/spec.md) AC-005.1, constitution VI, XNU-222

> The owner asked on 2026-12-19 for the cycle estimate screen to be understood as a
> domain account, not as a long blank form. This spec keeps the arithmetic of decision
> 0007 and of 001/FR-050. It changes where the starting values come from, how the
> member reads the account, and that a saved estimate can be read again. Approving it
> amends 001/FR-050 only for that copy, that preview, and that list.

## 1. Problem

The member opens Estimativa and meets eight free-text fields. Each hint repeats a rule
of the account: the dose format, the duration format, the 8% reconstitution band, the
second price from ten vials. The product already stores the member's protocol dose,
frequency, planned end, and the stock item's content. The member types those facts
again. A finished estimate is stored on the account and the screen never shows it
again.

The arithmetic is already specified. What is missing is a screen that starts from the
record the member already made, shows the account before it is saved, and keeps the
same refusals: no invented duration, no invented price, no catalog dose, no order.

## 2. Goals

- The member can start an estimate from one of their own active or paused protocols
  and from the stock item that protocol uses.
- Copied values stay editable. A missing planned end, or a frequency the account
  cannot read, stays empty and the screen names the reason.
- The member can still type every input by hand, including the fixture of 001/AC-050.1.
- While the inputs change, the screen shows the same band the saved estimate would
  store, without saving.
- Saving keeps the rules of 001/FR-050: labeled estimate, stored on the member, not
  written back to the compound, no order.
- The member can read the estimates already saved on that account, newest first.

## 3. Non-goals

- Changing the arithmetic, the calendar, the reconstitution band, the vial cap, or
  the IU conversion of decision 0007.
- Taking a dose, a duration, or a price from the catalog, from a citation, or from a
  default.
- Prefilling a price. Stock does not store a price, and the estimate invents none.
- Changing a protocol, a stock item, a scheduled dose, or an order.
- Showing another member's protocol, even inside the same group.
- Publishing the catalog cycle estimate on the product page. The import computes that
  row and the product does not yet keep it for reading.
- A second interface language, a public estimate page, or a hosted database write.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | A signed-in person | An estimate that starts from their protocol and stock, a preview, a saved result, and the list of their saved estimates |
| Other member of the group | Signed in on another account | None of the first member's protocols, stock items, or saved estimates |
| Visitor | Not signed in | Nothing. The estimate stays inside the signed-in customer area |

## 5. User scenarios

### Scenario 1: Start from the protocol and the vial

1. The member has an active daily protocol of 0.5 mg, a planned end 28 days after the
   start, and a stock item of 10 mg.
2. Estimativa copies 0.5 mg, once a day, 28 days, and 10 mg.
3. The member types 50 USD and sees 14 mg, 2 vials, and 100 USD before saving.
4. Saving stores that estimate on the member. The protocol, the stock item, and the
   order list do not change.

### Scenario 2: A missing planned end

1. The member chooses a protocol with no planned end.
2. Dose, frequency, and vial content may copy. Duration stays empty.
3. The screen says the planned end was not recorded. It does not invent a length.

### Scenario 3: A frequency the account cannot read

1. The member chooses a protocol whose frequency is as needed, every N days, or every
   two weeks.
2. The frequency stays empty and the screen says the account cannot read that
   frequency.
3. The member may choose a frequency the account can read, or leave it empty and
   receive the existing omission.

### Scenario 4: Type the fixture by hand

1. The member has no protocol and no stock item, or chooses to type.
2. They enter 500 mcg, daily, 28 days, a 10 mg vial, and 50 USD.
3. The result is 14 mg, 2 vials, and 100 USD, labeled an estimate.

### Scenario 5: Read a saved estimate later

1. The member saves an estimate and leaves the page.
2. Opening Estimativa again lists that estimate, newest first, with the stored mass,
   vial count, cost, and which price was used.
3. Another account does not see that row.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Estimativa offers the signed-in member's own protocols whose state is active or paused. A draft, a completed protocol, and a protocol of another member are not offered. Choosing one copies the recorded dose in milligrams when the dose is present. | Must |
| FR-002 | Choosing a protocol copies its frequency only when section 8 maps that frequency to a phrase the cycle account already reads. Every two weeks, every N days, and as needed are not copied. The frequency stays empty and the screen names that the account cannot read it. | Must |
| FR-003 | Choosing a protocol copies a duration only when the protocol has a planned end on or after its start. The duration is the count of calendar days from the start date through the planned end date, both included. With no planned end, or with a planned end before the start, duration stays empty and the screen says the planned end was not recorded, or that it is before the start. The screen does not count remaining days from today. | Must |
| FR-004 | Choosing a protocol also selects the stock item that protocol uses, when that item belongs to the same account. The screen copies that item's recorded content in milligrams as the vial content. Reconstituted content stays empty until the member types it. The copy does not change the stock item. | Must |
| FR-005 | Every copied value stays editable. The member can clear the protocol and type dose, frequency, duration, vial content, reconstituted content, compound name, price, and second price. A typed estimate follows 001/FR-050, including 001/AC-050.1, AC-050.2, and AC-050.3. | Must |
| FR-006 | Dose, duration, vial content, and reconstituted content are entered as a number and a unit, and a range keeps both ends. The frequency list contains each rate the account reads once. Price and second price stay in US dollars. An empty price omits the estimate and names the missing price. | Must |
| FR-007 | While the inputs change, the screen shows the low and high mass, vial count, and cost that the account of decision 0007 produces, or the omission or refusal that account already names. This preview does not store a row. | Must |
| FR-008 | Saving stores the estimate on the member under 001/FR-050. The saved result shows the account in steps: mass from dose, frequency, and days; vials from mass and vial content, rounded up; cost from vials and the price used. It states when the second price was used. The notice stays: the result is not the member's dose, not an offer, and does not change stock. | Must |
| FR-009 | Estimativa lists the estimates already saved on that account, newest first. Each row shows the stored low and high mass, vial count, cost, which price was used, and when it was saved. The list does not invent the inputs, because the stored estimate does not keep them. | Must |
| FR-010 | The copy, the preview, the save, and the list do not write a protocol, a stock quantity, a scheduled dose, a compound estimate, or an order. A catalog dose, a citation dose, and a default duration or price are not copied. | Must |
| FR-011 | Saved estimates belong to the account in section 9. Account deletion removes them. The group export of 001/FR-049 includes the account's saved estimates. | Must |

### Acceptance criteria

- **AC-001.1** — Given an active protocol of the signed-in member with a dose of 0.5 mg, when the member chooses it on Estimativa, then the dose field shows 0.5 mg. Given a paused protocol of the same member, when it is chosen, then its dose copies the same way. Given a draft, a completed protocol, or a protocol of another member of the group, when Estimativa opens, then that protocol is not offered.
- **AC-002.1** — Given a chosen protocol whose frequency is daily, when the copy finishes, then the frequency is once a day. Given twice a day, alternate days, weekly, or two to six times a week, when the copy finishes, then the frequency is the matching phrase in section 8.
- **AC-002.2** — Given a chosen protocol whose frequency is as needed, every N days, or every two weeks, when the copy finishes, then the frequency stays empty and the screen says the account cannot read that frequency.
- **AC-003.1** — Given a protocol that starts on a day and has a planned end 27 days later, when the member chooses it, then the duration is 28 days.
- **AC-003.2** — Given a protocol with no planned end, when the member chooses it, then duration stays empty and the screen says the planned end was not recorded. Saving without a typed duration omits the estimate and names the missing duration.
- **AC-004.1** — Given the chosen protocol uses a stock item of 10 mg on the same account, when the copy finishes, then the vial content is 10 mg and the reconstituted field is empty. The stock item's content and remaining quantity do not change.
- **AC-005.1** — Given no protocol, when the member types 500 mcg, daily, 28 days, 10 mg, and 50 USD and saves, then the result is 14 mg, 2 vials, and 100 USD, labeled an estimate, and the order list stays empty.
- **AC-005.2** — Given a copied dose, when the member changes it before saving, then the preview and the saved result use the edited dose, and the protocol dose stays unchanged.
- **AC-006.1** — Given the frequency list, when the member opens it, then each readable rate appears once. Given an empty price, when the member saves, then no cost is invented and the screen names the missing price.
- **AC-007.1** — Given 0.5 mg, once a day, 28 days, 10 mg, and 50 USD, when those values are present and the member has not saved, then the preview shows 14 mg, 2 vials, and 100 USD, and the saved list does not gain a row.
- **AC-007.2** — Given a preview with no duration, when the inputs are otherwise complete, then the preview names the missing duration and stores nothing.
- **AC-008.1** — Given the preview of AC-007.1, when the member saves, then the result shows the mass, the vial count, and the cost as steps, shows the notice, and the saved list gains that row.
- **AC-008.2** — Given ten or more vials and a second price lower than the first, when the member saves, then the result says the second price was used.
- **AC-009.1** — Given a saved estimate, when the member opens Estimativa again, then that estimate is listed with its stored mass, vials, cost, price used, and save time, newest first.
- **AC-010.1** — Given a catalog compound with a cited dose, when the member opens Estimativa, then that dose is not copied into the form.
- **AC-011.1** — Given two accounts, when one saves an estimate, then the other account's list does not contain it.
- **AC-011.2** — Given a saved estimate, when the account is deleted, then that estimate is gone. When the owner exports the group, then the export contains the saved estimate.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | A saved estimate is readable only by the account that saved it. | Isolation test on real Postgres: the second account lists none of the first account's estimates |
| NFR-002 | The preview and the save use the same cycle account. A preview that shows a band and a save of the same inputs store that same band. | The fixture inputs produce 14 mg, 2 vials, and 100 USD in both the preview and the saved row |
| NFR-003 | Labels, hints, omission reasons, and the notice are in Portuguese, the language the estimate screen already uses. | 011/AC-005.1 still holds on the new screen |
| NFR-004 | The screen does not place a dose, a price, or a saved estimate in an application log. | The estimate request log, if any, names the account and the outcome, not the dose or the price |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Cycle estimate | The account of decision 0007: mass, vials, and cost for a dose, a frequency, a duration, a vial, and a price. Labeled an estimate. |
| Protocol copy | Values read from one protocol of the signed-in member and placed in the estimate fields. The protocol itself does not change. |
| Planned duration | Calendar days from the protocol start through the planned end, both included. Absent when there is no planned end. |
| Preview | The same account, shown while the member edits, and not stored. |
| Saved estimate | The stored low and high mass, vial count, cost, price used, and notice. The current stored row does not keep the inputs. |

Frequency copy, and only these:

| Protocol frequency | Phrase the account reads |
| --- | --- |
| Daily | once a day |
| Twice a day | twice a day |
| Alternate days | every other day |
| Weekly, with fewer than two named weekdays | once a week |
| Weekly, with two to six named weekdays | that many times a week |
| Two, three, four, five, or six times a week | that many times a week |

Every two weeks, every N days, and as needed have no phrase. The copy leaves frequency empty.

The account already reads once a day, twice a day, three times a day, every other day, once a week, and one to seven times a week. Three times a day and seven times a week stay available for typing. No protocol frequency maps to them.

## 9. Health data and privacy

- **Data involved:** the member's protocol dose, frequency, dates, and stock content, used only to fill the estimate; the price the member types; the saved estimate. These describe a substance the member already records. The screen does not add a diagnosis.
- **Who can see it:** only the signed-in account reads its protocols, its stock items, and its saved estimates for this screen. A group share does not include saved estimates. Another member of the group does not see them.
- **Retention and deletion:** saved estimates stay with the account until the account is deleted, and deletion removes them. The group export includes them. Nothing from the dose, the price, or the saved result enters browser storage.

## 10. Edge cases and errors

- A protocol with no dose copies no dose. The screen says the dose was not recorded.
- A protocol whose stock item is finished or missing copies no vial content. The screen says the item was not found. The member can type the vial.
- A stock item whose content is not a positive mass copies no vial content.
- Changing the chosen protocol replaces the copied fields. A price the member already typed stays.
- A reconstituted mass outside 8% of the vial content is ignored by the existing account, and the screen still uses the vial content.
- A result above 800 vials is refused, preview and save alike, and nothing is stored.
- An IU dose still converts only for somatropin, HGH 191, and oxytocin. Any other IU dose is omitted with the existing reason.
- Two saves of the same inputs store two rows. The list shows both.
- A failed save leaves the preview on screen and does not claim the estimate was stored.

## 11. Open questions

None. On 2026-12-19 the owner asked for the estimate screen to follow the domain. The choices already recorded in the product stay: the member types the vial and the price for 001/FR-050, the arithmetic stays decision 0007, and the result is not a dose, an offer, or an order. This spec adds the copy from the member's own protocol and stock, the preview, and the saved list. Delivery of this change stays local until the owner asks for a hosted write.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-19 | Created from the owner's request to rebuild the cycle estimate around the recorded protocol and stock. Status In Review. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Linear issue XNU-222 opened and claimed. | Grok Build for Eduardo Almeida |

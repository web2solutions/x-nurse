# Spec 001: MVP domain

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-11-28
- **Last updated:** 2026-12-22
- **Related:** [0001 — platform](../../decisions/0001-platform.md), XNU-227

The MVP delivers the domain already mapped: a person organizes, for themselves and for their group, the inventory, reconstitution, protocols, dose schedule, and usage log of self-administered substances (peptides, steroids, SARMs, supplements, and supplies). The product records and calculates. Spec 025 lets the signed-in platform suggest a prescription. A suggestion is not an acceptance, and the product does not diagnose.

The domain map used as a source lives outside this repository. This spec describes x-nurse on its own terms. Incoherent behaviors observed during the survey are not requirements; the rules below are the coherent behavior.

## 1. Problem

People who self-administer these substances, or who look after someone in their group, need to know what they have in stock, how to dilute it, which dose belongs to each person, what is due today, and what has already been used. Without that, tracking lives in scattered notes, inventory drifts away from actual use, and history is lost.

## 2. Goals

- Record the catalog, inventory, reconstitution, and cost of what the household owns.
- Define protocols and cycles per member, with frequency, cycle pattern, phases, and recorded dose adjustments.
- Generate the schedule; confirm, skip, undo, and log ad-hoc or retroactive use, deducting from inventory.
- Show adherence, expiry and low-stock alerts, body progress, and a relative concentration curve.
- Fill drafts from free text or a label photo, always with the person's confirmation before saving.
- Cover the whole domain: orders, spending, news, affiliates, routine stack, combined injection, assumed dose, lab results by photo or PDF, injection-site map, and public calendar. The product is free: no price, no cap, and no checkout.
- Work in the browser, on desktop and mobile, and as an installable web app. The client distributed in the Apple and Google stores comes later as the mobile app, on the same backend contract (decision 0005). Interface in English and in Portuguese.

## 3. Non-goals

- Diagnosing, or turning a stored lab result into a medical report or a course of action. Spec 025 may suggest a dose. The member accepts before that suggestion writes a protocol.
- Copying branding from another product. Catalog texts are imported as they are, by owner decision, and each product records where its content came from so it can be rewritten later (decision 0005, spec 006).
- Signing in with an Apple account. E-mail with password and Google are the sign-in methods.
- Charging, showing prices, applying plan caps, or opening checkout. This is left to a later spec.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Person with an account who creates the group | Inventory, protocols, schedule, progress, and members of the group |
| Member with an account | Person invited and linked to a family member | Sees and changes only their own doses and their own progress |
| Member without an account | Dependent, partner, or child recorded only as the subject of doses | Does not sign in alone; the owner records on their behalf |
| Link visitor | Someone who opens a shared protocol or an invitation | Sees only what the link allows, without the rest of the household |

## 5. User scenarios

### Scenario 1: From sealed vial to today's dose

1. The person picks a product from the catalog and records a sealed item, with expected mass and volume.
2. They reconstitute it by entering the diluent volume. The item becomes in use, with calculated concentration and expiry.
3. That member's cycle generates the day's dose.
4. On the dashboard, the person confirms the dose. The remaining inventory decreases by the amount used.

### Scenario 2: Protocol with more than one substance

1. The person creates a draft protocol: name, primary member, start, and substances, each with dose, unit, frequency, and cycle pattern.
2. They can link an in-use inventory item, or leave it for later.
3. They activate the protocol. A substance with no linked inventory stays visible as incomplete and generates no dose.
4. When an item is recorded already pointing to this protocol, the link is made and no second cycle is created for the same substance and the same member.

### Scenario 3: Use outside a pending dose

1. Through the dose calculator, the person logs ad-hoc use. Inventory goes down and the entry does not require a pending dose for the day.
2. They can also log retroactive doses in a batch. The sum is deducted from inventory. If the batch covers today's dose, that dose becomes confirmed.

### Scenario 4: Group

1. The owner adds a member (dependent, partner, or child).
2. They generate an invitation. Another person with an account accepts and becomes that member.
3. Doses, cycles, schedule, and simulator belong to the member, not to the account.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A person creates an account and signs in with e-mail and password, or with Google. The session identifies the account and its group. They sign out whenever they want. | Must |
| FR-002 | The profile stores display name, contact e-mail, mobile phone, weight, height, biological sex, date of birth, activity level, training type, goals (up to 500 characters), and health notes (up to 1000). | Must |
| FR-003 | Each owner account has one group, with a name, time zone, and confirmation mode: manual or assume taken. The initial time zone is the device's at the moment the account is created; the person can change it. In manual mode nothing is recorded as taken without an action. In assume mode, the scheduled dose becomes taken at the end of its window if nobody rejects it, and the person can undo it. | Must |
| FR-004 | The group has members with a name, role (owner, dependent, partner, or child), notes, and active/inactive. The owner is a member linked to the account. A dependent can receive a single-use invitation. A member with an account sees and changes only their own doses and their own progress. Spec 025 adds a Coach supervision link for a client who consented. That link does not change these household roles. | Must |
| FR-005 | The catalog has products of type peptide, steroid, SARM, supplement, or supply, with the attributes of §8 Product. The initial catalog is imported from x-synth, another app by the same authors (spec 006). Customers see published products only. | Must |
| FR-006 | The person creates a compounded product: formula name and components (name, quantity, unit). It joins the household catalog. | Must |
| FR-007 | An inventory item instantiates a product in the group: purchase, arrival, and expiry dates, total and remaining quantity, unit, mass+volume or concentration+volume mode, nickname, supplier, batch, cost, refrigeration, notes, and who will use it. | Must |
| FR-008 | A reconstituted sealed item receives a date, diluent volume, concentration (total quantity / volume), expiry = reconstitution date + the product's reconstituted shelf life, and the in-use state. The history gets a zero-quantity entry recording the reconstitution. An item that arrived ready uses the reconstituted shelf life from the moment it is recorded, and only becomes in use when the person opens it. | Must |
| FR-009 | The person edits the item, duplicates it into a pre-filled draft that is saved only on confirmation, marks it as finished, or discards it. Finished removes the item from active inventory, archives it, keeps the history, and stops generating doses. Discarding is irreversible in the inventory view and keeps the usage history. | Must |
| FR-010 | A protocol has a name, description, primary member, start, planned end, notes, and state draft, active, paused, or completed. The person saves a draft, activates, pauses, resumes, completes, and deletes. Completing records the actual end date. Reusing creates a draft copy. Editing inventory does not reactivate a completed protocol. | Must |
| FR-011 | Each protocol substance has a dose, unit (mcg, mg, g, ml, UI, capsule, or tablet), frequency, one or two times of day, weekdays when the frequency requires them, cycle pattern (continuous, fixed duration, on/off, or custom), on/off days, repetitions, start offset, and instructions. Frequencies: daily, twice a day, N times per week (2 to 6), weekly, every two weeks, alternate days, every N days, and as needed. Weekly, every two weeks, and N times per week require weekdays before entering the schedule. Alternate days asks for neither a day nor an interval. | Must |
| FR-012 | Linkable inventory is only an item that is in use, not expired, and has effective remaining quantity. The person links or swaps the substance's item. Without a link, the substance is incomplete and generates no dose. | Must |
| FR-013 | There is at most one non-completed cycle (draft, active, or paused) per substance and per member. This applies to explicit protocols, ad-hoc cycles, and duplication. The extra attempt is refused, with the same rule on every path. | Must |
| FR-014 | Recording an item without a link to an existing protocol creates an ad-hoc cycle (protocol + substance + use for that member) with the catalog's suggested dose. That cycle appears in the protocol list and obeys FR-013. If the item is created linked to a protocol, no extra cycle is created. | Must |
| FR-015 | Each substance can be used by several members, each with their own dose, frequency, days, times, route, and instructions. The configuration of another member can be copied. | Must |
| FR-016 | A member's use can have ordered titration phases. Each phase has a dose, unit, frequency, times, and ends after a number of doses or on a date. | Must |
| FR-017 | Adjusting the dose records the previous value, new value, previous and new frequency when it changes, effective date, reason (titration up, titration down, side effect, tolerance, optimization, or manual), and an optional note. | Must |
| FR-018 | After a change that affects the schedule, pending doses are regenerated. A day's dose only exists for an active member use linked to an in-use item. An empty, discarded, expired, or still sealed item generates no future dose. Day and time are those of the group's time zone: the date the person chooses is the date that stays. | Must |
| FR-019 | On a pending dose the person confirms, edits quantity, unit, and note, rejects, undoes the rejection, and returns a confirmation to pending. Confirming deducts the remaining quantity. Returning to pending restores the remaining quantity. Rejecting deducts nothing. | Must |
| FR-020 | Ad-hoc use deducts inventory without a pending dose. Retroactive batch use deducts the sum. The practical unit and the volume to draw (reference: 100-unit syringe) appear when the item has a concentration. | Must |
| FR-021 | A use's adherence shows, for the period, scheduled, taken, and skipped doses and the percentage. It also shows how long the inventory will last. | Must |
| FR-022 | When the route is injectable, the dose suggests an injection site in rotation. The person can follow or ignore the suggestion. | Must |
| FR-023 | The person records the day's weight, with a note, and attaches front, side, and back photos without changing the weight already saved. They compare two to four photos. They delete a record and its photos. | Must |
| FR-024 | The simulator, per member, draws the concentration curve relative to the plateau, only for substances with an active cycle and a human half-life in the catalog. The others appear as unavailable, with the reason. It shows today, peak, trough, accumulation, and time to plateau. The person can enter their own total testosterone value and the collection date to place that point; with no dose before the collection, the calculation uses the cycle average. The chart does not recommend a dose. | Must |
| FR-025 | The group sees a feed: protocol started, dose confirmed, item reconstituted, expiry, and low stock. The person adjusts alert preferences. | Must |
| FR-026 | The person describes a protocol in free text. The system proposes dose, unit, frequency, cycle pattern, days, and time, and lists ambiguities. Nothing is saved until the person confirms. Assisted adjustment of an existing substance applies the confirmed fields and the confirmed reason, without dropping days or time. | Must |
| FR-027 | The person sends a label photo. The system warns if the image looks poor and still lets them send it. The response proposes name, type, quantity, unit, form, and whether it came already reconstituted, with an indication of low confidence. The form saves only after confirmation. | Must |
| FR-028 | The dose calculator shows the cycle's current dose (not the old catalog suggestion) and the item's real unit. The concentration calculator takes the total mass, the diluent volume, and the target dose in micrograms or milligrams, and shows units per dose, total doses, concentration, the syringe mark, and dose scenarios. The blend calculator accepts two to six components. In proportional mode, one is the anchor, the person can change the anchor, and the dose of the others follows the ratio of the masses. In free mode, each component has its own dose. The result shows the blend's units per dose, total doses, and each component's share. The person can name and delete a saved calculation. The saved calculation lives in the account. | Must |
| FR-029 | The person compares two catalog products (category, mechanism, benefits, risks, usual dose, frequency, route, and shelf life after reconstitution) and sees whether either is already in inventory. | Must |
| FR-030 | The person generates and revokes a read-only link to a protocol. The link does not require the owner's account. The visitor sees name, substances, doses, and times. They do not see inventory, health notes, or progress. | Must |
| FR-031 | Catalog, simulator, and calculator pages do not show the former fixed informational notice. No page turns a described dose range into a dose for the member. Spec 023 records the removal of that notice. | Must |
| FR-032 | The account uses the whole product. No action is refused because of a plan, price, or maximum resource quantity. | Must |
| FR-033 | Creating the account and using the product does not ask for a card and does not open checkout. | Must |
| FR-034 | An order has a date, amount, items, and state: open, in transit, received, or cancelled. Receiving an item creates or updates inventory in the arriving state and can link it to a protocol. | Must |
| FR-035 | The period's spending sums orders and inventory costs, by month and by year. | Must |
| FR-036 | News items have a title, date, source, summary, and destination, and only those fields. The public feed exists and the same feed opens inside the account. | Must |
| FR-037 | An affiliate has a code, link, clicks, commissions, and payout requests. No price coupon. The commission is created when someone signs up through the link. Commission: pending, approved, rejected, or paid. Payout: requested, approved, rejected, or paid. | Must |
| FR-038 | The day's doses are grouped into routine windows. The person confirms or rejects the whole window. A window has a name, a start time, an end time, and an order (decision 0019 item 20). The group's windows — initially morning 00:00–12:00, afternoon 12:00–18:00, and evening 18:00–24:00 — are the default for every member; windows a member defines replace the group's for that member. A protocol may point at one window, and then its doses belong to that window; otherwise a dose belongs to the window containing its due time, and to none when no window contains it. In assume-taken mode a pending dose closes at the end of its window (FR-003); a dose with no window still closes at the end of the local day (decision 0010). | Must |
| FR-039 | Several uses of the same member, at the same time, can form a combined injection: one shot, several products, one deduction per product, one site, and one note. | Must |
| FR-040 | The person sends a photo or PDF of a lab result, or types the result. The file and the values belong to the member. There is no closed list of analytes: the person confirms any analyte, with value and unit. Total testosterone accepts ng/dL, ng/mL, and nmol/L. Automatic reading saves only what the person confirms: the reading is produced on our own backend, is never sent to an outside model, and is kept as a sealed lab result proposal (§8) for at most 5 days so the person can finish it later; the proposal is deleted when it is confirmed, discarded, or expired, and nothing counts it as customer data until confirmation. A confirmed result records its origin: typed, or confirmed from a proposal. No operator reads a proposal except through a reveal. There is no course-of-action text. | Must |
| FR-041 | Every fixed interface text exists in English and in Portuguese. The person switches the language. Text they wrote themselves stays as written. | Must |
| FR-042 | Item and order cost is recorded in US dollars. The screen shows that value and the conversion to Brazilian reais. The conversion uses the Central Bank PTAX rate, refreshed every hour. | Must |
| FR-043 | The same product opens in desktop and mobile browsers and installs as a web app. The store client comes later as the mobile app and needs no backend change (decision 0005). | Must |
| FR-044 | Injection sites have a rotation suggestion, a body map, and a sequence per substance. Map and sequence are available to every account. The initial list is abdomen, thigh, deltoid, and glute, each left and right. The person can add sites. | Must |
| FR-045 | A public token delivers the group's schedule without sign-in: time, substance, dose, and member. No health notes and no inventory. Revoking the token kills the feed. | Must |
| FR-046 | An item's remaining quantity is the sum of usage log entries, not a separately edited number. The low and expired states derive from that sum and from the expiry. | Must |
| FR-047 | Device alerts follow the preference: on or off, time window, and lead time. | Must |
| FR-048 | The account screen lists the person's active sessions, with device and last use, and ends one or all of them. Passwords, notices, re-authentication, and session lifetime follow 002/FR-027 to 002/FR-030. | Must |
| FR-049 | The account owner exports the group's data, files included, after entering the password again (002/FR-031). | Must |
| FR-050 | The member can rerun the cycle estimate of decision 0007 for a vial content they enter and a price they type. The arithmetic is that decision's cycle estimate, including its calendar, reconstitution, vial-cap, and IU rules. The result is stored on the member, labeled an estimate, and is not written back to the compound. It does not set a dose, create an order, or open a checkout. A missing duration, an unparsed dose, an unparsed frequency, or a missing vial omits the row and names the missing input. No default length and no default price are invented. A result that needs more than 800 vials is refused. | Must |
| FR-051 | The member-facing product record mentions every matched citation. A scientific publication shows its title, journal, year, and public identifier, including when its fact agrees with another source. Other citations of the same class, unit, and kind that agree may be shown once. A community report is labeled community and is not labeled as a scientific publication. A reference peptide app is not named and has no address. This screen does not show the backoffice conflict analysis. A dose stated only by a citation is not written as the member's dose. The screen does not carry the former notice of FR-031. | Must |

### Acceptance criteria

- **AC-001.1** — Given a new account, when the person signs in with e-mail and password, then the session exposes their account and group.
- **AC-001.2** — Given a person without an account, when they sign in with Google, then the account for that provider is created or reopened and the session identifies the account.
- **AC-001.3** — Given a person without an account on the sign-up screen, when they continue with Google, then the screen says that this accepts the terms and the privacy policy, the account is created, and the person enters. When they came through an affiliate link, the affiliate gets the commission of FR-037 once. While one sign-up waits for its answer, another one does not start.
- **AC-002.1** — Given a profile, when the person saves weight, height, and health notes, then the next read returns those values and rejects goals over 500 characters or notes over 1000.
- **AC-003.1** — Given manual mode, when a pending dose is not touched, then it stays pending and inventory does not change.
- **AC-003.2** — Given assume-taken mode and a window that has already closed, when nobody rejected the dose, then it becomes taken, inventory goes down, and undo restores the pending dose and the inventory.
- **AC-004.1** — Given a dependent, when the owner generates an invitation and another account accepts it, then that member is linked to the accepting account and the following doses belong to that member.
- **AC-005.1** — Given a product with distinct sealed and reconstituted shelf lives, when it is read from the catalog, then both periods and the half-life (if any) come back in the record.
- **AC-006.1** — Given a formula with two components, when the person saves the compounded product, then it appears in the household catalog with its composition.
- **AC-007.1** — Given an injectable that is already liquid, when the person records it in concentration + volume mode, then the total is concentration × volume and the item does not ask for reconstitution.
- **AC-008.1** — Given 10 mg sealed and a reconstituted shelf life of 60 days, when the person reconstitutes with 2 ml, then the state is in use, the concentration is 5 mg/ml, the expiry is the local reconstitution date plus 60 days, and the history has a zero-quantity entry.
- **AC-008.2** — Given an item recorded as already ready, when it is saved, then the expiry uses the reconstituted period, not the sealed period, and the state only becomes in use when the person opens it.
- **AC-009.1** — Given an in-use item, when the person marks it finished, then it leaves active inventory, appears in the archive, the history remains, and that item's future schedule disappears.
- **AC-009.2** — Given an item, when the person duplicates and confirms without violating FR-013, then the new item exists; when the confirmation would violate FR-013, then nothing is created and the person sees the refusal.
- **AC-010.1** — Given an active protocol, when the person completes it, then the state is completed and the end date is the local day; when they later edit the linked item, then the protocol stays completed.
- **AC-010.2** — Given a paused protocol, when the person resumes it, then it returns to active; when they complete it from paused, then it becomes completed.
- **AC-011.1** — Given a weekly or every-two-weeks frequency with no weekday, when the person tries to activate or generate the schedule, then the schedule is not created and the person must choose the day.
- **AC-011.2** — Given two times of day, when the person deletes the second and saves, then only one time remains.
- **AC-012.1** — Given a sealed item and an in-use item, when the person searches linkable inventory, then only the in-use, non-expired item appears.
- **AC-013.1** — Given a non-completed cycle of substance S for member M, when any path tries to create another (protocol, ad-hoc cycle, or duplicate), then the operation is refused and the original cycle remains the only one.
- **AC-014.1** — Given a new item with no protocol chosen, when it is saved for member M, then a protocol with that substance and that member is visible in the list.
- **AC-014.2** — Given an active protocol for the same substance, when the item is saved already linked to it, then the link is made and no second cycle appears.
- **AC-015.1** — Given a substance with one member, when the person adds another by copying the configuration and changes the dose, then each member keeps their own dose.
- **AC-016.1** — Given a use, when the person defines phase 1 of N doses and phase 2 until a date, then the schedule uses the dose of the current phase.
- **AC-017.1** — Given a current dose, when the person adjusts it with the titration-down reason, then the history shows the previous/new pair, the reason, and the effective date.
- **AC-018.1** — Given an active use with an in-use item and a dose scheduled for today in the group's time zone, when the schedule is generated, then the pending dose falls on today's local day.
- **AC-018.2** — Given an empty, discarded, expired, or still sealed item, when the schedule is generated, then that item receives no future dose.
- **AC-019.1** — Given 10 mg remaining and a 0.5 mg dose, when the person confirms, then 9.5 mg remain; when they return it to pending, then the remaining goes back to 10 mg and the dose is pending.
- **AC-019.2** — Given a pending dose, when the person rejects it, then inventory does not change and the dose does not count as taken; when they undo the rejection, then it returns to pending.
- **AC-020.1** — Given an in-use item, when the person logs ad-hoc use, then the remaining drops by the logged amount and no pending dose is required.
- **AC-020.2** — Given two retroactive doses that add up to today's dose, when the person logs the batch, then inventory drops by the sum and today's pending dose becomes confirmed.
- **AC-021.1** — Given three scheduled doses, one taken and one skipped, when the person opens adherence, then they see 3 scheduled, 1 taken, 1 skipped, and the corresponding percentage.
- **AC-022.1** — Given an injectable route and a suggested site, when the day's dose is shown, then the suggestion appears and the person can confirm even if they ignore the site.
- **AC-023.1** — Given a weight of 80 kg on the day, when the person attaches a photo without editing the weight, then the day's weight stays 80 kg.
- **AC-023.2** — Given two records, when the person deletes one, then that record and its photos disappear, and the other remains.
- **AC-024.1** — Given a member with one active cycle of a substance with a half-life and another without, when they open the simulator, then only the first enters the curve and the second appears with the reason for exclusion.
- **AC-024.2** — Given a total testosterone value and the collection date, when the person calibrates, then the point appears on the curve with no dose recommendation text.
- **AC-025.1** — Given a reconstitution, a dose confirmation, and an activated protocol, when the person opens the group feed, then the three facts appear on the local day.
- **AC-026.1** — Given ambiguous free text, when the system returns a proposal, then nothing is saved until the person confirms, and the confirmation saves the chosen dose, unit, frequency, days, time, and reason.
- **AC-027.1** — Given a label photo, when the extraction comes back with low confidence, then the form shows the proposal and the warning, and saves only after confirmation.
- **AC-028.1** — Given a cycle adjusted to 5 g and a catalog suggestion of 9 g, when the person opens the calculator for that substance, then the dose shown is 5 g.
- **AC-028.2** — Given three components with one anchor, when the person calculates, then they see the quantity per dose, the total, and each component's share.
- **AC-029.1** — Given two products, one of them in inventory, when the person compares them, then they see the attributes side by side and the mark that one is in inventory.
- **AC-030.1** — Given a shared protocol, when a visitor without an account opens the link, then they see the protocol read-only; when the owner revokes it, then the link stops opening.
- **AC-031.1** — Given the catalog, simulator, or calculator, when the screen is shown, then there is a visible notice that the content is not a usage recommendation.
- **AC-032.1** — Given an account with any number of items, protocols, members, photos, or records, when the person creates one more, then the creation is not refused because of a plan.
- **AC-033.1** — Given a person without an account, when they create the account or sign in, then no card is requested and no payment screen opens.
- **AC-034.1** — Given an order with one item, when the person marks it received, then an inventory item in the arriving state exists, linked to that order item.
- **AC-035.1** — Given orders and costs in the month, when the person opens spending, then the month's total and the year's total appear.
- **AC-036.1** — Given a published news item, when a visitor opens the public feed, then they see title, date, source, and summary.
- **AC-037.1** — Given an affiliate, when another person opens their link, then the click is recorded for that affiliate.
- **AC-038.1** — Given three doses in the same window, when the person confirms the window, then all three become taken.
- **AC-038.2** — Given assume-taken mode and a dose whose window has already ended on the current day, when the schedule is read, then that dose becomes taken while a dose in a window still open stays pending.
- **AC-038.3** — Given a member with windows of their own, when their day is planned, then their doses group by their own windows while the other members keep the group's windows.
- **AC-039.1** — Given two uses grouped in an injection, when the person confirms the shot, then each product deducts its own quantity and both entries point to the same group.
- **AC-040.1** — Given a lab result photo, when the reading returns values, then nothing is saved until the person confirms, and the record contains no course-of-action recommendation.
- **AC-040.2** — Given a lab file sent for automatic reading, when the person comes back within 5 days, then the sealed proposal is still there with its proposed values, and confirming it stores the result with the origin "confirmed from a proposal" and deletes the proposal.
- **AC-040.3** — Given a proposal older than 5 days, when the scheduled expiry runs, then the proposal and its file are deleted and no result is created.
- **AC-041.1** — Given English as the language, when the person switches to Portuguese, then the screen's fixed texts change and the name they typed on the item does not change.
- **AC-042.1** — Given an item costing 10 dollars and a current rate, when the person opens the item, then they see 10 dollars and the value in reais at that rate.
- **AC-043.1** — Given the product installed on a phone and open in a desktop browser, when the person signs in to the same account, then they see the same group and the same inventory.
- **AC-044.1** — Given an injectable route and a site sequence, when the day's dose appears, then the suggestion is the next site in the sequence.
- **AC-045.1** — Given an active calendar token, when a visitor opens the feed, then they receive the released schedule; when the owner revokes it, then the feed stops opening.
- **AC-046.1** — Given two entries that add up to 1 mg, when the person reads the item, then the remaining is the total minus 1 mg, even if someone tries to save a different remaining by hand.
- **AC-047.1** — Given alerts turned off, when a dose enters the window, then the device receives no alert.
- **AC-048.1** — Given a person signed in on a phone and a desktop, when they end the phone session from the desktop, then the phone must sign in again.
- **AC-049.1** — Given an account owner, when they confirm the export with the password, then they download a file with the group's data and the stored files.
- **AC-050.1** — Given a working dose of 500 mcg daily for 28 days, when the member runs the estimate for a 10 mg vial at 50 USD, then the amount is 14 mg, the vial count is 2, the total is 100 USD, the row is labeled an estimate, and the compound's stored estimate is unchanged.
- **AC-050.2** — Given no duration, when the member runs the estimate, then no number is invented and the screen names the missing duration.
- **AC-050.3** — Given a completed member estimate, when orders are listed, then no order was created.
- **AC-051.1** — Given two agreeing catalog citations and one paper that agrees, when the member opens the product, then the paper shows its title, journal, year, and public identifier, and the catalog citations may be shown once.
- **AC-051.2** — Given a community citation, when the member opens the product, then it is labeled community and not as a scientific publication.
- **AC-051.3** — Given a citation taken from a reference peptide app, when the record is rendered, then that app's name and address are absent.
- **AC-051.4** — Given a cited dose the member has not confirmed, when the record is shown, then that dose is not stored as the member's dose.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Health and usage data are read only by whoever the spec authorizes. In transit they are encrypted. At rest, the health profile fields, doses, progress photos, notes, and lab values are encrypted. | Design review in the plan and a test that another group cannot read the resource |
| NFR-002 | Deleting the account removes the account. If no other member has an account, the group, members, inventory, protocols, schedule, photos, and feed are removed too. If another member has an account, the group passes to the member whose account is the oldest. Deleting a member removes that member's doses and progress. | Deletion test and an empty subsequent read |
| NFR-003 | Calendar day and clock follow the group's time zone in schedule, weight, notifications, and displayed expiry. | AC-018.1 and a case that crosses UTC midnight |
| NFR-004 | An automatic proposal (text or photo) never saves on its own. | AC-026.1 and AC-027.1 |
| NFR-005 | Weight above 700 kg, zero or negative diluent volume, and negative dose are refused with a validation error, without saving. A number with a decimal comma (1,5) saves 1.5 and not 1. | Test of each invalid input and of a decimal with a comma |
| NFR-006 | Unit and end-to-end tests cover 99% of production code lines. | Suite report |
| NFR-007 | No production screen exists in only one language. English and Portuguese cover the same flows. | Walk one flow in each language |

## 8. Domain terms and data

Each entity below is the MVP data contract. An attribute marked **open** was not observed; do not fill it in by guessing. This version of the product stores no plan, price, cap, subscription, or coupon. A **derived** attribute is not stored separately.

### Account

| Attribute | Rule |
| --- | --- |
| Identifier | Present |
| Name, e-mail | E-mail unique |
| E-mail confirmed at | Set when the person confirms the address. Required before first use (002) |
| Device time zone | Captured at sign-up; seeds the group's time zone (decision 0010) |
| Password | Stored only as a hash, in a separate credential the customer role cannot read |
| Google subject | Optional; set when the person signs in with Google |
| Phone, moment the phone was requested | Optional |
| Group | An owner account has one |
| Group owner, admin, affiliate | Yes or no |

### Profile

| Attribute | Rule |
| --- | --- |
| Display name, contact e-mail, mobile phone | Name required |
| Weight (kg), height (cm) | Weight at most 700 |
| Biological sex | Male, female, or other |
| Date of birth | Local day |
| Activity level | Sedentary, moderate, active, athlete |
| Training type | Weight training, cardio, mixed, none |
| Goals | Up to 500 characters |
| Health notes | Up to 1000 characters |

### Group

| Attribute | Rule |
| --- | --- |
| Identifier, name, owner | Name required |
| Time zone | The device's zone at account creation; the person can change it |
| Confirmation mode | Manual or assume taken |
| When the schedule was generated | Derived from the last generation |
| Group invitation code | Optional |

### Member

| Attribute | Rule |
| --- | --- |
| Identifier, name, group | Name required |
| Role | Owner, dependent, partner, child |
| Active, notes, deleted at | Deleted at only when removed |
| Linked account | Empty if they have no account |
| Invitation code | Empty until the owner generates one |

Subject of the doses. Not the account.

### Invitation

| Attribute | Rule |
| --- | --- |
| Code, target member, link | Single use |
| State | Open, accepted, revoked |

### Plan, subscription, and coupon

Not entities in this version. There is no price, cap, renewal, or discount. The affiliate stays, without a price coupon.

### Product

The catalog follows the model of spec 006 §8: product, product guide, reconstitution table, protocol tier, reference, blend component, molecule description, category, and product image. This section replaces the former Product and Public product guide attributes.

| Attribute | Rule |
| --- | --- |
| Type | Peptide, steroid, SARM, supplement, supply. The compound snapshot imports steroids and supplements, x-synth imports peptides, and the SARM and supply seed imports those two types (spec 006). Operators can still create any type (spec 003). A stack is not a product: it cites products by slug and is informative, not a personal suggestion and not an offer (spec 006). |
| Catalog attributes | Spec 006 §8: identity and chemistry, classification, usage facts, lifecycle, content origin and import date |
| Inventory defaults | Form, default quantity and unit, default reconstitution volume (empty if not reconstituted), needs refrigeration. The import fills them from the x-synth vial size, storage temperature, and primary route when present; operators complete the rest before publishing. |
| Shelf life in days | Sealed and reconstituted, in days, used for inventory expiry. The catalog text stays for display (spec 006 §8). |
| Half-life in hours | Empty when the simulator cannot use it. The catalog text stays for display (spec 006 §8). |
| Product guide | Spec 006 §8, every text in English and Portuguese. A described dose range is not the member's dose. The former notice of FR-031 is not shown. |

### Formula component

| Attribute | Rule |
| --- | --- |
| Compounded product, name, quantity, unit | All four required |

### Supplier

| Attribute | Rule |
| --- | --- |
| Name | Unique in the group. Created when the item is recorded if it does not exist |

### Inventory item

| Attribute | Rule |
| --- | --- |
| Identifier, product, group | |
| State | Arriving, sealed, pre-reconstituted closed, in use, low, expired, empty, discarded. Low and expired are derived |
| Dates | Purchase, arrival, expected arrival, reconstitution, expected reconstitution, start, expiry |
| Total quantity, unit | |
| Remaining | Derived from the entries |
| Quantity mode | Mass + volume, or concentration + volume |
| Concentration per ml, total volume | |
| Dose per application, capsules per unit, dose per capsule, default dose | Depending on the form |
| Needs reconstitution, diluent volume, already reconstituted, arrived ready | |
| Nickname, supplier, batch, cost in dollars, storage note, notes | |
| Queue priority | Optional |
| Order item | Empty if it did not come from an order |
| Members who use it | At least the intent of who uses it |

### Reconstitution

A fact about the item, plus a usage log entry with zero quantity.

| Attribute | Rule |
| --- | --- |
| Item, chosen date, diluent volume, diluent type | The date is not forced to today |
| Concentration | Derived: total / volume |
| Expiry | Date + the product's reconstituted shelf life |

### Order

Only the attributes below are defined.

| Attribute | Rule |
| --- | --- |
| Identifier, group, date, amount in dollars | |
| Items | See order item |
| Linked protocol | Optional |
| State | Open, in transit, received, or cancelled |

### Order item

| Attribute | Rule |
| --- | --- |
| Order, product, quantity, cost in dollars | |
| Inventory item | Filled in on receipt |

### Protocol

| Attribute | Rule |
| --- | --- |
| Identifier, group, name, description, notes | Name required |
| Primary member | Required |
| State | Draft, active, paused, completed |
| Kind | Explicit protocol or ad-hoc cycle |
| Start, planned end, actual end | Actual end only on completion |
| Routine window, window time | Optional |
| Public link | See sharing |

### Protocol substance

| Attribute | Rule |
| --- | --- |
| Protocol, product, order | |
| Dose, unit | mcg, mg, g, ml, UI, capsule, tablet |
| Frequency | Daily, twice a day, 2 to 6 times per week, weekly, every two weeks, alternate days, every N days, as needed |
| Interval in days | When the frequency is every N days |
| Weekdays | Required for weekly, every two weeks, and N times per week |
| One or two times of day | The second can be empty |
| Cycle pattern | Continuous, fixed duration, on/off, custom |
| On days, off days, repetitions, custom definition | Depending on the pattern |
| Start offset | Days after the protocol start |
| Inventory item | Optional. Without it the substance is incomplete |
| Instructions, notes, active | |

### Use

The substance for one member.

| Attribute | Rule |
| --- | --- |
| Protocol, substance, member | |
| Inventory item | Can exist here even when the substance does not yet show the link |
| Dose, unit, frequency, interval, days, times, instructions | Can differ from the substance's |
| Cycle anchor date | To postpone or re-anchor |
| Route | |
| Site sequence | See sequence |
| Injection group | Empty if the shot is single |
| Active | |
| Needs schedule regeneration | Derived after a change |

### Phase

| Attribute | Rule |
| --- | --- |
| Use, order | |
| Dose, unit, frequency, interval, times | |
| End | Number of doses or date |
| Start, notes | |
| Weekdays | From the use, applied to the phase |

### Dose adjustment

Immutable.

| Attribute | Rule |
| --- | --- |
| Substance, previous dose, new dose, unit | |
| Previous frequency, new frequency | Empty if unchanged |
| Time | Optional |
| Reason | Titration up, titration down, side effect, tolerance, optimization, manual |
| Note, effective date | |

### Scheduled dose

Generated. Not a free-form record.

| Attribute | Rule |
| --- | --- |
| Use, local day, time | |
| Scheduled quantity, unit, practical quantity, practical unit | Practical derives from the concentration |
| Item, concentration | |
| Route, suggested site | |
| State | Pending, taken, rejected |
| Entry | Filled in when taken |
| Routine window | |

### Usage log entry

| Attribute | Rule |
| --- | --- |
| Identifier, item, member, quantity, unit, date | |
| Use | Empty for ad-hoc use |
| Note | Reconstitution uses zero quantity and a diluent note |
| Retroactive | Yes or no |
| Confirmed the scheduled dose | Yes or no |
| Injection group | Optional |

The person edits or deletes an entry. Deleting reverses its effect on the remaining quantity.

### Routine window

| Attribute | Rule |
| --- | --- |
| Name, start time, end time, order | Required. Initial windows: morning 00:00–12:00, afternoon 12:00–18:00, evening 18:00–24:00 |
| Group or member | A group's windows are the default for every member. A member's own windows replace the group's for that member |
| Protocol | Points at one window. A dose ends at its window's end |

Confirming or rejecting all doses of a window is behavior, not a stored attribute (FR-038).

### Injection group

| Attribute | Rule |
| --- | --- |
| Identifier, member, time | |
| Included uses | Two or more |
| Site | Only one, the injection's |
| Note | Optional |

### Injection site

| Attribute | Rule |
| --- | --- |
| Code, label | Initial list: abdomen, thigh, deltoid, and glute, each left and right, the same for everyone. The person can add more |
| Member | Empty for an initial site. A site the person adds belongs to that member |
| Map point | Position on the body map |

### Site sequence

| Attribute | Rule |
| --- | --- |
| Use, ordered site codes | The suggestion moves in this order |

### Weight record

| Attribute | Rule |
| --- | --- |
| Member, local day, weight in kg, note | One record per member and day |
| Photos | Derived count |

A photo does not change the weight.

### Progress photo

| Attribute | Rule |
| --- | --- |
| Weight record, file, angle, note | Angle: front, side, back. All three are available |
| Progress card | Derived for sharing, with no data from another group |

### Lab result

| Attribute | Rule |
| --- | --- |
| Member, collection date, source | Photo, PDF, or typed |
| File | Required if the source is not typed |
| Confirmed results | Any analyte, value, and unit. Total testosterone accepts ng/dL, ng/mL, and nmol/L |
| Origin | Typed, or confirmed from an automatic proposal |

### Lab result proposal

| Attribute | Rule |
| --- | --- |
| Member, lab file | Required |
| Proposed results | Sealed like other health data. Not a result and not counted as customer data until confirmed (NFR-004) |
| Created at, expires at | Expires 5 days after creation. Deleted when confirmed, discarded, or expired |

### News item

| Attribute | Rule |
| --- | --- |
| Title and summary in English and Portuguese, source, destination | The item links out and has no body of its own. Public feed and the same feed inside the account |
| Publish at | A future moment schedules the item |
| State | Draft, scheduled, published, withdrawn |
| Withdrawn at | Set when withdrawn (spec 003) |

### Notification

| Attribute | Rule |
| --- | --- |
| Group, type, moment, title, subtitle | |
| Known type | Protocol started, dose confirmed, item reconstituted, expiry, low stock |
| Reference | Protocol, item, or dose, when there is one |

### Alert preference

| Attribute | Rule |
| --- | --- |
| Account, device on | Yes or no |
| Time window, lead time | |

### Calendar token

| Attribute | Rule |
| --- | --- |
| Group, token, active | Feed without sign-in |
| Released fields | Time, substance, dose, and member. No health notes and no inventory |

### Protocol link

| Attribute | Rule |
| --- | --- |
| Protocol, public identifier, active | Revoking turns it off |
| What the visitor sees | Name, substances, doses, and times. No inventory, no health notes, no progress |

### Affiliate

| Attribute | Rule |
| --- | --- |
| Account, code, link | No coupon |
| Click | Moment and affiliate. No health data |
| Commission | Created when someone signs up through the link. Amount, origin, moment. States: pending, approved, rejected, paid. A rejected commission requires a rejection reason |
| Payout | Requested amount. States: requested, approved, rejected, paid. A rejected payout requires a rejection reason. A paid payout requires the payment moment and an external reference |

### Feedback

| Attribute | Rule |
| --- | --- |
| Stars | Optional, 1 to 5 |
| Category | Bug, suggestion, general use, or other. Default: other |
| Message | Required |
| Contact | Optional. Default: the person allows contact. The e-mail shown is the account's and is not editable in this form |
| Moment | When it was sent |

### Saved calculation

| Attribute | Rule |
| --- | --- |
| Name | Optional |
| Kind | Simple or blend |
| Moment | When it was saved |
| Result | Units per dose and, for a blend, the split |
| Delete | The person removes the calculation |
| Where it lives | In the account |

### Legal acceptance

| Attribute | Rule |
| --- | --- |
| Account, document, version, accepted at | One row per accepted version. Document: terms or privacy. Required before using the account |
| New version | A newly published version blocks the app until the person accepts it. Earlier rows stay as history |

### What is not a stored entity

Adherence, the simulator curve, the period's spending, and the site suggestion are calculations over the entities above.

## 9. Health data and privacy

- **Data involved:** body profile and health notes, member identities, protocols, doses, injection sites, progress photos, lab results and files, inventory cost and supplier. An affiliate click carries no health data.
- **Who can see it:** the owner sees the whole group. A linked member sees and changes only their own doses and their own progress. The visitor of a shared protocol sees name, substances, doses, and times, without inventory, health notes, or progress. Anyone outside the group sees nothing.
- **At rest and in transit:** encrypted in transit. Health profile, doses, photos, notes, lab results, and files encrypted at rest. The design chooses the mechanism. Health data follows the United States laws that apply to patient health data. Database and files are in the eastern United States.
- **Retention and deletion:** data lasts while the account or the member exists. The account owner can export it first (FR-049). Deleting an account or a member follows NFR-002. Discarding an item takes the vial out of circulation and keeps the usage history until the member or the account is deleted.
- **Advice:** catalog, calculator, and simulator do not tell the person what to take.

## 10. Edge cases and errors

- Second cycle of the same substance and member: refused, no partial data.
- Weekly or every-two-weeks schedule with no day: does not enter the schedule.
- Empty, expired, discarded, or unopened item: no future dose.
- Not enough inventory for the dose: the confirmation is refused and the dose stays pending; the remaining never goes negative.
- Undoing a confirmation without the original entry: refused.
- A photo on the same day does not change the weight.
- A completed protocol does not return to active through an inventory edit.
- Extraction or text reading with no usable response: the form opens empty and the person fills it in by hand.
- Invitation already used or revoked: does not link again.
- Revoked protocol link: does not open.

## 11. Open questions

Settled by the owner on 2026-11-28: the MVP includes the store client and installable web app, orders, news, affiliates, routine stack, combined injection, assumed dose, lab results by photo or PDF, English and Portuguese, cost in dollars also shown in reais, and sign-in by e-mail and by Google.

Settled by the owner on 2026-11-29: x-nurse is free for now. No price, no cap, no checkout. Billing stays out of this spec.

Settled by the owner on 2026-11-29, in the domain wizard: linked member only on their own doses and their own progress; public link with name, substances, doses, and times; calendar with time, substance, dose, and member; discarding keeps the history; saved calculation in the account; initial time zone from the device; PTAX every hour; initial catalog from another app by the same authors; order open, in transit, received, or cancelled; initial sites in the four pairs, with additions; combined injection with site and note; lab result with any confirmed analyte; news with only the five fields; commission at sign-up through the link.

Nothing is open in this spec.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-11-28 | Created. MVP = mapped domain; defects found in the survey do not become rules; what was not exercised stays out or open. | Eduardo Almeida |
| 2026-11-28 | Owner includes store, billing, cap, orders, news, affiliates, stack, combined injection, assumed dose, lab results, and two languages. Catalog of data entities. Paid-screen attributes stay open. | Eduardo Almeida |
| 2026-11-29 | Owner: the product is free for now. Price, cap, checkout, plan, subscription, and coupon are removed. News, map, sequence, and the three photo angles are unlocked. | Eduardo Almeida |
| 2026-11-29 | Concentration and blend calculators, route in the comparison, and feedback fields. Where the saved calculation is stored is still open. | Eduardo Almeida |
| 2026-11-29 | Owner closes the domain questions in the wizard. Nothing open in this spec. | Eduardo Almeida |
| 2026-11-29 | Owner: health data follows US law for patient data; database in the eastern US; the group passes to the oldest member account. | Eduardo Almeida |
| 2026-11-29 | Owner marks the spec Approved. | Eduardo Almeida |
| 2026-11-29 | Translated to English with the same requirement IDs. The dose unit stays UI. | Eduardo Almeida |
| 2026-11-30 | Implementation started at T-001. | Eduardo Almeida |
| 2026-12-06 | Amendment from decision 0005 and specs 005 and 006 (XNU-33), approved by the owner: store client moved to the later mobile app (FR-043, goals); catalog follows spec 006 §8 with five types and inventory defaults (FR-005, §8); copied-text non-goal adjusted to the owner's import decision | Claude for Eduardo Almeida |
| 2026-12-06 | Owner: shelf life in days for expiry and half-life in hours for the simulator, next to the catalog texts (XNU-35 gaps) | Eduardo Almeida |
| 2026-12-06 | Amendment from the ASVS Level 2 checklist (XNU-36), approved by the owner: active sessions on the account screen (FR-048) and data export (FR-049) | Claude for Eduardo Almeida |
| 2026-12-06 | Accepted decision 0007: the member cycle estimate stays on the member (FR-050) and the product record names every matched citation (FR-051) | Eduardo Almeida |
| 2026-12-10 | SARMs and supplies are imported, and a stack is an informative entity rather than a product (spec 006, FR-024) | Grok for Eduardo Almeida |
| 2026-12-11 | Owner answered the data-model gaps (decision 0019): account sign-in attributes, routine windows of group and member, member injection sites, sealed lab result proposals, news item fields, affiliate decision fields, versioned legal acceptance, and four required formula component attributes. | Claude Code for Eduardo Almeida |
| 2026-12-16 | Amendment from decision 0019 item 19 (XNU-176): FR-040 spells out the sealed lab result proposal lifecycle — read on our backend, kept sealed at most 5 days, deleted on confirm, discard, or expiry, origin recorded on the confirmed result, operator access only through a reveal — with AC-040.2 and AC-040.3. | Kimi for Eduardo Almeida |
| 2026-12-16 | Amendment from decision 0019 item 20 (XNU-177): FR-038 spells out the routine window lifecycle — the initial group windows with their times, the member override, the protocol pointing at one window, the dose deriving its window from the protocol or from its due time, and the assume-taken close at the window end replacing the decision 0010 end-of-day default for doses with a window — with AC-038.2 and AC-038.3. | Kimi for Eduardo Almeida |
| 2026-12-19 | Amendment In Review with spec 022 (XNU-222): FR-050 keeps the decision 0007 arithmetic. After approval, the estimate may start from the imported x-synth dose and reference prices, and from the member's own protocol and stock item, preview without saving, and list saved estimates. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Amendment for spec 023: FR-031 drops the fixed notice and keeps the rule that a described dose range is not the member's dose. | Grok for Eduardo Almeida |
| 2026-12-22 | Spec 025: the signed-in platform may suggest a prescription. A suggestion is not an acceptance. | Grok Build for Eduardo Almeida |
| 2026-12-30 | The owner reported that an account could not be created with Google (XNU-559): AC-001.3 puts Google on the sign-up screen too, with the invite code | Claude Code for Eduardo Almeida |
| 2026-12-31 | The owner reported that sign-in and sign-up with Google do not work on the site (XNU-574): AC-001.2 and AC-001.3 are unchanged; T-137 gives Google the origin of the page | Claude Code for Eduardo Almeida |

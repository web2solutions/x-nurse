# Spec 012: Customer area coming-soon modules

- **Status:** Approved
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-13
- **Last updated:** 2026-12-13
- **Related:** [001 MVP domain](../001-dominio-mvp/spec.md) (the domain source: FR-010, FR-017,
  FR-021, FR-023, FR-030, FR-034, FR-035, FR-040, FR-042, FR-045), decision 0005, decision 0011,
  decision 0025

Approved by the owner's direct order of 2026-12-13: "TERMINE TODAS AS AREAS MARCADAS COMO EM
BREVE. IMPLEMENTAÇÃO COMPLETA. PONTA A PONTA." The five customer-area routes that render an
"Em breve" placeholder — Protocolos, Progresso, Exames, Pedidos e gastos, Compartilhar — become
real modules, each one end to end: database, API, screens, seed data, and tests.

## 1. Problem

The signed-in customer sees five navigation entries that open a placeholder page. The domain
for those areas is already specified in spec 001, but nothing is implemented, so the person
cannot manage their protocols beyond the Agenda list, cannot record body progress with photos,
cannot file lab results, cannot track orders and spending, and cannot share a protocol or the
agenda with someone who cares for them.

## 2. Goals

- Every "Em breve" route of the customer area renders a working module backed by the real API
  and database, and the navigation shows no coming-soon badge.
- Each module implements the slice of the spec 001 domain listed below, with the privacy and
  encryption rules of 001/NFR-001 and decision 0005.

## 3. Non-goals

The following spec 001 requirements stay out of this feature and keep their place in spec 001:

- Automatic reading of lab result files and sealed lab result proposals (001/FR-040, the
  automatic part; 001 §8 Lab result proposal). Files are stored; values are typed by the person.
- The free-text protocol interpreter (001/FR-026) and titration phases (001/FR-016).
- The multi-substance protocol composition of 001/FR-011: a protocol remains bound to one
  inventory item, as the current Agenda model already implements.
- Injection-site map and sequences (001/FR-022, FR-044), combined injection (001/FR-039), and
  the concentration simulator (001/FR-024).
- A derived progress card for sharing (001 §8 Progress photo); sharing covers the protocol link
  and the calendar token.
- News (001/FR-036) and the store client.
- The English copy of the customer area (001/FR-041): the customer area is Portuguese-only
  today, and these modules follow it.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Person with the account that created the group | Manages every module for the whole group |
| Member with an account | Invited person linked to a member | Sees and changes only their own progress and their own lab results (decision 0011) |
| Link visitor | Someone who opens a shared protocol or calendar link | Sees only what the link releases, without an account |

## 5. User scenarios

### Scenario 1: Protocol detail and adjustment

1. The owner opens Protocolos and sees every protocol of the group with its state.
2. They open one, add a description, notes, and the planned end, and see the adherence of the
   last 30 days and for how long the linked item lasts.
3. They edit the dose with the reason "titration up". The adjustment is recorded and listed in
   the detail.

### Scenario 2: Weight record with photos

1. The owner opens Progresso, picks a member, and records the day's weight with a note.
2. They attach front, side, and back photos. The weight does not change.
3. They select three photos and compare them side by side.

### Scenario 3: Lab result filed by hand

1. The owner opens Exames and adds a result: member, collection date, the PDF of the exam, and
   the analytes they type — name, value, unit.
2. Total testosterone is only accepted in ng/dL, ng/mL, or nmol/L.
3. Later they open the result, check the values, and download the file.

### Scenario 4: Order received into inventory

1. The owner opens Pedidos e gastos and registers an order with two items and their costs.
2. They mark it in transit, then received. Each item appears in the inventory in the arriving
   state, linked to the order item.
3. The spending view shows the month and the year totals in dollars and in reais at the current
   PTAX rate.

### Scenario 5: Sharing a protocol and the agenda

1. The owner opens Compartilhar, generates the read-only link of a protocol, and sends it.
2. A visitor without an account opens the link and sees the protocol's name, substance, dose,
   and times — nothing of inventory, health notes, or progress.
3. The owner generates the calendar token; the public feed shows the next seven days with time,
   substance, dose, and member. Revoking kills both links.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A protocol gains a description (up to 500 characters), notes (up to 1000), and an optional planned end. The person edits them while the protocol is not completed. Notes are sealed at rest like dose notes. | Must |
| FR-002 | The Protocolos page lists every protocol of the group — name, product, member, item and batch, dose, frequency, times, state, start, and end — with a state filter, and runs the lifecycle actions of 001/FR-010: activate a draft, pause, resume, complete, delete, and reuse a completed protocol as a new draft. | Must |
| FR-003 | Each protocol shows its adherence (001/FR-021): scheduled, taken, and skipped doses of the last 30 days with the taken percentage, and how many days the linked item's remaining quantity lasts at the current daily dose. | Must |
| FR-004 | Saving a protocol edit that changes the dose or the frequency records a dose adjustment (001/FR-017): previous and new dose, previous and new frequency when it changes, reason (titration up, titration down, side effect, tolerance, optimization, or manual), an optional note, and the effective date. The detail lists the adjustments, newest first. | Must |
| FR-010 | A weight record holds a member, a local day, the weight in kilograms, and a note. There is one record per member and day; saving again replaces it. Deleting removes the record and its photos. The note is sealed at rest. | Must |
| FR-011 | A progress photo attaches to an existing weight record, with an angle (front, side, or back), a file (JPEG, PNG, or WebP, up to 5 MB), and an optional note. Attaching a photo never changes the saved weight. The person deletes a single photo. File bytes are sealed at rest. | Must |
| FR-012 | The person compares two to four photos side by side, each labeled with its day and angle. | Must |
| FR-013 | The Progresso page offers a member picker (the owner picks any member; a linked member sees only themselves), a weight chart ordered oldest to newest, the record list with photo counts, and the actions of FR-010 to FR-012. | Must |
| FR-020 | A lab result holds a member, a collection date, and a source: photo, PDF, or typed. The file is required when the source is not typed (JPEG, PNG, WebP, or PDF, up to 5 MB). A result carries at least one analyte; any analyte name is accepted, with a value and a unit. An analyte named total testosterone accepts only ng/dL, ng/mL, or nmol/L. Values are sealed at rest. No screen or record carries course-of-action text. | Must |
| FR-021 | The Exames page lists the results of a member, newest first, with date, source, and analyte count. The detail shows the analyte table and the file, replaces the analytes on edit, and deletes the result with its file. The file downloads through a short-lived signed grant. | Must |
| FR-030 | An order has a date, one to twenty items (a published catalog product, a quantity, and a cost in dollars each), and a state: open, in transit, received, or cancelled. The amount is the sum of the item costs. Open becomes in transit or cancelled; in transit becomes received or cancelled; received and cancelled are final. Only the owner manages orders. | Must |
| FR-031 | Receiving an order creates, for each order item, an inventory item in the arriving state, linked to the order item, with the item's quantity and cost (001/FR-034). The arriving item does not open an ad-hoc cycle. | Must |
| FR-032 | The spending view sums, in dollars, the non-cancelled orders and the inventory item costs: the current month, the current year, and a month-by-month breakdown of the year (001/FR-035). An inventory item gains an optional cost in dollars. | Must |
| FR-033 | Order and item costs are recorded in dollars and shown with the conversion to reais at the most recent PTAX rate available to the product, with the rate's moment (001/FR-042). When no rate exists, the reais figure is hidden and the screen says why. | Must |
| FR-040 | The owner generates and revokes a read-only public link to a protocol, at most one active link per protocol (001/FR-030). The visitor sees the protocol's name, substance, dose, frequency, and times — no inventory, no health notes, no progress, no member identity. A revoked link does not open. | Must |
| FR-041 | The owner generates and revokes a public calendar token for the group, at most one active at a time (001/FR-045). The public feed shows the group's schedule for the next seven days: time, substance, dose, and member name. No health notes and no inventory. | Must |
| FR-042 | The Compartilhar page lists the protocol links with their state and the calendar token, copies each public address, and revokes or regenerates them. | Must |

### Acceptance criteria

- **AC-001.1** — Given an active protocol, when the owner saves a description, notes, and a
  planned end, then a later read returns them; when the protocol is completed, then editing them
  is refused.
- **AC-001.2** — Given stored protocol notes, when the database is read directly, then the notes
  column holds a sealed envelope, never the plaintext.
- **AC-002.1** — Given protocols in draft, active, paused, and completed states, when the owner
  opens Protocolos, then each shows its state and only the actions its state allows, and reuse
  of a completed protocol creates a draft copy.
- **AC-003.1** — Given a protocol with 30 scheduled doses in the last 30 days, of which 24 were
  taken and 6 rejected, when the owner opens its adherence, then the taken percentage is 80 and
  the counts are 30, 24, and 6.
- **AC-004.1** — Given an active protocol at 0,5 mg daily, when the owner edits the dose to 1 mg
  with the reason titration up, then an adjustment records 0,5 → 1 mg, the reason, and the local
  day, and it appears first in the detail.
- **AC-010.1** — Given a member, when the owner saves 80,5 kg with a note for a day and saves
  again for the same day, then one record exists with the second weight, and its photos are
  unchanged.
- **AC-010.2** — Given a record with photos, when the owner deletes the record, then the record
  and its photos are gone and a later read is empty.
- **AC-011.1** — Given a saved weight, when the owner attaches a front photo, then the record
  keeps the same weight and the photo opens through its grant; when the grant is expired or
  belongs to another group, then the file does not open.
- **AC-012.1** — Given four photos, when the owner selects three, then the comparison shows the
  three side by side with day and angle; selecting one or five is refused on the screen.
- **AC-013.1** — Given a linked member with an account, when they open Progresso, then they see
  only their own records; when they ask the API for another member's records, then the answer
  contains only their own.
- **AC-020.1** — Given a typed result with two analytes, when the owner saves it, then the list
  shows the date, the typed source, and two analytes, and the values in the database are sealed.
- **AC-020.2** — Given an analyte named total testosterone with the unit mg/dL, when the owner
  saves, then the result is refused naming the unit; with ng/dL, ng/mL, or nmol/L it is saved.
- **AC-020.3** — Given a PDF result, when the owner deletes it, then the result, its analytes,
  and its file are gone.
- **AC-021.1** — Given a result with a file, when the owner opens the detail, then the file
  downloads through a grant; a visitor without the grant cannot open it.
- **AC-030.1** — Given an open order with two items, when the owner marks it received, then the
  state is received and two inventory items exist in the arriving state, each linked to its
  order item, and no ad-hoc cycle is created.
- **AC-030.2** — Given a received or cancelled order, when the owner tries any state change,
  then it is refused.
- **AC-032.1** — Given orders and inventory costs in the current month and earlier in the year,
  when the owner opens spending, then the month total, the year total, and the month's row in
  the breakdown match the sums, and cancelled orders count nothing.
- **AC-033.1** — Given a recorded PTAX rate, when the owner opens Pedidos e gastos, then each
  dollar figure also shows reais at that rate with its moment; given no rate, then only dollars
  show with the explanation.
- **AC-040.1** — Given a shared protocol, when a visitor without an account opens the link, then
  they see the name, substance, dose, frequency, and times, and nothing else of the group; when
  the owner revokes it, then the link stops opening.
- **AC-041.1** — Given an active calendar token, when a visitor opens the feed, then they see
  the next seven days with time, substance, dose, and member, and no inventory or health data;
  when the token is revoked, then the feed stops answering.
- **AC-042.1** — Given an owner and a linked member, when the member opens Compartilhar or
  Pedidos e gastos, then the management actions are refused to them.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Health data is sealed at rest (001/NFR-001): protocol notes, dose adjustment notes, weight notes, lab result values, and uploaded file bytes. Every table is behind the group's row-level security. | Direct database read shows envelopes; a cross-group read returns nothing |
| NFR-002 | A linked member with an account touches only their own progress and lab results; orders, spending, and sharing management are owner-only. Public routes release only the fields of FR-040 and FR-041. | Authorization tests per route |
| NFR-003 | The screens meet WCAG 2.1 AA (decision 0005): labeled fields, real buttons, focus visible, status and alert roles. | Accessibility review and e2e markup checks |
| NFR-004 | Numbers and dates render in pt-BR (decimal comma, dd/mm/aaaa) through Intl formatting; screen copy is Portuguese. | e2e assertions on rendered values |
| NFR-005 | Uploads accept JPEG, PNG, WebP, and (for exams) PDF up to 5 MB; the request body cap stays bounded and oversized bodies get 413. | Validation tests |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Dose adjustment | Immutable record of a dose or frequency change (001 §8 Dose adjustment) |
| Weight record | One per member and local day, with note and photos (001 §8 Weight record) |
| Progress photo | Front, side, or back photo of a weight record (001 §8 Progress photo) |
| Lab result | Member's exam: collection date, source, file, confirmed analytes (001 §8 Lab result) |
| Order | Purchase with items and state open, in transit, received, cancelled (001 §8 Order) |
| Order item | Product, quantity, cost in dollars; links the inventory item on receipt |
| Protocol link | Public read-only identifier of a protocol (001 §8 Protocol link) |
| Calendar token | Public identifier that releases the group's schedule (001 §8 Calendar token) |
| Group file | An uploaded file stored sealed, opened through a signed grant |

## 9. Health data and privacy

- **Data involved:** protocol notes and adjustments, weight records and notes, progress photos,
  lab result values and files, orders and costs, member names on public feeds.
- **Who can see it:** the owner sees the whole group; a linked member sees only their own
  progress and lab results; a link visitor sees only what FR-040 and FR-041 release; anyone
  outside the group sees nothing. Orders, spending, and sharing management are owner-only.
- **At rest and in transit:** encrypted in transit. Protocol notes, adjustment notes, weight
  notes, lab values, and file bytes are sealed at rest with the health-field key ring
  (decision 0012, 0025).
- **Retention and deletion:** deleting a weight record removes its photos; deleting a lab
  result removes its file; account deletion follows 001/NFR-002 through the group cascade.

## 10. Edge cases and errors

- A photo attached to a day without a weight record is refused: the weight comes first.
- Receiving an order twice is refused: the state is already received.
- A second active protocol link for the same protocol returns the existing one.
- A second calendar token generation revokes and replaces the previous one.
- An order whose product was archived still reads; only published products enter new orders.
- A grant from another group, or an expired grant, does not open the file.
- A lab result file above 5 MB, or of another type, is refused with the field named.

## 11. Open questions

None. Approved by the owner's direct order of 2026-12-13.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-13 | Created and approved by the owner's direct order | Kimi for Eduardo Almeida |

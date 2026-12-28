# Spec 025: Personal prescription suggestions

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-22
- **Last updated:** 2026-12-28
- **Related:** constitution VI, 001, 003, 005, 006, 007, 008, 009, 014, 016, 017, 020, 021, 022, 023, decisions 0007, 0011, 0032, 0036, 0037, 0040, XNU-290, XNU-315

> On 2026-12-22 the owner banned the former rule that the product does not prescribe,
> and asked the product to suggest prescriptions. A suggestion is not an acceptance.
> The member may accept. Spec 024 is already the faster-verification work, so this
> feature is 025.

## 1. Problem

The customer area calculates targets, diets, training loads, and cycle estimates, and
the screens say those results are not a prescription. The member cannot accept a
suggested plan. A Coach who already supervises a client cannot suggest that plan on
the platform. A credentialed professional can read granted nutrition and cannot
suggest. Professional sign-up is public, and credentialing assumes one country's
councils.

## 2. Goals

- The signed-in member sees the platform's prescription suggestion for the day.
- Showing a suggestion writes no diet, protocol, plan, agenda, stock, order, or diary.
- The member can accept or dismiss a suggestion. Only acceptance writes the accepted part.
- A Coach adds a client by invitation. The client consents. The Coach then suggests and supervises.
- A credentialed professional with access in force suggests a prescription to that member.
- Backoffice operators invite, credential, and manage professional accounts.
- Suggestions use stored records and catalog values. A missing value stays missing.

## 3. Non-goals

- Diagnosing a condition, or turning a lab, a blood-pressure value, or a ketone value into a course of action.
- Suggesting Detox on its own.
- Inventing a dose, a price, a duration, or a nutrient.
- Refusing a diary food because it does not fit the suggested diet.
- A personal suggestion for a visitor who is not signed in.
- Catalog curation by professionals before production.
- Anamnesis.
- Hosted migrate or seed.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | Signed-in person aged 21 or older | See suggestions, accept, or dismiss |
| Coach | Customer account that owns a supervision group | Invite a client, suggest, and supervise after consent |
| Client | Member who consented to a Coach | See the Coach suggestion and keep their own records |
| Professional | Physician, nutrologist, nutritionist, or personal trainer | Suggest to a member with access in force |
| Operator | Backoffice support or super admin | Invite, credential, and manage professionals |
| Visitor | Not signed in | No personal suggestion |

## 5. User scenarios

### Scenario 1: The day's suggestion

1. The member opens Hoje and sees the platform suggestion: target, diet or menu, training, and dose when those values exist.
2. The screen says the suggestion has not been accepted.
3. The active diet, protocols, plan, agenda, stock, and diary are unchanged.

### Scenario 2: Acceptance

1. The member accepts the nutrition part.
2. The suggested diet becomes the active diet and the suggested target is stored as accepted.
3. The diary is unchanged and no meal is logged.

### Scenario 3: Coach

1. The Coach invites a client by e-mail.
2. The client consents. Their existing records stay on their account.
3. The Coach suggests a prescription. The client sees the Coach's name and may accept or dismiss.
4. Without consent, the Coach's suggestion is refused as not found.

### Scenario 4: Professional

1. An operator sends an invitation with kind, country, authority, and number.
2. The professional signs in with the customer session of 032. Public sign-up is refused.
3. After approval and a member grant in force, the professional suggests a prescription.
4. The professional cannot accept for the member. A granted nutrition write follows spec 033. The suggestion itself does not write the diary, the plan, the target, the protocol, or the dose.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Hoje shows the signed-in member the platform prescription suggestion for the local day. The suggestion may name the daily target, the active or suggested diet and that diet's menu, the training day of the active plan, and a dose. The screen says the suggestion has not been accepted. | Must |
| FR-002 | Showing a suggestion writes no active diet, protocol, training plan, agenda dose, stock, order, or diary entry. | Must |
| FR-003 | The member can accept or dismiss an open suggestion. Only the member's acceptance writes. Dismissing writes nothing except the suggestion state. | Must |
| FR-004 | Accepting the nutrition part sets the suggested diet as the active diet when a diet is named, and stores the suggested target as accepted. The diary is unchanged and no meal is logged. | Must |
| FR-005 | Accepting the training part writes the suggested loads as the plan targets. Set inputs stay empty. | Must |
| FR-006 | Accepting the dose part writes the suggested dose and frequency onto the open protocol of that substance that belongs to the accepting member. A protocol of another member, or of another substance, never changes. When more than one open protocol of the member matches the substance, acceptance is refused and nothing is written. With no matching protocol, acceptance creates a draft named after the substance and does not activate it. Pending doses follow the existing active-protocol and stock rules. Stock falls only when a dose is confirmed. | Must |
| FR-007 | A missing value refuses acceptance of that part and names the missing field. Another part may still be accepted. | Must |
| FR-008 | A platform dose suggestion uses the dose already recorded on the member's protocol; otherwise the catalog common dose when it is one value; otherwise the low end of the published range, with the range visible. A frequency range stays a visible choice. A missing price stays missing. The fixture 500 mcg, daily, 28 days, 10 mg, 50 USD remains 14 mg, 2 vials, and 100 USD. | Must |
| FR-009 | A customer account may declare the Coach role. The Coach invites a client by e-mail. The client joins the supervision group only after consent. Without consent the Coach cannot suggest or supervise. | Must |
| FR-010 | A consenting client keeps their household group and their existing records. Those records are not merged into the Coach's stock. | Must |
| FR-011 | After consent, the Coach may suggest a prescription and may read the suggestion, the acceptance, the dismissal, and the nutrition, training, dose, and agenda records needed to supervise. Supervision does not write those records. | Must |
| FR-012 | The client may withdraw consent. The Coach then cannot make a new suggestion. An earlier suggestion stays visible to the client until accepted or dismissed. | Must |
| FR-013 | A household owner who has not declared the Coach role, and who only has dependent, partner, or child members, does not gain Coach suggestion. | Must |
| FR-014 | A professional kind is physician, nutrologist, nutritionist, or personal trainer. The credential stores kind, country, authority, and number. There is no closed list of Brazilian councils. | Must |
| FR-015 | An operator invites a professional, credentials the account, and manages it: approve, refuse, suspend, reactivate, correct the credential, resend, and revoke the invitation. Each step is audited. The professional does not open the account by public sign-up. The invitation is single-use and expires. | Must |
| FR-016 | An account without an accepted invitation and an approved credential cannot suggest. An operator sees the credential and the account state, and does not see diary, dose, suggestion, or the member the professional follows. | Must |
| FR-017 | An approved professional with access in force may read what the suggestion needs and may write a prescription suggestion for that member. The suggestion does not accept and does not write diary, plan, target, protocol, or dose. | Must |
| FR-018 | The member sees who suggested: the platform, the Coach, or the professional, with name, kind, country, and authority when those exist. The member may accept or dismiss. | Must |
| FR-019 | Ended, expired, or suspended professional access stops a new suggestion. The member still sees an earlier suggestion until accepting or dismissing it. Each professional suggestion is recorded in the access history. Each Coach suggestion is recorded in the history the client sees. | Must |
| FR-020 | A Coach without consent, or a professional without access, receives not found. Another account does not read the suggestion. | Must |
| FR-021 | The suggestion never diagnoses, never uses a lab as a course of action, never suggests Detox on its own, and never invents a price. | Must |
| FR-022 | One member's test data feeds only that member's suggestion. Export and deletion include that member's suggestions and acceptances. | Must |
| FR-023 | A suggestion that carries a dose names its substance, and the screen shows that name beside the dose. A platform suggestion also points to the member's protocol the dose was read from, and acceptance writes only to that protocol. A dose without a substance can be stored and read, and its dose part cannot be accepted (FR-007). | Must |
| FR-024 | Accepting is one unit: every requested part and the record of the acceptance are written together, or nothing is written. Two concurrent acceptances of one suggestion apply it once. Concurrent acceptances of different suggestions of one member run one after the other. Acceptance uses the suggestion the member was shown, not a recomputed one: each suggestion carries a version of its content, the acceptance sends it, and a different stored version refuses. | Must |
| FR-025 | When acceptance is refused, the screen says so and names what is missing. | Must |

### Acceptance criteria

- **AC-001.1** — Given a signed-in member with a stored target, when Hoje opens, then the platform suggestion is visible and the screen says it has not been accepted.
- **AC-002.1** — Given that suggestion, when the member only opens Hoje, then the active diet, protocols, plan, pending doses, stock, and diary are the same as before.
- **AC-003.1** — Given an open suggestion, when the member dismisses it, then the records of AC-002.1 stay the same and the suggestion is no longer open.
- **AC-004.1** — Given a nutrition suggestion that names a diet, when the member accepts that part, then that diet is active and the diary of the day is unchanged.
- **AC-005.1** — Given a training suggestion with a load, when the member accepts that part, then the plan target shows that load and the next set input is empty.
- **AC-006.1** — Given a dose suggestion and no protocol, when the member accepts that part, then a draft protocol holds the dose and no pending dose is created.
- **AC-006.2** — Given a household with two members who each have an open protocol, when one accepts a dose, then only that member's protocol of that substance changes.
- **AC-006.3** — Given a member with open protocols of two substances, when the member accepts a dose of the older one, then the newer protocol is unchanged.
- **AC-006.4** — Given two open protocols of the member that match the substance, when the member accepts the dose, then acceptance is refused and neither changes.
- **AC-007.1** — Given a dose suggestion with no dose, when the member accepts the dose part, then acceptance is refused and the missing field is named.
- **AC-008.1** — Given the typed fixture of 001/AC-050.1, when the estimate is read, then the result is still 14 mg, 2 vials, and 100 USD.
- **AC-009.1** — Given a Coach invitation, when the client has not consented, then the Coach's suggestion is refused as not found.
- **AC-010.1** — Given a client with a saved diary entry, when the client consents, then that entry is still on the client's account.
- **AC-011.1** — Given consent in force, when the Coach suggests, then the client sees the Coach's name and the suggestion is not accepted.
- **AC-012.1** — Given consent withdrawn, when the Coach suggests again, then the answer is not found.
- **AC-013.1** — Given a household owner who is not a Coach, when that owner suggests to a dependent, then the answer is not found.
- **AC-014.1** — Given an invitation whose kind is outside the four kinds, when the operator sends it, then it is refused.
- **AC-015.1** — Given no invitation, when a visitor posts the former public professional sign-up, then the account is not created.
- **AC-015.2** — Given an operator invitation, when the professional signs in as a customer, then the registration exists and stays unable to suggest until approval.
- **AC-016.1** — Given a support operator, when the operator lists professionals, then the response has the credential and no diary, dose, or suggestion.
- **AC-017.1** — Given an approved professional with access in force, when the professional suggests, then the member sees the suggestion and the member's protocol is unchanged.
- **AC-018.1** — Given a professional suggestion, when the member opens it, then the professional's name and kind are visible.
- **AC-019.1** — Given access ended, when the professional suggests again, then the answer is not found.
- **AC-020.1** — Given two members, when one reads suggestions, then the other's suggestion is absent.
- **AC-021.1** — Given a member whose stored goal would otherwise suggest a diet, when the platform suggestion is read, then it does not name Detox and does not name a diagnosis.
- **AC-022.1** — Given a member suggestion, when another signed-in account requests it, then the answer is not found.
- **AC-023.1** — Given a dose suggestion without a substance, when the member accepts the dose part, then acceptance is refused, `substance` is named, and no protocol changes.
- **AC-023.2** — Given a professional with access in force, when the professional suggests a substance and a dose on the screen, then the member sees both and accepting creates the draft of that substance.
- **AC-024.1** — Given a suggestion with nutrition and a training load and no training plan, when both parts are accepted in one request, then acceptance is refused and the active diet is unchanged.
- **AC-024.2** — Given two concurrent acceptances of the same dose, when both finish, then exactly one draft protocol exists.
- **AC-024.3** — Given two open suggestions of the same substance and no protocol of it, when both are accepted at the same time, then both are accepted and exactly one draft protocol exists.
- **AC-024.4** — Given two open suggestions that each carry a diet and a dose, when both are accepted at the same time with their parts in opposite order, then both are accepted.
- **AC-024.5** — Given Hoje open with a suggestion that another device then changes, when the member accepts a part on the first screen, then nothing is applied, the screen says the suggestion changed, and it shows the new values.
- **AC-025.1** — Given a refused acceptance, when the member stays on Hoje, then the screen names the missing value.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Suggestions, acceptances, Coach links, and professional credentials are isolated by account. | Isolation test on real Postgres |
| NFR-002 | Health suggestion text is not written to application logs. | Log assertion |
| NFR-003 | The customer screens of this spec stay in the language those screens already use. | Screen read |
| NFR-004 | The body of a suggestion (diet, target, menu, training, substance, and dose) is sealed at rest with the health-field envelope of 002/T-114. A readable body written before this rule is sealed without losing it. | Store test that reads the raw row; test that an older row is sealed and still opens |

## 8. Domain terms

| Term | Meaning |
| --- | --- |
| Suggestion | A proposed prescription that the member has not accepted. |
| Acceptance | The member's act that writes the accepted part. |
| Coach | A customer who supervises clients who consented. |
| Credential | Kind, country, authority, and number checked by an operator. |

## 9. Health data and privacy

- **Data involved:** targets, diets, menus, training plans, doses, protocols, suggestions, acceptances, Coach consent, professional credential.
- **Who can see it:** the member; the Coach after consent; the professional after access in force; the operator only the credential and account state.
- **At rest:** the suggestion body is sealed with the health-field envelope (NFR-004, decision 0040). Author name, state, accepted parts, and times stay readable because the lists filter and sort by them. The accepted target and load are stored like the recorded targets and routine loads they become.
- **Retention and deletion:** suggestions and acceptances leave with the member account. Ending consent or access stops new reads.

## 10. Edge cases

- A frequency range stays visible until the member chooses a rate.
- A catalog phrase the estimate cannot read stays visible and is not turned into a dose.
- An existing professional account without kind, country, or authority cannot suggest until the operator completes the credential.
- Public sign-up of a professional is refused.

## 11. Open questions

None. On 2026-12-22 the owner approved the plan: suggest, do not treat a suggestion as acceptance, let the member accept, add Coach and the four professional kinds, credential by country and authority, and let operators invite and manage professionals.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-22 | Created and approved from the owner's plan. Status Approved. | Grok Build for Eduardo Almeida |
| 2026-12-22 | Implemented. API tests and e2e on real Postgres prove suggestion, acceptance, Coach consent, and operator invitation. Status Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | The owner asked to resolve every finding of the onboarding audit (XNU-315). FR-006 names the member and the substance; added FR-023 to FR-025, NFR-004, and their criteria. The safe defaults chosen here (refuse an ambiguous or unnamed substance; seal the body) stand unless the owner reverses them. Status stays Done. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Review of the audit pull request (XNU-315): different suggestions of one member are accepted one after the other (FR-024, AC-024.3, AC-024.4). Status stays Done. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Second review of the audit pull request (XNU-315): the acceptance names the version the member saw (FR-024, AC-024.5). | Claude Code for Eduardo Almeida |
| 2026-12-27 | Invitation step 2 and AC-015.2 follow specs 032 and 033, approved 2026-12-25: the professional uses the customer session. | Grok Build for Eduardo Almeida |
| 2026-12-28 | Scenario 4: a granted nutrition write follows spec 033; the suggestion itself does not write the member's records. | Cursor for Eduardo Almeida |

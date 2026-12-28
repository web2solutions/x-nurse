# Spec 021: Professional access, barcode, and meal photo

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-28
- **Related:** [008 Nutrition](../008-nutrition/spec.md), [014 Nutrition follow-up](../014-nutrition-follow-up/spec.md), [decision 0029](../../decisions/0029-label-photo-extraction.md), [decision 0032](../../decisions/0032-professional-access-barcode-meal-photo.md), [decision 0033](../../decisions/0033-meal-readers.md), XNU-188, XNU-254

## 1. Problem

Spec 014 left three subjects for the owner. A professional who follows a member only sees
what the member prints. A packaged food has to be searched by name every time. A meal with
several foods takes one search for each food. The owner decided the three on 2026-12-19.

## 2. Goals

- The member lets a professional follow their nutrition, sees every access, and ends it at any time.
- The member finds a packaged food they already registered by reading its barcode.
- The member starts a meal from a photo, and nothing is saved before they review it.

## 3. Non-goals

- A professional who writes doses, protocols, inventory, training, lab results, or photos. Spec 025 lets the professional write a prescription suggestion. Spec 033 lets the professional write a granted nutrition section. Only the member accepts a suggestion.
- Direct access that writes doses, protocols, inventory, training, lab results, or photos. Spec 025 lets an approved professional with access in force read what a suggestion needs.
- An outside product database, or a shared base of barcodes.
- A model that fills or estimates a nutrient, or that gives advice. A suggested amount in grams is not a nutrient.
- Payment between the member and the professional.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | A person with an account | Grant, follow, and end access; read a barcode; review a photo proposal |
| Professional | A nutrition or health professional with a professional account | Read the nutrition sections that each member granted |
| Support operator | An operator of the backoffice | Check a professional's registration before the account can receive access |

## 5. User scenarios

### Scenario 1: Following a patient

1. The member creates an invitation, chooses the sections and the period, and sends the link.
2. The professional accepts it with their own account.
3. The member sees the name and the registration, and confirms. The professional can now read.
4. The member opens the access history, then ends the access.

### Scenario 2: The same yogurt

1. The member reads the barcode. It is new, so they copy the label once.
2. The next time, the same code opens that food with its portion ready.

### Scenario 3: A plate of lunch

1. The member photographs the plate and receives a list of possible foods.
2. They remove one, replace another, correct the suggested grams, and save the meal.

## 6. Functional requirements

### Delivery 1, barcode

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The member reads a barcode with the camera, or types it, and the code is kept on an own food (014/FR-012). EAN-13, EAN-8, and UPC-A with a valid check digit are accepted. UPC-A and its EAN-13 form are the same code. | Must |
| FR-002 | A code the member already registered opens that own food ready to log, with the day its label was last saved. A new code opens the own-food form with the code filled in and no other value. | Must |
| FR-003 | A code belongs to at most one own food of an account. The member can move it to another own food or remove it. A code of one account is never shown to another. | Must |
| FR-004 | The code is read on the member's device. The camera image is not sent or stored, and the code is not sent to an outside service. | Must |

### Delivery 2, meal photo

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-010 | The member sends a photo of a meal and receives a proposal of up to 10 foods. Each one is a food of the catalog or an own food of the member, marked when the confidence is low. A name with no match is shown as a search to finish. | Must |
| FR-011 | The proposal is a draft. The model may suggest the grams of each food. A suggested amount is marked as an estimate until the member changes it, and it stays empty when the model gives none or gives one outside 1 to 2,000 g. The member reviews each food and its grams, replaces or removes it, and adds others. The meal is saved only after the member confirms, by the rule of 014/FR-002. | Must |
| FR-012 | A model only names foods and suggests grams. Every nutrient comes from the catalog or from the member's own food. | Must |
| FR-013 | The feature is off until the member accepts a notice that says the photo goes to an outside reader, what is sent, and that it is not stored. The member can withdraw it at any time. | Must |
| FR-014 | Location and other metadata are removed before the photo leaves the product. The photo goes alone, with no name, account, or health data. Neither the photo nor the proposal is stored or written to a log. | Must |
| FR-015 | An account sends at most 10 photos per day. Above the limit, or when the reader is unavailable, the screen says so and offers the usual search. A proposal is never invented. | Must |
| FR-016 | The proposal screen says that a photo does not show every ingredient and is not a check for allergens. A proposed food the member marked to avoid (014/FR-046) is flagged. | Must |
| FR-017 | Claude Haiku 5.5 reads the photo. When it cannot answer, such as when its credit ran out, a free reader that also keeps no photo and does not train on it reads it instead. The member sees the same proposal. Either reader works alone. | Must |

### Delivery 3, professional account

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-020 | An operator invitation creates the path to a professional registration on a customer account. The credential stores name, kind, country, authority, and registration number. Kind is physician, nutrologist, nutritionist, or personal trainer. The professional signs in with the customer session of 032. There is no separate professional password and no professional second factor. Public sign-up is refused. Spec 025 states the invitation. Specs 032 and 033 state the customer shell and the clinic. | Must |
| FR-021 | A support operator invites the professional, checks the credential, and approves or refuses it with a reason. The operator can suspend, reactivate, correct the credential, resend, and revoke the invitation. Until it is approved, the account cannot accept a member invitation and cannot suggest. Suspension stops every access at once. Each step is audited. | Must |
| FR-022 | The member creates a single-use invitation that expires after 7 days, chooses the sections, and chooses a period of 30, 90, or 180 days, 90 by default. The sections are diary and target, weight and measurements, plan, record of the day, and assessment. Only diary and target starts selected. | Must |
| FR-023 | After the professional accepts, the member sees their name, kind, country, authority, and registration, and confirms. No data is readable before that confirmation. | Must |
| FR-024 | The professional reads the granted sections. Spec 025 also lets an approved professional with access in force read what a prescription suggestion needs and write that suggestion. Spec 033 lets that professional write a granted section. Any other section, a write of a section that was not granted, or a member who granted nothing, answers as not found. | Must |
| FR-025 | The member sees each access in force, changes its sections, and ends it. Ending it, or reaching the end of the period, stops the next read. Renewing needs a new confirmation by the member. | Must |
| FR-026 | Each read by a professional is recorded with who, which section, and when. The member sees this history. | Must |
| FR-027 | Only the member grants access to their own nutrition. A group owner cannot grant it for another member, and the share flag of 007/FR-011 does not grant it. | Must |
| FR-028 | The professional has no download, print action, or list of people outside their own grants. The screen names the member and says that the content is confidential. | Must |

### Acceptance criteria

- **AC-001.1** — Given an own food with a typed code, when the member opens it again, then the code is there after a reload.
- **AC-001.2** — Given a code with a wrong check digit, when it is sent, then it is refused and nothing is saved.
- **AC-001.3** — Given a device with no camera, or a refused permission, when the reader opens, then the code can be typed.
- **AC-002.1** — Given a registered code, when the member reads it, then the food opens with its portion and the day of its label.
- **AC-002.2** — Given a new code, when the member reads it, then the own-food form has the code and no nutrient.
- **AC-003.1** — Given a code of member A, when member B reads the same code, then B receives the empty form.
- **AC-003.2** — Given a code already on one food, when the member puts it on another, then the screen asks before moving it, and only one food has it afterwards.
- **AC-004.1** — Given a code being read, when the network is inspected, then no image leaves the device and no outside address is called.
- **AC-010.1** — Given a photo whose reading names two catalog foods and one unknown name, when the proposal opens, then the two are listed and the third is a search to finish.
- **AC-011.1** — Given an open proposal, when the member leaves without confirming, then the diary has no new entry.
- **AC-011.2** — Given a proposal of three foods, when the member removes one, corrects the grams of another, and confirms, then exactly two entries exist, one with the corrected grams and one with the suggested grams.
- **AC-011.3** — Given a food for which the model gave no usable amount, when the member confirms, then the meal is not saved and the missing field is named.
- **AC-011.4** — Given a suggested amount, when the proposal opens, then it is marked as an estimate; when the member changes it, then the mark is gone.
- **AC-012.1** — Given a reading that includes calories, when the proposal is confirmed, then the saved nutrients are those of the catalog.
- **AC-013.1** — Given a member who did not accept the notice, when a photo is sent, then it is refused and the reader is not called; after accepting and withdrawing, it is refused again.
- **AC-014.1** — Given a photo with location, when it reaches the reader, then it has no metadata and no data about the member, and no row or log holds the photo.
- **AC-015.1** — Given the daily limit reached, when another photo is sent, then it is refused without calling the reader and the search is offered.
- **AC-015.2** — Given no configured reader, when a photo is sent, then the screen says it is unavailable and shows no food.
- **AC-016.1** — Given a proposed food the member marked to avoid, when the proposal opens, then it is flagged and the allergen notice is shown.
- **AC-017.1** — Given a Claude account with no credit, when a photo is sent, then the free reader gets the same photo, with no metadata, and its foods are proposed.
- **AC-020.1** — Given an invited professional, when they sign in, then they use the customer sign-in; the former professional password and second-factor routes answer as refused.
- **AC-021.1** — Given a registration waiting for approval, when the account accepts an invitation, then it is refused; after the approval, it is accepted.
- **AC-021.2** — Given a professional with access, when the operator suspends the account, then the next read is refused.
- **AC-022.1** — Given an invitation already used, replaced, or older than 7 days, when it is opened, then it is refused.
- **AC-023.1** — Given an accepted invitation, when the member has not confirmed, then the professional reads nothing; after the confirmation, they read the granted sections.
- **AC-024.1** — Given access only to the diary, when the professional asks for the assessment, the lab results, or another member, then each answers as not found.
- ~~**AC-024.2**~~ — Retired by spec 033. A granted diary write is allowed; a write of a section that was not granted stays refused (033/AC-009.2).
- **AC-025.1** — Given an open professional screen, when the member ends the access, then the next read is refused.
- **AC-025.2** — Given access whose period ended, when the professional reads, then it is refused.
- **AC-026.1** — Given a professional who opened the diary, when the member opens the history, then that read is there with name, section, and time.
- **AC-027.1** — Given a group owner with the share flag on, when they create an invitation for another member, then it is refused.
- **AC-028.1** — Given a professional with two grants, when they open their list, then it has those two people and no export action.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Every table is scoped by account with forced row-level security. A professional's read is limited by the grant in the database, not only in the interface. | Direct read with no grant, an ended grant, and another account returns nothing |
| NFR-002 | Every acceptance criterion is proven by a Playwright test through the real screen, API, and Postgres. | The e2e suite |
| NFR-003 | The screens meet WCAG 2.1 AA and work by keyboard and at 375 px. The camera always has an alternative. | Automated check and browser review |
| NFR-004 | A read of a granted section fails if its record in the history cannot be written. | API test with the write failing |
| NFR-005 | The fixed copy that this spec adds, its messages, and its accessible names are in English (decision 0027). Names and text that people enter stay as entered. | The e2e suite |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Professional account | An account that reads granted nutrition sections and has no diary |
| Registration | Council, region, and number the professional declares and the operator checks |
| Grant | The sections and the period one member gives one professional |
| Access history | The reads made under a grant |
| Proposal | Foods a model suggested from a photo, before the member's review |

## 9. Health data and privacy

- **Data involved:** the five nutrition sections of FR-022, the registration of the professional, the access history, barcodes of own foods, and the meal photo while it is being read.
- **Who can see it:** the member, and a professional only within a grant in force. Operators see the registration, never the nutrition data.
- **Retention and deletion:** the photo and the proposal are not stored. Ending a grant removes the access at once. The history lasts until the member deletes the account. Deleting the member's account removes grants and history. Deleting the professional's account ends its grants, and the history keeps the name. The export and the deletion of 008/FR-015 include barcodes, grants, and history.

### Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Someone poses as a professional | Operator check (FR-021), and the member confirms the registration (FR-023) |
| An invitation link leaks | Single use, 7 days, and useless before the member's confirmation (FR-022, FR-023) |
| Access is forgotten open | Always has an end, and needs confirmation to renew (FR-025) |
| A professional account is stolen | Customer second factor of 002, suspension, and access history (FR-020, FR-021, FR-026) |
| The professional sees too much | Sections chosen by the member and enforced in the database (FR-024, NFR-001) |
| A read screen is copied | It cannot be prevented. The confidentiality notice, the history, and the absence of export reduce it (FR-028) |
| The product changed the label of a food | The day of the label is shown, and the member edits it (FR-002) |
| A model names the wrong food | Review before saving and a low-confidence mark (FR-010, FR-011) |
| A model suggests the wrong amount | Marked as an estimate, empty when there is none or it is not plausible, and reviewed before saving (FR-011) |
| A model invents a nutrient | It only names foods and suggests grams (FR-012) |
| The photo exposes the person or the place | Consent, no metadata, nothing stored, and a notice to frame only the plate (FR-013, FR-014) |
| The outside reader is down or costly | Daily limit and the usual search (FR-015) |
| The member trusts the photo for an allergy | Notice and flag of the foods to avoid (FR-016) |

## 10. Edge cases and errors

- A photo with no food returns an empty proposal and the usual search.
- When both readers fail, such as with no credit and no free allocation left for the day, the screen says the photo is unavailable and offers the usual search. The free allocation renews every day.
- Two foods of the proposal that match the same catalog food become one line with the sum of their suggested grams.
- Deleting an own food frees its code.
- Only an address proven through its mailed link blocks the other kind of account. A registration never proven is written over by the next one, so nobody can hold the address of another person.
- An approval names the registration the operator checked. If the professional corrected it meanwhile, the approval is refused and the operator checks again.
- A photo dialog closed before the answer arrives adds nothing to the meal.
- A grant counts its period from the member's confirmation, in the member's time zone.
- If the member removes the last section, the access ends.
- A professional who lost the phone uses the customer second-factor recovery of 002. There is no separate professional second factor (FR-020).
- A refused professional can correct the registration, which goes back to the check.

## 11. Open questions

None. The owner approved the proposed defaults on 2026-12-19, with one change: the model
also suggests grams. 008/FR-018 and 014 §3 were amended in the same change.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-19 | Created from the owner's three decisions on XNU-188 | Claude Code for Eduardo Almeida |
| 2026-12-19 | Approved by the owner. The model also suggests grams, marked as an estimate (FR-011, FR-012, AC-011.4). | Claude Code for Eduardo Almeida |
| 2026-12-19 | The three deliveries are implemented. Section 10 gained the lost phone and the correction of a refused registration. | Claude Code for Eduardo Almeida |
| 2026-12-19 | Review of the pull request: section 10 gained the unproven address, the approval of what was checked, and the closed photo dialog. | Claude Code for Eduardo Almeida |
| 2026-12-19 | The owner chose Claude Haiku 5.5 as the reader and a free reader for when its credit runs out (FR-017, AC-017.1, XNU-254). | Claude Code for Eduardo Almeida |
| 2026-12-19 | The owner chose English for the screens this spec adds, as decision 0027 says (NFR-005, XNU-245). | Claude Code for Eduardo Almeida |
| 2026-12-22 | Spec 025: the professional account starts from an operator invitation, the credential stores kind, country, and authority, and an approved professional with access may write a suggestion. Direct writes stay refused. | Grok Build for Eduardo Almeida |
| 2026-12-27 | FR-020 and AC-020.1 follow specs 032 and 033, approved 2026-12-25: the professional uses the customer session. | Grok Build for Eduardo Almeida |
| 2026-12-27 | The leftover professional second-factor notes follow FR-020: recovery is the customer second factor of 002. | Grok Build for Eduardo Almeida |
| 2026-12-28 | Spec 033: the professional may write a granted nutrition section. AC-024.2 is retired. Specs 032 and 033 are Done. | Cursor for Eduardo Almeida |
| 2026-12-28 | Section 10 drops the two-account edge case. FR-020 is one customer session. | Grok Build for Eduardo Almeida |

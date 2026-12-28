# Spec 033: Professional clinic

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-25
- **Last updated:** 2026-12-28
- **Related:** [009 Interface experience](../009-interface-experience/spec.md), [014 Nutrition follow-up](../014-nutrition-follow-up/spec.md), [021 Professional access](../021-nutrition-access-barcode-photo/spec.md), [023 Attendance](../023-controle-de-danos/spec.md), [025 Prescription suggestions](../025-personal-prescription/spec.md), [032 Language](../032-language-en-pt/spec.md), [decision 0040](../../decisions/0040-prescription-acceptance-and-sealing.md), [decision 0061](../../decisions/0061-bilingual-site-and-customer-area.md), XNU-350

## 1. Problem

An approved professional opens the dashboard, the patient list, and the patient chart and sees lists and plain text. The member sees the same nutrition record with a plate, a body figure, charts, check-in scales, and a written assessment. The professional screens have no illustration, no rich empty state, and a bare suggestion field. The owner asked for a complete visual authorship of the professional clinic, and decided that the professional may edit the patient's diary, plan, and assessment.

## 2. Goals

- The professional dashboard, the patient list, the patient chart, and attendance use the same visual density as the member nutrition screens.
- Each granted section is shown with the instrument the member already uses for that record: plate and macro bars, body figure and weight series, planned meals, check-in scales, and the assessment form.
- Empty, loading, denied, and failure states are illustrated and named.
- The prescription suggestion is a labeled form with a unit and the statement that the suggestion is not an acceptance.
- An approved professional with a grant in force may write the granted sections. The member remains able to edit the same records. Each professional write is recorded in the member's access history.
- Copy follows the language of the customer shell (032).

## 3. Non-goals

- Letting the professional write doses, protocols, inventory, training, laboratory results, or photos.
- Letting the professional accept a prescription for the member. Only the member accepts (025).
- Showing a section the member did not grant, or a waiting access that the member has not confirmed.
- Changing the grant period, the confirmation step, or the attendance media rules.
- Translating text the member entered.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Professional | Approved customer with exclusive modules | See and, where the grant allows, write the patient's granted nutrition record with the same instruments the member uses |
| Member | Customer who granted access | Keep ownership of the records; see professional reads and writes in the history; accept or dismiss a suggestion |
| Customer | Account with no approved registration | See no professional clinic |

## 5. User scenarios

### Scenario 1: Dashboard at a glance

1. An approved professional opens the dashboard.
2. The registration, each patient in force, each waiting confirmation, and the personal dose and nutrition summary are visible with avatar, grant period, and granted sections where those facts exist.
3. An empty patient list shows an illustrated empty state.
4. Opening a patient opens the chart.

### Scenario 2: Patient chart with member instruments

1. The professional opens a patient whose grant is in force.
2. The chart names the person, states that the record is confidential, and offers attendance.
3. Each granted section opens with the member instrument for that section, filled with that patient's stored record.
4. A section the member did not grant is absent.

### Scenario 3: Professional writes a granted section

1. The grant includes the diary.
2. The professional adds a food to the patient's diary.
3. The member later opens the diary and sees that food.
4. The member's access history shows the professional, the section, and the time of the write.
5. The same write is refused when the grant does not include the diary, when the grant is waiting, ended, or expired, or when another professional tries it.

### Scenario 4: Suggestion stays a suggestion

1. The professional opens the suggestion form on the chart.
2. The form asks for the suggested dose with its unit and states that the member decides.
3. Sending the suggestion does not change the member's protocol until the member accepts.

### Scenario 5: Attendance

1. The professional starts attendance from the chart.
2. The attendance screen uses the same clinic frame and the language of the shell.
3. Recording still waits for both parties, as 023 already states.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The professional dashboard shows the registration, each patient in force, each waiting confirmation, and the personal summary, with the patient's name, avatar, grant period, and granted sections. An empty list shows an illustrated empty state. | Must |
| FR-002 | The patient list shows the same patient facts as the dashboard, lets the professional find a patient by name, and keeps registration correction and professional-account deletion. | Must |
| FR-003 | The patient chart names the person, states confidentiality, offers attendance, and opens only the granted sections. | Must |
| FR-004 | The diary section shows the patient's stored days with the plate or macro balance the member uses, the meals, and the foods. Missing nutrients stay distinct from zero. | Must |
| FR-005 | The body section shows the weight series and the measurements on the body figure the member uses. | Must |
| FR-006 | The plan section shows each planned meal with its foods and outcome. | Must |
| FR-007 | The record section shows each check-in with the same scales the member uses. | Must |
| FR-008 | The assessment section shows the member's written answers in the assessment fields. | Must |
| FR-009 | When the grant includes a section, the professional may write that section: diary, body, plan, record, and assessment. The member can still write the same records. A section that was not granted, a waiting grant, an ended grant, an expired grant, or another professional's grant refuses the write as not found. | Must |
| FR-010 | Each professional write of a granted section is recorded in the member's access history with who, which section, and when. The write fails if that history row cannot be written. | Must |
| FR-011 | The prescription suggestion on the chart is a labeled form with the dose and its unit, and it states that the suggestion is not an acceptance. Sending it does not write the member's protocol. | Must |
| FR-012 | Attendance opened from the chart uses the clinic frame and the language of the shell. Recording, consent, and the direct connection stay as 023 states. | Must |
| FR-013 | Loading, empty, denied, and failure states of the dashboard, the list, the chart, and attendance are named. A failed write does not appear as a persisted success. | Must |
| FR-014 | Illustrations and charts identify the measure and do not invent a health value. A drawing that repeats text already on the screen is hidden from assistive technology. | Must |
| FR-015 | Fixed copy of these screens follows the language of the customer shell (032). | Must |
| FR-016 | A signed-in customer may request a professional registration on that same account. The request stays pending until an operator decides (021/FR-021). A second request while one is pending is refused. Public sign-up stays refused (021/FR-020). | Must |

### Acceptance criteria

- **AC-001.1** — Given an approved professional with two patients in force and one waiting confirmation, when the dashboard opens, then each patient shows name, grant period, and granted sections, and the waiting person shows no health section.
- **AC-001.2** — Given an approved professional with no patient, when the dashboard opens, then an illustrated empty state is visible.
- **AC-002.1** — Given two patients, when the professional types part of one name on the list, then only the matching patient remains.
- **AC-003.1** — Given a grant that includes only the diary, when the chart opens, then the diary is available and the assessment is absent.
- **AC-004.1** — Given a patient with a stored diary day, when the professional opens the diary, then the day's energy, macros, and foods are visible with the member instrument.
- **AC-005.1** — Given a patient with stored weight and measurements, when the professional opens the body section, then the weight series and the body figure are visible.
- **AC-006.1** — Given a patient with a planned meal, when the professional opens the plan, then the meal and its foods are visible.
- **AC-007.1** — Given a patient with a stored check-in, when the professional opens the record, then hunger, energy, digestion, and sleep are visible on the member scales.
- **AC-008.1** — Given a patient with a stored assessment, when the professional opens the assessment, then the written answers are visible in the assessment fields.
- **AC-009.1** — Given a grant in force that includes the diary, when the professional adds a food to that diary, then the member sees that food.
- **AC-009.2** — Given a grant that does not include the diary, when the professional tries to write the diary, then the write is refused and the diary is unchanged.
- **AC-009.3** — Given a waiting, ended, or expired grant, when the professional tries to write a section, then the write is refused.
- **AC-009.4** — Given a grant in force that includes the plan and the assessment, when the professional changes a planned meal and an assessment answer, then the member sees both changes.
- **AC-010.1** — Given a professional write of the diary, when the member opens the access history, then that write is there with the professional's name, the section, and the time.
- **AC-011.1** — Given the suggestion form, when it opens, then the dose field, its unit, and the statement that the member decides are visible.
- **AC-011.2** — Given a sent suggestion the member has not accepted, when the member opens the protocol, then the protocol is unchanged.
- **AC-012.1** — Given a grant in force, when the professional starts attendance, then the attendance screen opens in the language of the shell.
- **AC-013.1** — Given a failed diary write, when the response arrives, then the chart shows the failure and the diary does not claim the new food.
- **AC-014.1** — Given the body figure on the chart, when the page is read by assistive technology, then the measurements are available as text.
- **AC-015.1** — Given the shell in English, when the dashboard opens, then its fixed copy is English; given Portuguese, then its fixed copy is Portuguese.
- **AC-016.1** — Given a signed-in customer with no professional registration, when they send a request from settings, then the registration is pending; a second request is refused.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | A professional write is limited by the grant in the database, not only in the interface. Another account, a waiting grant, and a section that was not granted write nothing. | Direct write with those conditions returns nothing stored |
| NFR-002 | Every acceptance criterion is proven by a Playwright test through the real screen, API, and Postgres. | The e2e suite |
| NFR-003 | The clinic screens meet WCAG 2.1 AA and work by keyboard and at 375 px. | Automated check and browser review |
| NFR-004 | Health fields stay sealed. A professional write uses the same sealing as the member write of that record. | Store test that the stored row is sealed |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Clinic | The professional dashboard, patient list, patient chart, and attendance |
| Member instrument | The plate, body figure, charts, scales, and assessment fields the member already uses |
| Professional write | A change an approved professional makes to a granted section of a patient |
| Access history | The reads and writes made under a grant |

## 9. Health data and privacy

- **Data involved:** the patient's granted nutrition sections; the professional's own doses and nutrition on the dashboard; attendance media as 023 already states.
- **Who can see it:** the member; the approved professional while the grant is in force and the section is granted. A waiting access shows only the member name. Operators do not see the chart.
- **Retention and deletion:** grants, history, and records follow 021 and 027. Deleting the customer account ends its grants.

### Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A professional writes a section the member did not grant | FR-009 and NFR-001 refuse the write as not found |
| A waiting grant leaks or accepts a write | Confirmation stays required (021/FR-023) |
| A write is missing from the history | FR-010 fails the write if the history row cannot be written |
| The professional accepts a prescription for the member | FR-011 keeps acceptance with the member |
| An illustration invents a value | FR-014 forbids invented health values |
| Doses, labs, or photos become writable | Non-goal; those sections stay closed |

## 10. Edge cases and errors

- A grant that includes body and record also allows those writes, because the grant is the unit of permission. The owner may later limit writes to diary, plan, and assessment.
- The member and the professional may edit the same record. The last successful write is the stored value. The history names who wrote.
- An empty granted section shows the illustrated empty state and, when writing is allowed, the form to add the first record.
- Suspension closes the clinic and refuses writes (021/FR-021).
- Reload keeps the customer session (021/FR-020). Language restore is 032/FR-002. Changing the language does not sign the person out (032/FR-008).

## 11. Open questions

None. On 2026-12-25 the owner asked for rich visual authorship of the professional clinic, including attendance, and decided that the professional edits the patient's diary, plan, and assessment. Default: body and record are writable when the grant includes them.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-25 | Created from the owner's visual audit of the professional dashboard and patients, and from the decision that the professional may write granted nutrition sections. | Cursor for Eduardo Almeida |
| 2026-12-25 | Approved by the owner with the word "sim". | Eduardo Almeida |
| 2026-12-28 | Implemented. Playwright `e2e/professional-clinic.spec.ts` proves AC-001.1–AC-015.1 and NFR-003. Status Done. | Cursor for Eduardo Almeida |
| 2026-12-28 | FR-016 and AC-016.1 state the signed-in customer request that the customer session of 032 needs, because public professional sign-up stays refused. | Grok Build for Eduardo Almeida |

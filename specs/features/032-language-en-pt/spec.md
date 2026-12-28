# Spec 032: Language English and Portuguese

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-25
- **Last updated:** 2026-12-28
- **Related:** [005 Public site](../005-public-site/spec.md), [001 MVP domain](../001-mvp-domain/spec.md), [009 Interface experience](../009-interface-experience/spec.md), [021 Professional access](../021-nutrition-access-barcode-photo/spec.md), [033 Professional clinic](../033-professional-clinic/spec.md), [decision 0027](../../decisions/0027-product-english-only.md), [decision 0061](../../decisions/0061-bilingual-site-and-customer-area.md), XNU-349

## 1. Problem

The customer area and the public site mix languages. The member product is Portuguese. The patient list and the patient chart are English. Decision 0027 asked for English only, and the live screens did not follow it. On 2026-12-25 the owner decided that the product offers English and Portuguese, with a selector in the shell, covering the whole customer area and the site.

## 2. Goals

- A person using the customer area or the public site can switch between English and Portuguese.
- Fixed copy, accessible names, numbers, dates, and the document language follow the chosen language.
- The site address carries the language. A switch lands on the same page in the other language.
- A signed-in customer keeps the chosen language on the account.
- Names and text that people enter stay as entered.

## 3. Non-goals

- Translating the backoffice.
- Translating names, notes, diary entries, assessment answers, or other text a person typed.
- A third language.
- Changing a domain rule, a grant, a dose, or a calculation because the language changed.
- A site cookie that stores the language (005/FR-024).

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Person on the public site | Read the site in English or Portuguese and switch without losing the page |
| Customer | Signed-in account holder | Choose the language of the whole customer area, including professional modules |
| Professional | Approved customer with exclusive modules | See the dashboard, the patient list, the chart, and attendance in the language of the shell |
| Operator | Backoffice user | Unchanged by this spec |

## 5. User scenarios

### Scenario 1: Customer switches language

1. A signed-in customer opens the customer area. The shell shows Portuguese by default.
2. The customer chooses English in the shell selector.
3. The menu, the current screen, numbers, and dates switch to English.
4. The customer reloads. The account still opens in English.
5. The customer chooses Portuguese. The same screens return to Portuguese.

### Scenario 2: Visitor switches the site

1. A visitor opens a public page.
2. The visitor switches the language in the site header.
3. The same page opens in the other language, with the language in the address.
4. The page declares its language and its alternate.

### Scenario 3: Professional modules follow the shell

1. An approved professional chooses English.
2. The dashboard, the patient list, the chart, and attendance use English copy.
3. The professional chooses Portuguese. Those screens use Portuguese copy.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The customer area offers English and Portuguese. A selector in the customer shell switches the language of every customer screen, including sign-in, the member product, and the professional modules. | Must |
| FR-002 | The default language of the customer area is Portuguese. A signed-in account stores the chosen language and restores it after reload and on the next sign-in. A signed-out visitor of the customer app may keep the choice on the device. | Must |
| FR-003 | Fixed copy, messages, accessible names, numbers, dates, and the document language of the customer area follow the chosen language. Names and text that people enter stay as entered. | Must |
| FR-004 | The public site offers English and Portuguese. Every page exists in both languages with its own address. A visitor switches the language from any page and lands on the same page in the other language. Both languages use the same English path and slugs; only the language prefix changes (005/FR-016). | Must |
| FR-005 | The first visit to the site follows the browser language and falls back to English (005/FR-016). The site stores no language cookie of its own (005/FR-024). | Must |
| FR-006 | Every indexable site page declares its canonical address, its language alternates, a title, a description, and a social sharing preview (005/FR-017). | Must |
| FR-007 | A missing translation of fixed copy is not shown as a blank label. The screen falls back to the other language for that string and keeps the rest of the page in the chosen language. | Must |
| FR-008 | Changing the language does not sign the person out, drop a grant, or rewrite a stored health record. | Must |

### Acceptance criteria

- **AC-001.1** — Given a signed-in customer on Hoje, when they choose English in the shell, then the menu and Hoje show English copy.
- **AC-001.2** — Given that same customer, when they choose Portuguese, then the menu and Hoje show Portuguese copy.
- **AC-002.1** — Given a signed-in customer who chose English, when they reload, then the customer area still opens in English.
- **AC-002.2** — Given that customer, when they sign out and sign in again, then the customer area opens in English.
- **AC-003.1** — Given the customer area in English, when a date and a decimal quantity are shown, then they follow English formatting; in Portuguese they follow Portuguese formatting.
- **AC-003.2** — Given a diary entry whose food name was typed by the member, when the language changes, then that name stays as entered.
- **AC-004.1** — Given a public catalog page in Portuguese, when the visitor switches to English, then the same catalog opens under the English language prefix.
- **AC-005.1** — Given a first visit whose browser language is Portuguese, when the site opens with no language prefix, then the Portuguese site opens; given a browser language that is neither, then the English site opens.
- **AC-006.1** — Given an indexable page in one language, when its document is read, then it declares the canonical address and the alternate in the other language.
- **AC-007.1** — Given a fixed string that exists in only one language, when the other language is chosen, then that string still appears and the rest of the page uses the chosen language.
- **AC-008.1** — Given a signed-in customer with an open session, when they switch language, then they stay signed in.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Every acceptance criterion is proven by a Playwright test through the real screen, API, and Postgres where the customer account is involved, and through the real site where the visitor is involved. | The e2e suite |
| NFR-002 | The selector and the switched screens meet WCAG 2.1 AA, work by keyboard, and work at 375 px. The document language matches the chosen language. | Automated check and browser review |
| NFR-003 | The language preference of a signed-in account is stored with the account and is not health data. The site language lives in the address. | Account read after reload; site response sets no language cookie |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Language | English or Portuguese, chosen by the person for the site or the customer area |
| Fixed copy | Labels, buttons, messages, and accessible names the product writes |
| Entered text | Names, notes, and answers a person typed |

## 9. Health data and privacy

- **Data involved:** the language preference of a customer account. No health record is rewritten by a language switch.
- **Who can see it:** the account holder. Operators do not need this preference for this spec.
- **Retention and deletion:** the preference follows the account and is removed with the account.

### Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A language switch drops the session | FR-008 keeps the session |
| The site stores a language cookie | FR-005 keeps the language in the address |
| Entered clinical text is machine-translated | FR-003 leaves entered text as entered |
| A missing string blanks a control | FR-007 falls back to the other language for that string |

## 10. Edge cases and errors

- An unknown language value on the account is treated as Portuguese.
- A site address with an unknown language prefix shows the not-found page of 005/FR-022.
- Sign-in screens follow the visitor choice on the device until the account preference loads.
- Professional modules use the same selector as the rest of the customer shell.

## 11. Open questions

None. On 2026-12-25 the owner decided that the product offers English and Portuguese, that the selector sits in the shell, and that the selector covers the whole customer area and the site. Defaults that close the remaining setup questions: the customer area defaults to Portuguese; the site first visit follows 005/FR-016; the site language lives in the address; the backoffice stays out.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-25 | Created from the owner's request for English and Portuguese with a shell selector. Numbered 032 because 031 is already the rising-X identity work in another worktree. | Cursor for Eduardo Almeida |
| 2026-12-25 | Approved by the owner with the word "sim". | Eduardo Almeida |
| 2026-12-28 | Implemented. Playwright `e2e/language.spec.ts` proves AC-001.1–AC-008.1 and NFR-002. Status Done. | Cursor for Eduardo Almeida |

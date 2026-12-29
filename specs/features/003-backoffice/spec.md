# Spec 003: Backoffice (product management)

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-11-29
- **Last updated:** 2026-12-26
- **Related:** [001 — MVP domain](../001-mvp-domain/spec.md), [002 — backend](../002-platform-backend/spec.md), [0002 — backend and backoffice](../../decisions/0002-backend-backoffice.md), XNU-229

The backoffice is the internal web application the team uses to run x-nurse: catalog and guides, news, accounts and groups for support, feedback, affiliates, operators, audit, and scheduled work health. It is separate from the customer app, is not distributed in the stores, and only accepts operators.

Decided by the owner on 2026-11-29: separate web app; four roles (super admin, catalog editor, support, affiliate finance). The role matrix in §6.1 is confirmed.

## 1. Problem

The customer app depends on content and operations nobody can maintain today: catalog and public guides must be written and corrected, news published, support and deletion requests handled, affiliate commissions and payouts decided. Without a dedicated tool this would mean direct database access, with no role control and no trail.

## 2. Goals

- Give each operator only the screens and actions of their roles.
- Maintain catalog, guides, and news with draft and publish.
- Serve customers without exposing health data unless justified and audited.
- Decide affiliate commissions and payouts.
- See the audit trail, scheduled work status, and exchange rate.

## 3. Non-goals

- Billing, prices, plans, or refunds (the product is free).
- Editing a customer's doses, stock, or protocols on their behalf.
- Store distribution or installable mobile use.
- Recommending doses or clinical conduct to customers. Spec 025 lets operators invite, credential, and manage professional accounts. The operator does not read a member's suggestion.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Super admin | Owns the platform | Everything the other roles do, plus operators, roles, full audit, and settings |
| Catalog editor | Writes and reviews content | Products, product guides, references, half-life, news, glossary, guide articles, categories, comparison pairs |
| Support | Serves customers | Account and group search, feedback, deletion on request, health data only with justification |
| Affiliate finance | Runs the affiliate program | Affiliates, clicks, commissions, payouts |

An operator may hold more than one role.

## 5. User scenarios

### Scenario 1: Publish a new product

1. The editor creates the product as a draft, with the attributes of the catalog model (spec 006 §8 and spec 001 §8 Product) and its product guide.
2. Previews it as the customer will see it.
3. Publishes. When the public site confirms the refresh, the product appears in the app catalog and on the public site (spec 005).

### Scenario 2: Fix a half-life

1. The editor opens a published product and changes its half-life.
2. The change stays a draft until published.
3. On publish, the audit keeps the old and new values; the simulator uses the new one.

### Scenario 3: Account deletion request

1. Support finds the account by e-mail.
2. Records the request with a reason and confirms by typing the account e-mail.
3. The backend deletes per 002/FR-017. The account disappears from search and the audit keeps the request.

### Scenario 4: Approve a payout

1. Affiliate finance opens an affiliate's pending payouts.
2. Checks commissions and amount, approves or rejects with a reason.
3. Marks it paid after the transfer is made outside the system.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The backoffice is a web application separate from the customer app, with its own address. Only operators sign in; customer accounts cannot. | Must |
| FR-002 | Operators sign in with e-mail and password. Super admins and support must enroll a second factor at their first sign-in and use it at every sign-in; for the other roles it is optional. The session expires after 30 minutes of inactivity. Passwords and security notices follow 002/FR-027 and 002/FR-028, and a second-factor code is accepted only once. | Must |
| FR-003 | Each screen and action is shown only to the roles allowed by §6.1. The backend rejects it even if the screen is bypassed. The operator menu groups the areas by Clientes, Nutrição, Farmacologia, Medicina esportiva, Controle de danos, Publicação, and Operação (009/FR-019). | Must |
| FR-004 | A super admin invites operators by e-mail, grants and removes roles, and deactivates and reactivates operators. The last super admin cannot be removed. | Must |
| FR-005 | Catalog editors list, search, and filter products by type, category, and state (draft, published, archived). | Must |
| FR-006 | Catalog editors create and edit products of every type with every attribute of the catalog model (spec 006 §8 and spec 001 §8 Product) as drafts. Publishing validates required fields and consistency (for example, reconstituted shelf life only if the product is reconstituted). One editor publishes alone. A second editor's approval is not required. Saving an imported product records the operator's edit, so later imports skip it (006/FR-010). A shelf life given as text without its days cannot be published. | Must |
| FR-007 | Catalog editors edit the product guide (spec 006 §8), with an English and Portuguese preview before publishing. A product, article, or glossary term with a text in one language only cannot be published, and the refusal names the missing texts (005/FR-023). | Must |
| FR-008 | Archiving a product removes it from the catalog for new items without affecting existing stock items. | Must |
| FR-009 | Every publication keeps a version, who published, and when. The editor sees the history and restores an earlier version as a new draft. | Must |
| FR-010 | Catalog editors create, edit, schedule, publish, and withdraw news (title, date, source, summary, destination) in both languages. | Must |
| FR-011 | Support searches accounts by e-mail, name, or identifier and sees account, group, members, item and protocol counts, and last access. Health data is masked. | Must |
| FR-012 | Support or super admin reveals masked health data by entering a justification; the reveal is time-limited and audited (002/FR-016). | Must |
| FR-013 | Support records account or member deletion requests with a reason and confirmation by the account e-mail, and follows them to completion (002/FR-017). | Must |
| FR-014 | Support resends password-recovery and confirmation e-mails. Support never sees or sets a customer password. | Must |
| FR-015 | Support reads customer feedback, marks it read, resolved, or archived, and adds notes. | Must |
| FR-016 | Affiliate finance lists affiliates with code, link, clicks, commissions, and balance. | Must |
| FR-017 | Affiliate finance approves or rejects commissions and payouts with a reason, and marks a payout as paid with a date and external reference. Commission states: pending, approved, rejected, paid. Payout states: requested, approved, rejected, paid (002/FR-020). | Should |
| FR-018 | A super admin queries the audit by operator, action, target, and period, and exports the result. | Must |
| FR-019 | A super admin sees scheduled work status (last run, duration, items, failures) and triggers a re-run. | Must |
| FR-020 | A super admin sees the current exchange rate and its history, and records a manual rate with a reason when the source fails. | Must |
| FR-021 | The home dashboard shows aggregate numbers with no personal data: accounts, groups, active in the last 30 days, items, active protocols, confirmed doses per day, and scheduled-work failures. | Must |
| FR-022 | Every data-changing action asks for confirmation before saving; destructive actions require typing the target's name or e-mail. In the recipe review (037), approving and asking for a correction are saved at once and can be undone within the times of 037/FR-009, and a refusal asks for confirmation without typing, because approving brings the recipe back. | Must |
| FR-023 | The interface exists in English and Portuguese. | Must |
| FR-024 | A super admin publishes new versions of the terms of use and privacy policy. Customers must then accept the new version (spec 001, Legal acceptance). | Must |
| FR-025 | Catalog editors create, edit, define, publish, and archive glossary terms in English and Portuguese, including the drafts seeded by the import (006/FR-019). | Must |
| FR-026 | Catalog editors create, edit, publish, and archive guide articles: title, summary, body, category, publication date, related products, and related glossary terms, in English and Portuguese (005/FR-009). | Must |
| FR-027 | Catalog editors manage product categories (names in English and Portuguese and a color) and guide categories (names in English and Portuguese). A category in use cannot be deleted. | Must |
| FR-028 | Catalog editors curate up to six suggested comparison pairs per category; both products must be published and of that category (005/FR-008). | Should |
| FR-029 | A publish, unpublish, or archive of public content is confirmed only after the public site refreshed. After 10 seconds without that confirmation, the editor sees the site update as pending, and the screen shows when the retry succeeds (002/FR-024). | Must |
| FR-030 | Catalog editors see each product's content origin and last import date, and super admins and catalog editors see the list of import runs with their counts (006/FR-007, FR-017). | Must |
| FR-031 | On each imported field of a product, and of a food, a program, and an exercise when those catalogs exist, a super admin or a catalog editor sees every contributing value, not only the working value. Each value shows its class, an opaque source key that is not a host name, and the import time. A PubChem value shows the CID. A scientific publication shows its title, journal, year, and public identifier. An x-synth value says it came from the imported snapshot. A reference peptide app is not named and has no address. The screen separates agreement, conflict, gap, and distinct facts, and a list collects open conflicts, gaps, and uncertain identity pairs. Confirming a value sets the working value. The other values stay visible and marked not chosen. A later import does not replace a confirmed value and does not remove the citations. This screen does not open a member's session, diary, or measurement. The customer app does not show this analysis. Decision 0007 states the four outcomes. | Must |
| FR-032 | Support and a super admin invite a professional, credential the account, and manage it: approve, refuse, suspend, reactivate, correct the credential, resend, and revoke the invitation. The operator sees the credential and the account state, and does not see diary, dose, suggestion, or the member the professional follows. Spec 025 states the invitation. | Must |
| FR-033 | Reloading the backoffice keeps a live operator session. The access token stays in memory. The renewal credential lives only in an HttpOnly cookie that scripts cannot read, and each successful renewal replaces it (decision 0005, 002/FR-026). Sign-out ends the session and clears the cookie. The second factor, the password rules, the generic invalid-credentials text, and the 30-minute idle timeout of FR-002 stay. | Must |

### 6.1 Role matrix

Confirmed by the owner on 2026-11-29.

| Area | Super admin | Catalog editor | Support | Affiliate finance |
| --- | --- | --- | --- | --- |
| Operators and roles | Write | — | — | — |
| Catalog and guides | Write | Write | Read | — |
| Glossary, guide articles, categories, comparison pairs | Write | Write | Read | — |
| Import runs | Read | Read | — | — |
| Imported field provenance | Read | Read | — | — |
| News | Write | Write | Read | — |
| Recipe review | Write | Write | — | — |
| Accounts and groups | Read | — | Read | — |
| Reveal health data | With justification | — | With justification | — |
| Deletion on request | Write | — | Write | — |
| Feedback | Write | — | Write | — |
| Affiliates, commissions, payouts | Write | — | — | Write |
| Audit | Read all | Read own actions | Read own actions | Read own actions |
| Scheduled work and exchange rate | Write | — | — | — |
| Terms and privacy | Write | — | — | — |
| Aggregate dashboard | Read | Read | Read | Read |
| Professional invitations and credentials | Write | — | Write | — |

### Acceptance criteria

- **AC-001.1** — Given a customer account, when it tries to sign in to the backoffice, then access is denied.
- **AC-002.1** — Given a catalog editor with no second factor, when they sign in with e-mail and password, then they use the backoffice. After 30 minutes without action, the next action asks them to sign in again.
- **AC-002.2** — Given a support operator signing in for the first time, when the password is accepted, then they must enroll a second factor before any other screen.
- **AC-002.3** — Given a session idle beyond the inactivity timeout, when the operator acts, then they must sign in again.
- **AC-002.4** — Given a super admin who just signed in with a second-factor code, when the same code is used again, then the sign-in is refused.
- **AC-033.1** — Given a signed-in operator, when they reload the window, then the same screen stays open and the backoffice does not ask them to sign in.
- **AC-033.2** — Given that reload, when the page scripts run, then they cannot read the renewal credential, and the access token is not kept in `localStorage` or `sessionStorage`.
- **AC-033.3** — Given a session idle for 30 minutes, when the operator reloads, then the backoffice asks them to sign in again.
- **AC-033.4** — Given a signed-in operator, when they sign out and then reload, then the backoffice asks them to sign in.
- **AC-033.5** — Given an operator whose role requires a second factor, when they sign in, then the second factor is still required before a session is opened.
- **AC-003.1** — Given an operator with only the affiliate finance role, when they open the catalog screen address, then they see access denied and the backend also rejects it.
- **AC-004.1** — Given a single super admin, when they try to remove their own role, then the action is rejected.
- **AC-006.1** — Given a draft product without a type, when the editor publishes, then publishing is rejected naming the field.
- **AC-006.2** — Given a published product, when the editor changes the half-life and publishes, then the customer catalog shows the new value and the audit keeps before and after.
- **AC-007.1** — Given a guide only in Portuguese, when the editor publishes, then publishing is rejected asking for English.
- **AC-008.1** — Given an archived product with customer stock items, when a customer opens one of those items, then it is still readable; when they add a new item, then the product is not offered.
- **AC-009.1** — Given three publications of a product, when the editor restores the first, then a draft with those values is created and the publications do not change.
- **AC-010.1** — Given news scheduled for tomorrow, when the time arrives, then it appears in the public feed and in the app.
- **AC-010.2** — Given withdrawn news, when an editor schedules a new version, then the public feed shows no version of it until the scheduled time, and then shows the new version.
- **AC-011.1** — Given an account with health notes, when support opens it, then the notes are masked.
- **AC-012.1** — Given support reveals the notes with a justification, when the reveal expires, then they are masked again and the audit keeps the read.
- **AC-013.1** — Given a confirmed deletion request, when it completes, then the account no longer appears in search and the audit keeps who asked and why.
- **AC-015.1** — Given new feedback, when support marks it resolved with a note, then state and note are saved.
- **AC-017.1** — Given a pending payout, when finance rejects it without a reason, then the action is blocked; with a reason, then the payout is rejected.
- **AC-018.1** — Given actions by two operators, when the super admin filters the audit by one, then only that operator's actions appear.
- **AC-019.1** — Given a failed scheduled run, when the super admin re-runs it, then the new run appears with its result.
- **AC-021.1** — Given the home dashboard, when any operator opens it, then no name, e-mail, or health data appears.
- **AC-022.1** — Given a deletion, when the operator does not type the exact account e-mail, then the confirm button does nothing.
- **AC-023.1** — Given Portuguese, when the operator switches to English, then the fixed texts change.
- **AC-025.1** — Given a seeded glossary draft without a definition, when the editor tries to publish it, then publishing is refused until both definitions exist.
- **AC-026.1** — Given an article with an English body only, when the editor publishes it, then publishing is refused and names the missing Portuguese body.
- **AC-006.2** — Given a product with a sealed shelf life text and no days, when the editor publishes it, then publishing is refused and names the missing days.
- **AC-032.1** — Given a support operator, when the operator lists professionals, then the response has the credential and no diary, dose, or suggestion.
- **AC-027.1** — Given a category used by a product, when the editor deletes it, then the deletion is refused.
- **AC-028.1** — Given six pairs in a category, when the editor adds a seventh, then it is refused.
- **AC-029.1** — Given the public site does not answer, when the editor publishes, then after 10 seconds the screen shows the site update as pending, and it shows success when a retry works.
- **AC-030.1** — Given an imported product, when the editor opens it, then its content origin and import date are shown.
- **AC-031.1** — Given an imported product field with two disagreeing values, when a catalog editor opens it, then both values are shown with class and source key, and neither key is a host name.
- **AC-031.2** — Given the editor confirms one of those values, when a later import runs, then the confirmed value remains the working value and the other value stays visible and marked not chosen.
- **AC-031.3** — Given a catalog editor on the provenance screen, when they request a member's session or diary, then access is denied.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The backoffice is not indexed by search engines and shares no session, cookie, or domain with the customer app. | Header and domain check |
| NFR-002 | Every write action is audited before success is returned. | Test comparing actions and audit |
| NFR-003 | Works on the two latest releases of Chrome, Firefox, Safari, and Edge on desktop. The MVP gate, decided by the owner on 2026-12-03, is the two latest desktop Chrome releases. Firefox, Safari, and Edge stay in this requirement and are checked after the MVP. | End-to-end test per browser |
| NFR-004 | 99% line coverage of production code (001/NFR-006). | Suite report |
| NFR-005 | Backoffice screens meet WCAG 2.1 AA. | Automated check and manual review |
| NFR-006 | The backoffice does not restrict access by IP allowlist or VPN. | Configuration review |

## 8. Domain terms and data

Business entities: spec 001. Platform entities: spec 002. This spec adds:

| Term | Meaning |
| --- | --- |
| Catalog draft | Unpublished change to a product, guide, glossary term, guide article, or news item: subject, proposed content snapshot, state (draft, published, discarded), created by, edited by, and when |
| Group product review | A catalog editor's choice to make a product created by a group public or keep it private, with who reviewed it and when |
| Comparison pair | Two published products of one category suggested for comparison, at most six per category |
| Site update state | Confirmed or pending refresh of the public site after a publication |
| Publication | Published version, with author and date |
| Reveal | Time-limited release of one health data item to an operator, with justification: member, item kind (dose note, health profile, lab result, measurement), item id, revealed at, expires at. 15 minutes by default; a super admin sets it between 5 and 60 minutes, audited. The content is never copied |
| Deletion request | Request to delete an account or member: reason, requested by the account or by a support operator (exactly one), requested via app or support, e-mail confirmation, state, completion. States: pending confirmation, confirmed, completed, cancelled, expired (not confirmed within 7 days) |
| Feedback state | New, read, resolved, archived |

## 9. Health data and privacy

- **Data involved:** account and group data for support; health data only through a reveal.
- **Who can see it:** see §6.1. Catalog editors and affiliate finance never see health data. The provenance screen (FR-031) shows catalog values only.
- **At rest and in transit:** as in 002/NFR-001.
- **Retention and deletion:** reveals and deletion requests stay in the audit, without the revealed health content.

## 10. Edge cases and errors

- Two editors change the same draft: the second to save is told the draft changed and decides.
- Operator deactivated with a screen open: the next action is rejected.
- Deleting an account that owns a group with other members who have accounts: the group passes to the member whose account is oldest (001/NFR-002).
- A publication that would leave an in-use product without required data: rejected.
- Very large audit export: generated in the background and announced when ready.
- An undo in the recipe review that arrives after the time of 037/FR-009, or after another decision on the same recipe: refused, and the screen shows the current state.

## 11. Open questions

Resolved by the owner on 2026-11-29: optional second factor; session ends after 30 minutes idle; no network restriction; one catalog editor publishes alone; group succession follows 001/NFR-002. Publication history, support e-mail resend, manual exchange rate, aggregate dashboard, terms republish, desktop browsers, WCAG 2.1 AA, and the role matrix are confirmed.

Nothing in this spec is still open.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-11-29 | Created: separate backoffice web app, four roles. | Eduardo Almeida |
| 2026-11-29 | Translated to English; author suggestions marked as proposals; cross-spec references qualified. | Eduardo Almeida |
| 2026-11-29 | Commission and payout states follow spec 001. | Eduardo Almeida |
| 2026-11-29 | Owner set optional second factor, 30-minute idle timeout, no network restriction, and solo catalog publish. | Eduardo Almeida |
| 2026-11-29 | Owner confirmed publication history, support e-mail resend, manual rate, dashboard, terms, browsers, WCAG 2.1 AA, and the role matrix. Nothing left open. | Eduardo Almeida |
| 2026-11-29 | Owner marked the spec Approved. | Eduardo Almeida |
| 2026-11-30 | Implementation started at T-001. | Eduardo Almeida |
| 2026-12-03 | Owner set the MVP browser gate to the two latest desktop Chrome releases. The other browsers in NFR-003 wait. | Eduardo Almeida |
| 2026-12-06 | Amendment from decision 0005 and specs 005 and 006 (XNU-33), approved by the owner: mandatory second factor for super admin and support (FR-002); catalog model of spec 006 (FR-006, FR-007); glossary, guide articles, categories, comparison pairs, site refresh state, and content origin (FR-025 to FR-030) | Claude for Eduardo Almeida |
| 2026-12-06 | Owner: publishing needs shelf life days; guide categories are their own list (XNU-35 gaps) | Eduardo Almeida |
| 2026-12-06 | Duplicate acceptance ID fixed: the idle-timeout criterion is AC-002.3 (XNU-36) | Claude for Eduardo Almeida |
| 2026-12-06 | Amendment from the ASVS Level 2 checklist (XNU-36), approved by the owner: operator password policy, security notices, and single-use second-factor codes (FR-002, AC-002.4) | Claude for Eduardo Almeida |
| 2026-12-06 | Accepted decision 0007 adds the imported-field provenance and conflict view (FR-031). Operators still cannot open a member log | Eduardo Almeida |
| 2026-12-11 | Owner answered the data-model gaps (decision 0019): catalog draft contents, review of group products, reveal duration and item, deletion request states and requester. | Claude Code for Eduardo Almeida |
| 2026-12-22 | Spec 025: support and a super admin invite, credential, and manage professional accounts (FR-032). The operator still does not read a member's health suggestion. | Grok Build for Eduardo Almeida |
| 2026-12-24 | AC-010.2 (XNU-323): a version withdrawn from the public does not return when a later version is scheduled. The owner approved the correction on 2026-12-24. | Claude Code for Eduardo Almeida |
| 2026-12-25 | AC-010.2 (XNU-323), upgrade of stored news: a withdrawal made before the upgrade is read from the audit trail. Where the trail does not have every publish of an entry with a later version scheduled, the earlier version is held private and the migration log names the entry for an operator to review. Publishing again releases it. From the review of pull request 325. | Claude Code for Eduardo Almeida |
| 2026-12-26 | Amended by spec 037, approved by the owner: a row for the recipe review in section 6.1, and its own confirmation rule in FR-022. | Claude Code for Eduardo Almeida |
| 2026-12-26 | Owner approved FR-033 on 2026-12-24 and asked again on 2026-12-26: reloading the backoffice keeps a live operator session (XNU-320). The access token stays in memory; the renewal credential is an HttpOnly cookie. Idle timeout, second factor, and sign-out stay. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner approved grouping the operator menu by the product domains of 009/FR-019. Roles, publication, and the ban on editing a member record stay (FR-003). | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner approved a dashboard for each product domain (009/FR-020). The home dashboard of FR-021 stays and still shows no personal data. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner approved BI domain dashboards that show aggregate household use of catalog records. The operator still does not open a member diary, session, dose, or house. The home dashboard of FR-021 stays. | Grok Build for Eduardo Almeida |
| 2026-12-27 | Owner required the catalog desk to open on the list. Provenance and import runs stay, on their own tabs (009/FR-022). | Grok Build for Eduardo Almeida |

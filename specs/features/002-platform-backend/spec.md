# Spec 002: Platform backend

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-11-29
- **Last updated:** 2026-12-24
- **Related:** [001 — MVP domain](../001-mvp-domain/spec.md), [003 — backoffice](../003-backoffice/spec.md), [0001 — platform](../../decisions/0001-platform.md), [0002 — backend and backoffice](../../decisions/0002-backend-backoffice.md), XNU-228

The backend is the single owner of x-nurse rules and data. It serves two clients: the customer app (spec 001) and the management app (spec 003). This spec states what the backend guarantees to those clients and what it does on its own (scheduled work, integrations, files). Business behavior is already in spec 001; this spec covers contracts, isolation, security, scheduled work, and operations. Technology choices are in decision 0002.

## 1. Problem

Only the customer interface exists today. Without a backend, the rules of spec 001 (stock derived from usage logs, one cycle per substance and member, schedule in the group's time zone, assumed doses, alerts) have nowhere to be enforced, health data has no guardian, and the team has no way to manage catalog, news, affiliates, and support.

## 2. Goals

- Offer one versioned interface to the customer app and the backoffice, with a published contract.
- Enforce every rule of spec 001 on the server so no client can break them.
- Isolate each group's data and keep customers and operators apart.
- Do time-driven work on its own: schedule generation, assumed doses, expiry, low stock, device alerts, and exchange rate.
- Keep files (progress photos, lab results, labels) with controlled access.
- Wrap the AI-assisted features (free text, label, lab result) without ever saving a proposal before confirmation.
- Audit every operator action and every operator read of health data.

## 3. Non-goals

- Billing, plans, prices, or checkout (see 001/FR-032 and 001/FR-033).
- Screens. The customer UI is spec 001 and the backoffice UI is spec 003.
- Dose recommendation, diagnosis, or clinical advice.
- Sign-in with Apple.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Customer | Account of the customer app (owner or linked member) | Read and change only what belongs to their own group, as spec 001 allows |
| Visitor | Opens a public link, calendar feed, news item, or affiliate link | Only the public resource behind that token or address |
| Operator | Team member using the backoffice, with one or more roles from spec 003 | Only the actions of their roles, always audited |
| System | Scheduled work and integrations | Run without a person's session, under its own audited identity |

## 5. User scenarios

### Scenario 1: A customer confirms a dose

1. The app sends the confirmation with the customer's session.
2. The backend checks session, group, dose state, and the item's remaining amount.
3. It records the usage log, recomputes the remaining amount, and adds the fact to the feed, all or nothing.
4. It returns the dose and the updated remaining amount.

### Scenario 2: End of a window in assume mode

1. Scheduled work finds pending doses whose window has ended in groups using assume mode.
2. For each, it records the dose as taken, deducts stock, and marks the origin as automatic.
3. The person can still undo it in the app (001/AC-003.2).

### Scenario 3: An operator edits the catalog

1. A catalog editor changes a product's half-life in the backoffice.
2. The backend accepts it because the role allows it, stores the new version, and audits before and after.
3. Customers' simulator uses the new value.

### Scenario 4: Support needs to see health data

1. A support operator opens a customer account; health data is masked.
2. To see the content, they enter a justification.
3. The backend reveals it for a limited time and records who saw what, when, and why.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The backend exposes a versioned interface. Every operation has a published contract (input, output, and error shapes) derived from the code and checked by tests. | Must |
| FR-002 | Every business rule of spec 001 is enforced by the backend. A request that breaks one is rejected with a validation or rule error and nothing is saved, even if the client did not block it. | Must |
| FR-003 | Every write touching more than one entity (confirm dose, reconstitute, receive order, add item with an ad-hoc cycle, delete account) is atomic: all or nothing. | Must |
| FR-004 | Customers sign in with e-mail and password or with Google and get a short-lived session that can be renewed. Signing out ends renewal. Password recovery and change exist. An e-mail account confirms the address before first use; until then the only screen is confirmation. Recovery and invitation e-mail is sent through Gmail. | Must |
| FR-005 | Operators have accounts separate from customer accounts, sign in only through the backoffice, and get sessions the customer interface does not accept, and vice versa. A second factor is mandatory for the super admin and support roles and optional for the others. A second-factor code is accepted only once. | Must |
| FR-006 | Every customer read and write is limited to the session's group. An identifier from another group returns "not found", never the data. | Must |
| FR-007 | Every operator action is checked against the operator's roles (003/§6.1). An action outside the role is rejected and recorded. | Must |
| FR-008 | The schedule is generated and regenerated on the server whenever a change affects it, in the group's time zone, idempotently: generating twice never duplicates a dose. | Must |
| FR-009 | Scheduled work closes expired windows of groups in assume mode, recording the automatic intake (001/FR-003). | Must |
| FR-010 | Scheduled work detects upcoming expiry and low stock, creates the feed notification, and sends the device alert according to preference (001/FR-025, 001/FR-047). The same fact never produces a repeated alert. | Must |
| FR-011 | Device alerts reach the installed web app, and the store apps once the mobile app ships. The backend keeps device registrations per account and drops invalid ones. | Must |
| FR-012 | Scheduled work refreshes the USD-BRL rate from the Central Bank PTAX every hour and keeps its dated history; screens use the current rate (001/FR-042). | Must |
| FR-013 | Files (progress photos, lab results, labels) are uploaded and read only through short-lived authorized links, stored privately per group, and readable only by whoever may see them. | Must |
| FR-014 | Interpretation of free text, labels, and lab results is produced on our backend and returns a proposal with fields, ambiguities, and confidence. Health content is not sent to an outside model. The proposal is not stored as customer data until confirmation (001/NFR-004). A lab result proposal is kept sealed for at most 5 days so the person can finish it later, then deleted (decision 0019). Text and label proposals are not stored. | Must |
| FR-015 | Public endpoints without login: protocol link, calendar feed by token in a format calendar apps can subscribe to, news feed, affiliate click tracking, and the public content of spec 005 (products, categories, comparison pairs, guide articles, glossary terms, terms and privacy, and the page list). Each returns only published data or what spec 001 allows, and stops answering when revoked. | Must |
| FR-016 | The backend keeps an immutable audit: operator actions (who, role, action, target, before, after, when, from where), operator reads of health data with justification, role changes, and operator sign-ins. | Must |
| FR-017 | Deleting an account or member follows 001/NFR-002 and also removes its stored files. If other members have accounts, the group passes to the member whose account is oldest. The request may come from the customer or from a support operator; the audit records who asked. | Must |
| FR-018 | The backend serves the backoffice: account and group search and reading, catalog and guides with draft and publish, glossary terms, guide articles, categories, comparison pairs, import runs, news, feedback, affiliates (commissions and payouts), operators and roles, audit, scheduled work status, and exchange rate (spec 003). | Must |
| FR-019 | The published catalog is what the customer app reads. A compounded product created by a group belongs only to that group until a catalog editor reviews it in the backoffice and makes it public (decision 0019 item 17); a public product still appears in the global catalog only after it is published. | Must |
| FR-020 | A commission is created when someone signs up through the affiliate link, then moves through pending, approved, rejected, and paid. A payout is requested by the affiliate and moves through requested, approved, rejected, and paid. The backoffice decides (001/FR-037). | Should |
| FR-021 | Rate limits per account, per address, and per public token protect sign-in, public endpoints, and AI. Exceeding them returns a dedicated error and saves nothing. The client address is the socket address, or the value of the one header the host is configured to set. A header the host did not declare is ignored, and a declared header that does not hold exactly one IP address falls back to the socket address. | Must |
| FR-022 | Every scheduled run records start, end, items processed, and failures, and can be re-run without duplicating effects. The backoffice reads this status. | Must |
| FR-023 | Errors follow one format: stable code, translatable message (English and Portuguese), and, for validation, the list of offending fields. | Must |
| FR-024 | Publishing, unpublishing, or archiving public content refreshes the public site before the backoffice gets its confirmation, through a signed call to the site (005/FR-019). If the site does not confirm within 10 seconds, the content stays published, the refresh goes to a retry queue, and the backoffice reads it as pending until it succeeds. | Must |
| FR-025 | The catalog import of spec 006 writes through the scheduled-work database role, reads x-synth with read-only access, and is audited as one run. | Must |
| FR-026 | Web clients keep the access credential in memory only. The renewal credential travels only in a cookie that scripts cannot read, sent only over HTTPS and only to the client's own origin. Every request authenticated by that cookie also carries an anti-forgery token. Each renewal replaces the renewal credential; reusing an old one ends every session of that sign-in. | Must |
| FR-027 | Customer and operator passwords are 12 to 128 characters long, accept any Unicode character, have no composition rules, and are never truncated. A password on the list of the 100,000 most common breached passwords is refused; the check runs on the backend and the password never leaves it. The form shows a strength indicator while the person types. | Must |
| FR-028 | After a password change, a password recovery, an e-mail change, or a second-factor enrollment or removal, the account receives an e-mail notice through the account mail service (decision 0057). The notice holds no secret and no link that signs anyone in. | Must |
| FR-029 | Changing the password, changing the e-mail, removing a second factor, exporting data, and deleting the account require the current password again, or a fresh Google sign-in for Google accounts. | Must |
| FR-030 | A customer renewal lasts at most 30 days from sign-in and ends after 7 days without use (decision 0006). The person lists their active sessions with device and last use, and ends one or all of them after FR-029. A password or second-factor change ends every other session of that account. | Must |
| FR-031 | The account owner downloads the group's data as JSON, stored files included, after FR-029. The download link is short-lived and single-use, and the export is audited. | Must |
| FR-032 | Operational logs record sign-in success and failure, renewal reuse, access denials, validation failures, and refused second-factor codes, each with account identifier, address, and correlation code and without secrets (NFR-006). A burst of sign-in failures and any renewal reuse alert the owner. | Must |

### Acceptance criteria

- **AC-001.1** — Given the published contract, when the contract suite runs against the backend, then every operation answers in the described shape, errors included.
- **AC-002.1** — Given a second cycle of the same substance and member, when a customer sends it directly to the backend, then it is rejected with a rule error and nothing is saved.
- **AC-003.1** — Given a failure in the middle of a dose confirmation, when the operation aborts, then neither the usage log nor the dose state change exists.
- **AC-004.1** — Given an expired customer session, when the app renews it while renewal is still valid, then it gets a new session; when the person signed out before, then renewal is rejected.
- **AC-005.1** — Given an operator session, when it calls a customer operation, then it is rejected; and given a customer session, when it calls a backoffice operation, then it is rejected.
- **AC-005.2** — Given a catalog editor with no second factor, when they sign in with e-mail and password, then they use the backoffice. They may turn a second factor on later.
- **AC-005.3** — Given a super admin or support operator with no second factor, when they sign in, then they must enroll one before any other action.
- **AC-005.4** — Given a second-factor code already accepted, when it is sent again within its time window, then it is refused and the refusal is logged.
- **AC-006.1** — Given an item of group A, when a customer of group B asks for it by identifier, then they get "not found".
- **AC-007.1** — Given an operator with only the support role, when they try to publish a product, then the backend rejects it and the attempt is audited.
- **AC-008.1** — Given an active usage, when schedule generation runs twice for the same period, then there is exactly one planned dose per day and time.
- **AC-009.1** — Given a group in assume mode and a pending dose whose window ended, when the job runs, then the dose is taken with automatic origin and stock is deducted; when it runs again, then nothing changes.
- **AC-010.1** — Given an item expiring in 3 days and alerts on, when the job runs twice the same day, then there is one notification and one device alert.
- **AC-012.1** — Given a new rate fetched, when the job finishes, then the current rate changes and the previous one stays in history with its date.
- **AC-013.1** — Given a photo of group A, when someone without permission requests the file from storage, then access is denied; when the group owner asks, then they get a link that expires.
- **AC-014.1** — Given free text, when the interpretation service answers, then no customer data was saved before confirmation.
- **AC-015.1** — Given a revoked calendar token, when a visitor requests the feed, then the answer is "not found".
- **AC-016.1** — Given a support operator who asks to see health notes with a justification, when the read happens, then the audit keeps operator, account, fields read, justification, and time.
- **AC-017.1** — Given a deletion requested by support, when it completes, then account, data, and files can no longer be read, and the audit keeps who asked.
- **AC-019.1** — Given a compounded product of group A, when group B reads the catalog, then it does not appear.
- **AC-021.1** — Given the sign-in limit exceeded from an address, when another attempt arrives, then a limit error is returned and the password is not checked.
- **AC-021.2** — Given a host that declares its client-address header, when two clients behind the same proxy sign in, then each has its own limit; and given no declared header, when a client sends one, then it does not change the address the limit uses.
- **AC-022.1** — Given a run that failed midway, when it is re-run, then items already processed are not processed again.
- **AC-015.2** — Given a draft product, when the public product endpoint is called with its slug, then it answers "not found".
- **AC-024.1** — Given the site does not answer, when an editor publishes a product, then the product is published, the refresh is queued, and the backoffice reads it as pending until a retry succeeds.
- **AC-025.1** — Given an import run, when it finishes, then one audit record holds its source and counts.
- **AC-026.1** — Given a cookie-authenticated renewal request without the anti-forgery token, when it arrives, then it is rejected and no credential is issued.
- **AC-026.2** — Given a renewal credential already used once, when it is used again, then every session of that sign-in ends.
- **AC-027.1** — Given an 11-character password, a 128-character password, and a common breached password, when each is set, then the first and the third are refused with a validation error and the second is accepted unchanged.
- **AC-028.1** — Given a password change, when it completes, then the account's e-mail receives a notice that holds no secret and no sign-in link.
- **AC-029.1** — Given a signed-in customer, when they change the e-mail without the current password, then the change is refused and nothing is saved.
- **AC-030.1** — Given two sessions of one account, when the password is changed in one of them, then the other cannot renew.
- **AC-030.2** — Given a renewal credential unused for 7 days, or issued 30 days ago, when it is used, then renewal is rejected and the person signs in again.
- **AC-031.1** — Given an account owner who entered the password again, when they request the export, then they receive the group's data and files once, and an audit record names the request.
- **AC-032.1** — Given a failed sign-in, when the logs are read, then an entry has the account identifier, address, and correlation code, and no password or token.
- **AC-032.2** — Given no log file configured, when a request fails with an unexpected error, then standard error has one line with the correlation code, method, path, error class, database code, and code location, and without the error message, which can carry a stored value. A request target that is not a valid URL is still answered and logged, without the target. A path token (group export, protocol link, calendar) is redacted in this line and in the access line.
- **AC-023.1** — Given a validation error and Portuguese as language, when the backend answers, then the body carries the stable code, the Portuguese message, and the offending fields.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Data is encrypted in transit. At rest, besides storage-level encryption, the health fields of 001/NFR-001 are encrypted by the application with keys kept outside the database. | Plan review and a test that the stored value is unreadable without the key |
| NFR-002 | Passwords are never stored in a recoverable form; secrets and keys never live in the repository. | Review and secret scanning in CI |
| NFR-003 | Database and files are hosted in the eastern United States. Health data is handled under United States law for patient health data. | Configuration checked in the plan |
| NFR-004 | Common reads answer within 300 ms at p95 on the load-test dataset. Confirming a dose answers within 500 ms. | Load test |
| NFR-005 | A daily database backup is kept 30 days, with a tested restore. | Recorded restore drill |
| NFR-006 | Operational logs contain no health data, passwords, or tokens, and identify each request by a correlation code. An unexpected error is always logged, to standard error when no log file is configured. | Test that searches logs for sensitive fields |
| NFR-007 | 99% line coverage of production code by unit and end-to-end tests (001/NFR-006), including contract and cross-group isolation tests. | Suite report |
| NFR-008 | Database schema changes are versioned, reversible when possible, and applied by the pipeline, never by hand in production. | Pipeline and review |
| NFR-009 | Writes tolerate resending: a write sent again with the same client-provided idempotency key is not applied twice. | Test resending the same confirmation |

## 8. Domain terms and data

Business entities: see spec 001, section 8. This spec adds:

| Term | Meaning |
| --- | --- |
| Customer session | Stored renewal row of one sign-in: account, sign-in family, renewal hash, signed-in at, last used at, replaced at, revoked at, and user agent. The short-lived access credential carrying account and group is signed and not stored |
| Account token | Confirmation or recovery code of one account, stored only as a hash, with its kind and expiry |
| Operator | Team member with a backoffice account, roles, a disabled moment, and a second factor (mandatory for super admin and support). The password hash and the second-factor secret are sealed and never returned |
| Operator session | Token hash, created at, last used at, ended at. Ends after 30 minutes without use (003/FR-002) |
| Site refresh | Signed request that makes the public site show published content; queued and retried when the site does not answer |
| Renewal credential | Long-lived credential in a script-inaccessible cookie, replaced on every renewal |
| Role | Super admin, catalog editor, support, or affiliate finance (spec 003) |
| Audit record | Immutable fact: who, role, action, target, before, after, justification, when, from where, result, and correlation id. The justification is required for a health-data reveal, a deletion, and a manual exchange rate |
| Scheduled run | One execution of scheduled work: name, start, end, items, failures, status. Status: running, succeeded, partial, failed. A run without an end for more than one hour is failed and alerts the super admin |
| Exchange rate | USD-BRL value for one hour, with source (automatic or manual) and a reason required for a manual rate. A manual rate wins over the automatic rate of the same hour |
| Device registration | Alert address of one device of one account, with platform, created at, last seen at, and invalidated at. A push refusal marks it invalid; it is deleted 30 days later |
| Idempotency key | Client-sent identifier so the same write is not repeated. Stored with the group, a request hash, the response, and an expiry 24 hours later. The same key with another body is refused with 422 |
| Catalog version | The publication of spec 003: the published version of a product or guide, with who published it. A draft is the catalog draft of spec 003 |

## 9. Health data and privacy

- **Data involved:** everything in spec 001 (health profile, doses, protocols, photos, lab results, notes) and the files.
- **Who can see it:** the group itself, per spec 001. Operators see health data masked; content requires a justification, is temporary, and is audited (support or super admin role). Catalog editors and affiliate finance never see health data.
- **At rest and in transit:** NFR-001.
- **Retention and deletion:** per 001/NFR-002 and FR-017. The audit is kept after deletion, without the health content, for the period required by United States law on patient health data.

## 10. Edge cases and errors

- Two simultaneous confirmations of the same dose: one wins, the other gets "already confirmed", and stock is deducted once.
- Scheduled work and a person acting on the same dose: the person's action wins if it arrives before the window closes.
- AI service down or slow: "unavailable" answer and the form continues manually (spec 001, section 10).
- File upload that never completes: no record points to a missing file.
- Exchange rate unavailable: keep the last rate and show its date.
- Invalid device registration: only that alert fails, the registration is removed, the rest continues.
- Operator removed while signed in: the next request is rejected.

## 11. Open questions

Resolved by the owner on 2026-11-29: e-mail confirmation before first use; Gmail for recovery and invitations; US East hosting; United States patient-health law; daily backup kept 30 days; audit kept for the period that law requires; interpretation stays on our backend; optional operator second factor; group passes to the oldest member account. Read latency is 300 ms at p95 and dose confirmation is 500 ms.

Changed by the owner on 2026-12-06: the second factor is mandatory for super admin and support (decision 0005, spec 006 FR-015).

Nothing in this spec is still open.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-11-29 | Created: single backend for customer app and backoffice; operators separate from customers. | Eduardo Almeida |
| 2026-11-29 | Translated to English; technology moved to decision 0002; unconfirmed numbers marked as proposals; cross-spec references qualified. | Eduardo Almeida |
| 2026-11-29 | Owner set PTAX hourly and affiliate commission and payout states, matching spec 001. | Eduardo Almeida |
| 2026-11-29 | Owner set confirmation, Gmail, US East, backup, audit, in-house interpretation, optional second factor, and group succession. | Eduardo Almeida |
| 2026-11-29 | Owner confirmed the latency targets. Nothing left open. | Eduardo Almeida |
| 2026-11-29 | Owner marked the spec Approved. | Eduardo Almeida |
| 2026-11-29 | Implementation started at T-001 (monorepo toolchain). | Eduardo Almeida |
| 2026-12-06 | Amendment from decision 0005 and specs 005 and 006 (XNU-33), approved by the owner: mandatory second factor for super admin and support (FR-005); public content endpoints (FR-015); site refresh (FR-024); catalog import (FR-025); web session cookies with anti-forgery tokens and renewal rotation (FR-026); store apps later (FR-011) | Claude for Eduardo Almeida |
| 2026-12-06 | Amendment from the ASVS Level 2 checklist (XNU-36), approved by the owner: password policy and breached-password check (FR-027), security notices (FR-028), re-authentication (FR-029), session control with the lifetime of decision 0006 (FR-030), data export (FR-031), security event logging and alerts (FR-032), single-use second-factor codes (FR-005, AC-005.4) | Claude for Eduardo Almeida |
| 2026-12-11 | Owner answered the data-model gaps (decision 0019): stored renewal row and account token, operator session, audit justification and result, scheduled-run status, hourly exchange rate with a manual reason, device validity, idempotency request hash, and sealed lab proposals for 5 days. | Claude Code for Eduardo Almeida |
| 2026-12-24 | Onboarding audit (XNU-315), resolved at the owner's request: client address from the declared host header only (FR-021, AC-021.2) and an unexpected error is never silent (NFR-006, AC-032.2). | Claude Code for Eduardo Almeida |
| 2026-12-26 | FR-028 names the account mail service and not Gmail, because the owner accepted decision 0057 (spec 035). | Claude Code for Eduardo Almeida |
| 2026-12-27 | FR-024 read with spec 039: the refresh first clears the read cache and then generates the pages, for every write of public content. | Claude Code for Eduardo Almeida |

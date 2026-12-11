# 0019: Answers to the data model's open gaps

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma, 003-backoffice, 004-modelo-dados, 006-seed-and-catalog-import, 008-nutrition

## Context

The data-model canvas (spec 004) showed 28 gaps in 23 entities. A gap is a place where a spec is
silent, two specs disagree, or the domain code stores something that no spec names (004/FR-003).
The owner answered every gap, one question at a time, on 2026-12-11. Where the database already
held an answer, the owner chose to align the specs with it. This record keeps those answers in
one place. The specs and the schemas in `schemas/entities` now state them, so the canvas shows no
open gap.

## Decision

### Identity

1. **Account and group (gaps 1, 2, 16).** The account holds the e-mail, the moment the e-mail was
   confirmed, and the device time zone captured at sign-up. The password is stored only as a hash,
   in a separate credential row that the customer role cannot read. A Google subject is stored on
   the account, optional, once Google sign-in exists. The group holds the name, the time zone, and
   the confirmation mode, as decision 0010 states.
2. **Customer session (gaps 7, 8, 9).** The short-lived access credential is a signed token and is
   not stored. A customer session is the stored renewal row: account, sign-in family, renewal
   hash, sign-in moment, last use, replaced at, revoked at, and the device's user agent. Every
   renewal replaces the hash, and reuse of a replaced hash revokes the whole family (002/FR-026,
   decision 0006). Confirmation and recovery codes are a separate entity, the account token,
   stored only as a hash, with its kind and expiry.
3. **Device registration (gap 12).** A registration belongs to one account and holds the push
   address, platform, creation moment, last time seen, and the moment it became invalid. When the
   push service refuses a send, the registration is marked invalid. An invalid registration is
   deleted 30 days later.
4. **Legal acceptance (gap 20).** Each acceptance is one row: account, document (terms or
   privacy), version, and moment. A newly published version blocks the app until the person
   accepts it. Earlier rows stay as the history.

### Platform

5. **Audit record (gap 3).** The record keeps result and correlation id, and adds a
   justification. The justification is required for a health-data reveal, an account or member
   deletion, and a manual exchange rate, and is empty for other actions.
6. **Deletion request (gaps 10, 11).** States: `pending_confirmation`, `confirmed`, `completed`,
   `cancelled`, and `expired`. A request that is not confirmed by e-mail within 7 days expires.
   The requester is either the account (`requestedByAccount`) or a support operator
   (`requestedByOperator`), exactly one of them, and `requestedVia` says `app` or `support`.
7. **Exchange rate (gap 13).** One rate per hour: value, effective hour, source (`automatic` or
   `manual`), and a reason that is required when the source is manual. A manual rate wins over the
   automatic rate of the same hour. Who recorded it is in the audit record.
8. **Idempotency key (gap 17).** The row holds the group, the key, a hash of the request, the
   stored response, and an expiry 24 hours after the first request. The same key with a different
   request body is refused with 422 instead of returning the earlier response.
9. **Operator and operator session (gaps 22, 23).** The operator lists roles and a disabled
   moment, which is the "active" flag of spec 003. The password hash and the second-factor secret
   exist, sealed, and are never returned or shown. An operator session is its own entity: token
   hash, creation, last use, and end. It ends after 30 minutes without use (003/FR-002).
10. **Reveal (gap 26).** A reveal holds the operator, the member, the item kind (dose note, health
    profile, lab result, or measurement), the item id, the justification, the reveal moment, and
    the expiry. The duration is 15 minutes by default. A super admin changes it as a platform
    setting, between 5 and 60 minutes, and the change is audited. The revealed content is never
    copied into the reveal or the audit record.
11. **Scheduled run (gap 28).** The run stores its status: `running`, `succeeded`, `partial` (some
    items failed), or `failed`. A run without an end for more than one hour becomes `failed`. A
    failed run alerts the super admin.

### Catalog

12. **Blend component (gap 4).** When a blend names a component that is not imported, the link is
    kept with the component's source id and without a product. A later import that brings the
    component completes the link, and the blend can then be published.
13. **Catalog draft (gap 5).** A draft holds the subject, the proposed content as a snapshot, its
    state (`draft`, `published`, or `discarded`), who created and last edited it, and when.
    Publishing creates an immutable publication, which is the version. Spec 002's "catalog
    version" is that publication.
14. **Food confirmation (gap 14).** The confirmation holds the operator who confirmed it and the
    moment, so the provenance screen shows them without reading the audit. The audit record also
    keeps the event.
15. **Formula component (gap 15).** Compounded product, name, quantity, and unit are all four
    required.
16. **News item (gap 21).** Title and summary in Portuguese and English, source, destination link,
    publish moment (a future moment schedules it), state (`draft`, `scheduled`, `published`, or
    `withdrawn`), and the withdrawal moment. The item has no body of its own.
17. **Product created by a group (gap 25).** A compounded product created by a group has
    `compounded` set and its group as the creator. By default only that group sees it. A catalog
    editor sees new group-created products in the backoffice and decides whether to make one
    public or keep it private. The decision records who reviewed it and when. A public product
    enters the catalog and reaches the site only after it is published, like any other product.
    The group stays recorded as its creator.

### Protocol and progress

18. **Injection site (gap 18).** The eight initial sites belong to the system and are the same for
    everyone. A site that a person adds belongs to that member, because site rotation follows one
    body.
19. **Lab result proposal (gap 19).** The automatic proposal read from a lab file is stored sealed,
    like other health data, for at most 5 days so the person can come back to it. It is deleted
    when it is confirmed, discarded, or expired. It is a lab result proposal, not a lab result,
    and nothing counts it as customer data until the person confirms it. A confirmed result
    records whether it was typed or came from a proposal. This reverses the earlier rule of
    002/FR-014 for lab results only. Text and label proposals are still not stored.
20. **Routine window (gap 27).** A window has a name, a start time, an end time, and an order. A
    group's windows are the default for every member. A member can have windows of their own,
    which replace the group's for that member. A protocol points at a window, and a dose ends at
    its window's end, which replaces the end-of-day default of decision 0010. Confirming or
    rejecting a whole window is behavior, not a stored field.
21. **Commission and payout (gaps 6, 24).** A rejected commission requires a rejection reason. A
    rejected payout requires a rejection reason. A paid payout requires the payment moment and an
    external reference, such as the transfer id. Who decided is in the audit record.

## Consequences

- The specs name every stored attribute. The canvas has no open gap, and a new gap appears only
  when a spec or the code changes again.
- Several answers need database and application work: account Google subject, audit
  justification, deletion request states and requester links, device registration ownership and
  validity, exchange-rate reason, idempotency request hash, operator session expiry, reveal
  duration setting, scheduled-run status, blend links without a product, draft snapshots, food
  confirmation author, news item fields, group product review, member injection sites, sealed lab
  proposals, routine windows, and the affiliate decision fields. Each item is a task in Linear
  (XNU), and a task is done only when its end-to-end test passes against Postgres (AGENTS.md
  section 9).
- Storing lab proposals adds sealed health data that did not exist before. The mitigation is the
  same sealing as health fields (decision 0012), a hard 5-day expiry enforced by the scheduled
  work, deletion on confirm or discard, and no operator access except through a reveal.
- A configurable reveal duration could be set too long. The mitigation is the 5 to 60 minute
  bound, the super-admin-only setting, and the audit of every change.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep each gap open until its feature is built | The canvas would stay a list of questions, and new work would keep guessing. |
| Move the time zone and confirmation mode back to the account | Contradicts decision 0010 and the shared clock of a group. |
| Keep lab proposals only on screen | The owner wants a person to be able to finish a long lab file later. |
| A fixed reveal duration | The owner wants operators to adjust it. The bound keeps it short. |

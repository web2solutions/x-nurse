# Tasks 003: Backoffice

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Traceability:** [traceability.md](traceability.md) (AC → test mapping, XNU-15)
- **Last updated:** 2026-12-25
- **Approved:** by the owner on 2026-12-06 (XNU-34)

Linear (team XNU) tracks the work; this file traces requirements to tests (constitution X).

## Phase A: domain rules (reopened)

The tasks below were checked before 2026-12-06. A check means the domain rule and its unit test exist. It does not mean the feature works end to end: there was no persistence, real API, or screen behind it (XNU-28). They stay as the record of the domain rules. On 2026-12-06 the owner reopened them: each one is done only when a Playwright test drives the real screen, through the real API, against real Postgres, and covers the task's acceptance criterion.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Separate Vite origin, `noindex`, no shared cookie or domain, no IP allowlist, no VPN | FR-001, NFR-001, NFR-006 | 002/T-024 | Customer sign-in is denied; header and domain check |
| T-002 | Operator sign-in, optional TOTP, 30-minute idle timeout | FR-002 | T-001 | e2e; idle session must sign in again |
| T-003 | English and Portuguese for every screen | FR-023 | T-001 | e2e of one flow in each language |
| T-004 | Route guards from §6.1; forged call still fails on the backend | FR-003 | T-002 | Direct call as catalog editor to reveal is rejected |
| T-005 | Invite, grant, remove, deactivate; last super admin cannot be removed | FR-004 | T-004 | e2e |
| T-006 | Confirm dialog; destructive actions require typing the target | FR-022 | T-001 | Unit test of the dialog |
| T-007 | Catalog list, draft, solo publish, bilingual guide, archive, version restore | FR-005, FR-006, FR-007, FR-008, FR-009 | T-004 | e2e of AC-006.1, AC-007.1, and AC-009.1 |
| T-008 | News draft, schedule, publish, withdraw, both languages | FR-010 | T-007 | e2e |
| T-009 | Account search with masked health data | FR-011 | T-004 | e2e; health value is not in the first payload |
| T-010 | Justified, time-limited reveal, audited before success | FR-012, NFR-002 | T-009 | e2e; failed audit does not show success |
| T-011 | Deletion request confirmed by typing the e-mail | FR-013 | T-009 | e2e; group succession matches 001/NFR-002 |
| T-012 | Resend recovery and confirmation; no password field | FR-014 | T-009 | e2e; review finds no password control |
| T-013 | Feedback inbox: read, resolved, archived, notes | FR-015 | T-004 | e2e |
| T-014 | Affiliate list and commission and payout actions | FR-016, FR-017 | T-004 | e2e of each state |
| T-015 | Audit query and background export | FR-018 | T-010 | e2e |
| T-016 | Job status, re-run, rate history, manual rate with reason | FR-019, FR-020 | T-004 | e2e |
| T-017 | Aggregate dashboard with no name, e-mail, or health data | FR-021 | T-004 | e2e of AC-021.1 |
| T-018 | Publish terms and privacy; customer app blocks until acceptance | FR-024 | T-004, 001/T-003 | e2e across both apps |
| T-019 | Desktop e2e on the two latest Chrome releases | NFR-003 | T-007 | One run on each of the two latest desktop Chrome releases |
| T-020 | WCAG 2.1 AA | NFR-005 | T-007 | Automated check and the manual review note |
| T-021 | 99% line coverage of backoffice production code | NFR-004 | T-002 | Suite report |

### Phase A progress

- [ ] T-001 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-002 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-003 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-004 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-005 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-006 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-007 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-008 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-009 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-010 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-011 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-012 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-013 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-014 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-015 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-016 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-017 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-018 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-019 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-020 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)
- [ ] T-021 (domain rule only; reopened 2026-12-06, needs e2e against real Postgres)

## Phase B: end to end

Each task delivers persistence, the `/v1` API, the screen in `apps/backoffice-web`, and the tests named in Verification, written first. A task is checked only when its acceptance tests pass end to end against PostgreSQL with row-level security, not against stubs. UI lives in `apps/backoffice-web` (decision 0005) on `/v1/admin/*`.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-101 | Separate Vite origin, `noindex`, no shared cookie or domain, no IP allowlist, no VPN | FR-001, NFR-001, NFR-006, AC-001.1 | T-001, 002/T-124 | Playwright e2e and API tests of AC-001.1 |
| T-102 | Operator sign-in, second factor mandatory for super admin and support and optional for the others, 30-minute idle timeout | FR-002, AC-002.1, AC-002.2, AC-002.3 | T-002, T-101 | Playwright e2e and API tests of AC-002.1, AC-002.2, AC-002.3 |
| T-103 | English and Portuguese for every screen | FR-023, AC-023.1 | T-003, T-101 | Playwright e2e and API tests of AC-023.1 |
| T-104 | Route guards from §6.1; forged call still fails on the backend | FR-003, AC-003.1 | T-004, T-102 | Playwright e2e and API tests of AC-003.1 |
| T-105 | Invite, grant, remove, deactivate; last super admin cannot be removed | FR-004, AC-004.1 | T-005, T-104 | Playwright e2e and API tests of AC-004.1 |
| T-106 | Confirm dialog; destructive actions require typing the target | FR-022, AC-022.1 | T-006, T-101 | Playwright e2e and API tests of AC-022.1 |
| T-107 | Catalog list, product editor for every type and the spec 006 model, bilingual publish rule naming missing texts, archive, version restore, operator edit recorded for imports | FR-005, FR-006, FR-007, FR-008, FR-009, AC-006.1, AC-006.2, AC-006.2, AC-007.1, AC-008.1, AC-009.1 | T-007, T-104 | Playwright e2e and API tests of AC-006.1, AC-006.2, AC-007.1, AC-008.1, AC-009.1 |
| T-108 | News draft, schedule, publish, withdraw, both languages | FR-010, AC-010.1 | T-008, T-107 | Playwright e2e and API tests of AC-010.1 |
| T-109 | Account search with masked health data | FR-011, AC-011.1 | T-009, T-104 | Playwright e2e and API tests of AC-011.1 |
| T-110 | Justified, time-limited reveal, audited before success | FR-012, NFR-002, AC-012.1 | T-010, T-109 | Playwright e2e and API tests of AC-012.1 |
| T-111 | Deletion request confirmed by typing the e-mail | FR-013, AC-013.1 | T-011, T-109 | Playwright e2e and API tests of AC-013.1 |
| T-112 | Resend recovery and confirmation; no password field | FR-014 | T-012, T-109 | End to end: e2e; review finds no password control |
| T-113 | Feedback inbox: read, resolved, archived, notes | FR-015, AC-015.1 | T-013, T-104 | Playwright e2e and API tests of AC-015.1 |
| T-114 | Affiliate list and commission and payout actions | FR-016, FR-017, AC-017.1 | T-014, T-104 | Playwright e2e and API tests of AC-017.1 |
| T-115 | Audit query and background export | FR-018, AC-018.1 | T-015, T-110 | Playwright e2e and API tests of AC-018.1 |
| T-116 | Job status, re-run, rate history, manual rate with reason | FR-019, FR-020, AC-019.1 | T-016, T-104 | Playwright e2e and API tests of AC-019.1 |
| T-117 | Aggregate dashboard with no name, e-mail, or health data | FR-021, AC-021.1 | T-017, T-104 | Playwright e2e and API tests of AC-021.1 |
| T-118 | Publish terms and privacy; customer app blocks until acceptance | FR-024 | T-018, T-104, 001/T-103 | End to end: e2e across both apps |
| T-119 | Desktop e2e on the two latest Chrome releases | NFR-003 | T-019, T-107 | End to end: One run on each of the two latest desktop Chrome releases |
| T-120 | WCAG 2.1 AA | NFR-005 | T-020, T-107 | End to end: Automated check and the manual review note |
| T-121 | 99% line coverage of backoffice production code | NFR-004 | T-021, T-102 | End to end: Suite report |
| T-122 | Glossary editor, seeded drafts included | FR-025, AC-025.1 | T-107 | Playwright e2e of AC-025.1 |
| T-123 | Guide article editor with related products and terms | FR-026, AC-026.1 | T-107 | Playwright e2e of AC-026.1 |
| T-124 | Category management; category in use cannot be deleted | FR-027, AC-027.1 | T-107 | Playwright e2e of AC-027.1 |
| T-125 | Curated comparison pairs, at most six per category | FR-028, AC-028.1 | T-107 | Playwright e2e of AC-028.1 |
| T-126 | Publish waits for the site refresh; pending state after 10 seconds and success on retry | FR-029, AC-029.1 | T-107, 002/T-133 | Playwright e2e of AC-029.1 with the site stopped |
| T-127 | Content origin and import date on products; import runs list | FR-030, AC-030.1 | T-107, 002/T-134 | Playwright e2e of AC-030.1 |
| T-128 | Operator password policy, security notices, and refused second-factor replay | FR-002, AC-002.4 | T-102, 002/T-136, 002/T-137 | Playwright e2e and API test of AC-002.4 |
| T-129 | Imported-field provenance: every contributing value, confirm one, later import keeps it, member log refused | FR-031, AC-031.1, AC-031.2, AC-031.3 | T-127, T-130 | Playwright e2e and API tests of AC-031.1, AC-031.2, and AC-031.3 |
| T-130 | Schema file for a contributing value, before a provenance row is persisted. The catalog test includes it | 004/FR-001, 004/FR-002, FR-031 | T-127 | `apps/model/src/read-schemas.test.ts` lists the entity and no provenance row exists before this task |
| T-131 | Audit justification column: recorded on health reveal, deletion request and manual exchange rate events, NULL elsewhere; CSV export and detail panel show it | FR-018, decision 0019 item 5 | T-110, T-111 | Postgres API tests and `e2e/health-reveal.spec.ts` assertion on `audit_events.justification` |

### Phase B progress

- [x] T-101 (XNU-229: `e2e/operator-boundaries.spec.ts` verifies a confirmed customer session, a rejected operator session check, password rejection and the separate noindex origin. `apps/backoffice/src/origin.test.ts` checks cookie, domain, network and build settings.)
- [x] T-102 (XNU-229: `e2e/catalog-provenance.spec.ts` requires first-time support enrollment before operator access. `e2e/operator-session.spec.ts` checks the editor session and expiry. `e2e/operator-auth.spec.ts` checks super admin enrollment and replay.)
- [ ] T-103 (partial, XNU-67: language switch kept on the device, document language, sign-in, menu, shell, kit and dashboard in English (AC-023.1), `e2e/backoffice-language.spec.ts`; the audit screen is covered by XNU-159. XNU-229 verifies product origin and both conflicting source labels in PT and EN in `e2e/catalog-provenance.spec.ts`. `e2e/operator-areas.spec.ts` verifies both languages on the headings of all 19 areas. XNU-360 adds invitation, confirmation, status and food labels. See the verification matrix in `traceability.md` and rerun on the integrated branch.)
- [x] T-104 (XNU-80: catalog screen denies affiliate finance and the API audits it, `e2e/catalog-publish.spec.ts` AC-003.1; XNU-229 verifies the account menu and URL guard, member data refusal and import access for editor and support in `e2e/catalog-provenance.spec.ts`. XNU-359 checks permissions and audit records on the three harm-control editor operations. `e2e/operator-areas.spec.ts` checks all 19 areas for all four roles via menu, URL and API.)
- [x] T-105 (XNU-67: invite by e-mail, accept, regrant, deactivate and reactivate on Postgres; last super admin refused by a database trigger; `e2e/operators.spec.ts`, `operator-admin-flow.test.ts` AC-004.1)
- [ ] T-106 (partial, XNU-229: `e2e/deletion-requests.spec.ts` and `e2e/catalog-provenance.spec.ts` verify exact targets for account and member deletion and product archive. The shared dialog rejects empty or padded values and clears the input. XNU-360 adds the action and target for the remaining operator writes. Check the changed suites on the integrated branch.)
- [x] T-107 (XNU-80: list, draft, bilingual publish rule, archive on Postgres with e2e; XNU-155: every product guide section of 006 §8 edits in PT and EN with per-language preview, the publish refusal names each missing text, and the operator text prevails over the imported guide publicly, `e2e/guide-editor.spec.ts` AC-007.1; XNU-229: shelf-life text without days is refused at publish, `e2e/catalog-provenance.spec.ts` AC-006.2; XNU-357: `e2e/catalog-versions.spec.ts` covers the half-life edit, publication audit and version restore on both screens. `packages/adapters/src/catalog-flow.test.ts` covers refused, unchanged and cleared values and a failed audit followed by retry. XNU-229: verify a published seed before and after an audit failure and after retry, then the rendering, interaction and removal of the half-life chart in `e2e/catalog-provenance.spec.ts` (AC-006.2). XNU-229: `e2e/catalog-versions.spec.ts` checks the type refusal, six product forms and category, type and state filters. `e2e/catalog-provenance.spec.ts` verifies the operator edit after another import and stock visibility after archive. See the AC-006.1 boundary in traceability.)
- [x] T-108 (XNU-51: news draft, schedule, publish, withdraw in both languages; scheduled publications stay hidden by policy until visible_from; `e2e/editorial.spec.ts`, `editorial-flow.test.ts` AC-010.1; XNU-173: the stored news state follows decision 0019 item 16 — `draft`, `scheduled`, `published`, `withdrawn` — with the withdrawal moment stored, `scheduled` flipping to `published` on the operator read after `visible_from`, without a job; XNU-323: a withdrawn version stays private when a later one is scheduled, AC-010.2)
- [x] T-109 (XNU-94, XNU-229: `e2e/backoffice-real-reads.spec.ts` and `e2e/health-reveal.spec.ts` cover the account drawer, search by e-mail and linked member name, and masked data. `packages/adapters/src/backoffice-account-search.test.ts` checks identifier search, member counts, wildcard escaping and account isolation. Reveal, deletion and support mail are covered by T-110 through T-112.)
- [x] T-110 (XNU-67: masked list, justified reveal for 5 to 60 minutes, app_reveal role with reveal-bound policies, audited reads; `e2e/health-reveal.spec.ts`, `health-reveal-flow.test.ts` AC-012.1)
- [x] T-111 (XNU-67: request with reason, e-mail confirmation, completion by typing the e-mail through CloseAccount, 7-day expiry; XNU-153: the same request for one member of the account's group, completed by typing the member name through CloseMember while the account and its data remain; `e2e/deletion-requests.spec.ts`, `deletion-request-flow.test.ts` AC-013.1)
- [x] T-112 (XNU-67: resend confirmation and send recovery from Contas, no password control; `e2e/backoffice-real-reads.spec.ts`, `account-support-flow.test.ts`)
- [x] T-113 (XNU-67: customer sends from `/feedback` in the app; support filters by state, adds notes, and moves new, read, resolved, archived on Postgres; contact e-mail joined only when allowed; `e2e/feedback.spec.ts`, `feedback-flow.test.ts` AC-015.1)
- [x] T-114 (XNU-67: affiliate list with clicks, sign-ups, pending, balance and paid; commission and payout decisions with a required reason to reject and date plus external reference to pay, enforced by the use case and by table checks; `e2e/affiliates.spec.ts` AC-017.1, `affiliate-flow.test.ts`; the affiliate's own side is XNU-157)
- [x] T-115 (XNU-83: audit query filters, pagination, detail and CSV export on Postgres; `e2e/audit.spec.ts` AC-018.1 and §6.1 read-own)
- [x] T-116 (XNU-67: Rotinas lists each job with its last run, duration, items and failures, reads a run open for over an hour as failed, and re-runs it with the operator recorded (AC-019.1); Câmbio shows the rate in use and 48 hours of history and records a manual rate with a reason that wins its hour; `e2e/operations.spec.ts`, `operations-flow.test.ts`; the automatic rate source is XNU-158)
- [x] T-117 (XNU-94, XNU-67: aggregate cards and the 14-day series on the real API with no personal data (AC-021.1), plus failed and partial scheduled runs of the last 7 days; `e2e/backoffice-real-reads.spec.ts`, `e2e/operations.spec.ts`)
- [x] T-118 (XNU-67: terms and privacy versions published by the super admin; acceptance recorded per version at sign-up and on the customer app's acceptance screen, which holds the app until accepted; `e2e/legal-acceptance.spec.ts` across both apps, run in its own Playwright project after the suite; `legal-documents-flow.test.ts`)
- [x] T-119 — Chrome for Testing 158 and 159. See [desktop verification](verification-20261225.md).
- [x] T-120 — [Automated checks and manual review](verification-20261225.md). The dashboard regression in `e2e/backoffice-visual.spec.ts` passed on both Chrome versions at 136956c0.
- [x] T-121 — [Merged production coverage](verification-20261225.md#t-121-coverage-measurement) reached 99.22% at `45c1a4b5`.
- [x] T-122 (XNU-51: glossary editor with import drafts from the catalog vocabulary in the seed; publish refused naming both definitions; versions and restore; `e2e/editorial.spec.ts`, `editorial-flow.test.ts` AC-025.1, AC-009.1)
- [x] T-123 (XNU-51: guide article editor with category, date, related products and terms; publish names the missing Portuguese body; `e2e/editorial.spec.ts` AC-026.1)
- [x] T-124 (XNU-51: product categories with color and guide categories in both languages; create, rename, delete by typing the name; a category in use is disabled on screen and refused by the API with 409; `e2e/categories.spec.ts`, `content-categories-flow.test.ts` AC-027.1)
- [x] T-125 (XNU-51: comparison pairs per product category, six at most, both products published and of the category, checked under the category row lock; public route for the site; `e2e/comparison-pairs.spec.ts`, `comparison-pairs-flow.test.ts` AC-028.1)
- [x] T-126 (XNU-156: publish waits for the signed site refresh; after the 10-second timeout the write stays published and the screen reads pending until the retry sweep confirms, `e2e/site-refresh.spec.ts` AC-024.1 + AC-029.1 with the site stopped and recovered)
- [x] T-127 (XNU-229: product origin and import date on the editor; import-runs list on the catalog; `e2e/catalog-provenance.spec.ts` AC-030.1)
- [x] T-128 (XNU-229: operator password policy on invite accept; second-factor notice after enroll; reused code refused; `e2e/operator-auth.spec.ts` AC-002.4 and FR-028 notice; `operator-admin-flow.test.ts`; `operator-auth-flow.test.ts`)
- [x] T-129 (XNU-229: product provenance, confirm, later import keeps the confirmed value, the same editor session can read provenance but cannot open member accounts, sessions, training history, diary or measurements; catalog list of open conflicts, gaps, and uncertain identity pairs; distinct half-life facts; a semicolon inside one half-life note is not a conflict; PubChem CID and publication fields; seed copies snapshot contributions and identity pairs when the file names them; the guide seed writes `imported-guide` and keeps the snapshot contribution; support opens a product without a provenance denial; a later snapshot that omits half-life keeps the previous working value; a confirmation names the revision the editor saw; a disputed import keeps the previous working value; `e2e/catalog-provenance.spec.ts` AC-031.1, AC-031.2, AC-031.3)
- [x] T-130 (XNU-229: `schemas/entities/product-field-value.schema.json` listed by `apps/model/src/read-schemas.test.ts`)
- [x] T-131 (XNU-229: justification recorded on health reveal, deletion request, and manual exchange rate; CSV and detail panel show it; `e2e/health-reveal.spec.ts`; `health-reveal-flow.test.ts`; `deletion-request-flow.test.ts`; `operations-flow.test.ts`)

XNU-229 follow-up verification covers T-103 and T-104 with the four-role screen and
API matrix, T-106 with typed destructive confirmations, T-107 with all type and category filters, the catalog forms
and stock visibility, and T-109 with a literal member-name search and masked payload.

## Done when

XNU-143 maintains T-102's 003/FR-002 and 003/AC-002.3 proof. Write and reproduce the
real-stack session feedback-loop regression before stabilizing the provider callbacks.
Retain route verification and legitimate activity renewal; assert bounded idle requests,
renewal from an actual catalog action, and server-expired 401/sign-in behavior in
`e2e/operator-session.spec.ts`. Existing TOTP, reload and sign-out tests remain required.
For XNU-229, before backdating the session, match each catalog load to successful
import-run and provenance-issue reads, including repeated mounts. Exercise both the
initial and filtered loads. T-129 also checks the import list and scientific citation
in the editor against the real local API.
This restores approved security behavior and does not add a new UI workflow.

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test — see [traceability.md](traceability.md): both meanings of AC-006.2, AC-030.1 and AC-031.1 through AC-031.3 are covered. AC-006.1 is checked at draft creation and by the publication rule. AC-008.1 uses real stock. Remaining Phase B and release gates still apply.
- [ ] Spec status set to `Done` and `specs/README.md` index updated

#### XNU-229 and XNU-360 verification

- T-103 (FR-023, AC-023.1). Exercise invitation labels and validation,
  status messages, input hints and the confirmation dialog in both languages.
- T-106 (FR-022, AC-022.1). Test cancellation, duplicate submission, failure,
  retry and fresh targets. Exercise operator changes in categories, catalog,
  editorial, recommendations, comparison pairs, feedback, roles, attendance,
  health visibility settings, professional review, harm control, affiliate
  settings, training and food administration through the real dialogs.

### XNU-235

- [x] T-102, T-128. Verify optional factor removal, mandatory role protection, single-use codes and notice in `e2e/operator-auth.spec.ts`.

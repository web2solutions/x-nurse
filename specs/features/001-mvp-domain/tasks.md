# Tasks 001: MVP domain

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-17 (XNU-182: reconciled with the landed e2e proofs; see [traceability.md](traceability.md); XNU-189: AC-021.1 adherence counting proven in `e2e/adherence-counting.spec.ts`)
- **Approved:** by the owner on 2026-12-06 (XNU-34)

Linear (team XNU) tracks the work; this file traces requirements to tests (constitution X).

## Phase A: domain rules (reopened)

The tasks below were checked before 2026-12-06. A check means the domain rule and its unit test exist. It does not mean the feature works end to end: there was no persistence, real API, or screen behind it (XNU-28). They stay as the record of the domain rules. On 2026-12-06 the owner reopened them: each one is done only when a Playwright test drives the real screen, through the real API, against real Postgres, and covers the task's acceptance criterion.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Ionic + Vite shell, PWA, and both store targets, with no checkout | FR-043, FR-033, NFR-006 | 002/T-003 | Web, PWA, and store builds; no payment route |
| T-002 | `packages/i18n` with the same flows in English and Portuguese | FR-041, NFR-007 | T-001 | e2e of the same flow in both languages |
| T-003 | Sign in with e-mail, confirm before use, Google, and sign out | FR-001 | 002/T-007 | e2e; an unconfirmed account does not get past the confirmation screen |
| T-004 | Profile with its fields and the 500 and 1000 limits | FR-002 | T-003 | e2e; text over the limit is refused |
| T-005 | Group, initial device time zone, manual and assume modes | FR-003, NFR-003 | T-003 | e2e of both modes and of a date that crosses UTC midnight |
| T-006 | Members, single-use invitation, linked member only on their own doses and their own progress | FR-004 | T-005 | e2e; a linked member cannot read the owner's inventory |
| T-007 | Published catalog and household compounded products | FR-005, FR-006 | 002/T-025 | e2e; another group's compounded product does not appear |
| T-008 | Inventory, reconstitution, item that arrived ready, edit, duplicate, finished, discard | FR-007, FR-008, FR-009, FR-046 | T-006 | e2e; a discarded item leaves the grid and the history stays; remaining is not an editable field |
| T-009 | Validation of weight, volume, dose, and decimal comma | NFR-005 | T-008 | unit: 1,5 saves 1.5; weight above 700 kg does not save |
| T-010 | Protocol, frequencies, required days, inventory link, one cycle per substance and member | FR-010, FR-011, FR-012, FR-013, FR-014 | T-008 | e2e; weekly with no day does not enter the schedule; a second cycle is refused |
| T-011 | Several members, copy configuration, phases, dose adjustment | FR-015, FR-016, FR-017 | T-010 | e2e of the adjustment with a reason |
| T-012 | Schedule in the group's time zone, confirm, edit, reject, undo, ad-hoc, and batch | FR-018, FR-019, FR-020 | T-011 | inventory e2e: confirming deducts, undoing restores, rejecting does not deduct |
| T-013 | Adherence, site suggestion, initial list and additions, map, and sequence | FR-021, FR-022, FR-044 | T-012 | e2e; the person can ignore the suggested site |
| T-014 | Routine windows and combined injection with site and note | FR-038, FR-039 | T-012 | e2e of confirming the window and of one shot with two products |
| T-015 | Day's weight and front, side, and back photos | FR-023 | T-006 | e2e; attaching a photo does not change the weight |
| T-016 | Simulator with no dose recommendation | FR-024, FR-031 | 002/T-021 | e2e; organization notice visible |
| T-017 | Feed and alert preference | FR-025, FR-047 | 002/T-019 | e2e; an alert outside the window does not fire |
| T-018 | Proposal from text and from a label photo, saved only on confirmation | FR-026, FR-027, NFR-004 | 002/T-021 | e2e; closing the proposal creates no protocol and no item |
| T-019 | Calculators and saved calculation in the account | FR-028, FR-031 | T-003 | syringe unit test; e2e of a calculation that reappears on another device of the same account |
| T-020 | Compare two products | FR-029 | T-007 | e2e; the inventory item comes marked |
| T-021 | Protocol link and calendar token, with revocation | FR-030, FR-045 | 002/T-022 | e2e without a session; revoked does not open |
| T-022 | Order in the four states and the period's spending | FR-034, FR-035, FR-042 | 002/T-020 | e2e; receiving creates arriving inventory; the screen shows dollars and reais |
| T-023 | News with the five fields, public and inside the account | FR-036 | 002/T-022 | e2e of both feeds |
| T-024 | Affiliate: code, link, commission at sign-up, payout | FR-037 | 002/T-026 | e2e; sign-up through the link creates a pending commission |
| T-025 | Lab result by photo, PDF, or typed; any confirmed analyte | FR-040, NFR-001 | 002/T-015 | e2e; reading does not save on its own and carries no course of action |
| T-026 | No refusal by plan and no checkout | FR-032, FR-033 | T-008 | e2e creates beyond any former cap quantity |
| T-027 | Delete account, succession, and delete member | NFR-002 | 002/T-023 | e2e; with two members the oldest account becomes owner |
| T-028 | 99% coverage of the production client | NFR-006 | T-002 | suite report |

### Phase A progress

- [ ] T-001 (partial, XNU-182: no payment route proven on the real stack, `e2e/no-plan-limits.spec.ts` AC-033.1 — `/checkout`, `/pagamento`, `/planos`, `/assinar`, `/upgrade` not found; installable PWA and the store builds still need their e2e proof)
- [ ] T-002 (superseded 2026-12-17: owner decided the product is English-only — decision 0027 — so the same-flows-in-Portuguese criterion no longer applies; if a second language ever returns, this task reopens with its e2e)
- [ ] T-003 (partial, XNU-182: e-mail sign-up, confirmation before use — an unconfirmed account does not get past the confirmation screen — sign-in, renewal, and sign-out proven on the real stack, `e2e/customer-auth.spec.ts` AC-001.1; Google sign-in open in XNU-43, blocked on the owner creating the OAuth client)
- [x] T-004 (XNU-182: profile with its fields and the 500 and 1000 limits proven on the real stack in T-104, `e2e/profile.spec.ts` AC-002.1 — text over the limit is refused)
- [x] T-005 (XNU-182: group, device time zone, manual and assume modes proven on the real stack in T-105, `e2e/group-settings.spec.ts` AC-003.1 and AC-003.2, decision 0010)
- [x] T-006 (XNU-182: members, single-use invitation, and linked-member scoping proven on the real stack in T-106 and T-134, `e2e/members.spec.ts` AC-004.1 and `e2e/invitation-race.spec.ts` — a linked member cannot read the owner's inventory or progress)
- [x] T-007 (XNU-174, decision 0019 item 17: the household catalog reads the published catalog plus the group's own compounded products as `app_customer` under row-level security; e2e `e2e/group-products.spec.ts` against real Postgres proves another group's compounded product does not appear)
- [x] T-008 (XNU-182: inventory, reconstitution, ready item, edit, duplicate, finished, and discard proven on the real stack in T-108, `e2e/inventory.spec.ts` AC-007.1, AC-008.1, AC-009.1, AC-009.2, AC-046.1 — a discarded item leaves the grid and the history stays; remaining is derived, not editable)
- [x] T-009 (XNU-182: decimal comma and bound validation proven on the real stack in T-109 — `72,5` saves 72.5 and a weight above 700 kg is refused, `e2e/profile.spec.ts`, `e2e/inventory.spec.ts`, `e2e/members.spec.ts`)
- [x] T-010 (XNU-182: the reopened criteria are proven on the real stack in T-110 — a weekly protocol with no day does not enter the schedule (AC-011.2) and a second cycle for the same substance and member is refused (AC-013.1), `e2e/schedule.spec.ts`; other frequencies, draft, and delete stay tracked as the open remainder of T-110)
- [ ] T-011 (partial: a dose adjustment with reason lands on the adjustment list on the real screen, `e2e/modules-protocols.spec.ts`, covering AC-017.1; AC-015.1 copy configuration per member and AC-016.1 phases are unit/integration level only — `packages/adapters/src/protocol-desk-flow.test.ts`, `packages/domain/src/phases.test.ts`)
- [x] T-012 (XNU-182: the reopened criteria are proven on the real stack in T-112 — confirming deducts, undoing restores, rejecting does not deduct, `e2e/schedule.spec.ts` AC-018.1, AC-019.1, AC-019.2, AC-020.2, ad-hoc and retroactive batch included; routine windows landed separately in T-114)
- [ ] T-013 (partial, XNU-182: site suggestion, initial list, member additions, and ignoring the suggestion proven on the real stack in T-113, `e2e/injection-sites.spec.ts` AC-022.1 and AC-044.1; the exact adherence counting of AC-021.1 proven on the real stack in T-113, `e2e/adherence-counting.spec.ts` (XNU-189) — across two group days the dialog shows 3 programadas, 1 tomadas, 1 puladas, 33% de adesão)
- [ ] T-014 (partial, XNU-182: routine windows proven on the real stack in T-114, `e2e/routine-windows.spec.ts` AC-038.1..AC-038.3; FR-039 combined injection with site and note remains open)
- [x] T-015 (XNU-182: day's weight and front, side, and back photos proven on the real stack in T-115, `e2e/modules-progress.spec.ts` AC-023.1 — attaching a photo does not change the weight)
- [ ] T-016 (partial: nothing to check — the simulator screen does not exist in `apps/web`; AC-024.1/AC-024.2 are unit level in `packages/domain/src/curve.test.ts` and AC-031.1's notice has no e2e; needs an owner decision on the simulator scope before a spec slice)
- [x] T-017 (feed and alert preference landed with e2e against real Postgres in XNU-62, `e2e/device-alerts.spec.ts` AC-025.1 and AC-047.1)
- [ ] T-018 (partial: the sealed lab-file proposal lifecycle is proven in XNU-176, `e2e/lab-proposals.spec.ts` — AC-040.1/040.2/040.3; the free-text and label-photo proposals of FR-026/FR-027, AC-026.1 and AC-027.1, have no e2e — `packages/domain/src/interpreter.test.ts` is unit level)
- [ ] T-019 (partial: 001/AC-050.1's worked example is proven on the real screen in XNU-114, `e2e/coach-screens.spec.ts`, and AC-050.2/AC-050.3 are proven on the real stack in XNU-183, `e2e/estimate-omissions.spec.ts` — a missing duration omits the row naming the omission and a completed estimate leaves the orders list empty on the screen and over the API; stays open for the FR-028 calculator screens, AC-028.1/AC-028.2, which do not exist in the member app)
- [ ] T-020 (partial: no member-app compare e2e — AC-029.1; the "compare tray" suite `e2e/public-layout-v3-w7.spec.ts` is the public site, spec 005)
- [x] T-021 (protocol link and calendar token with revocation proven on the real stack in XNU-13, `e2e/modules-sharing.spec.ts` — a sessionless visitor opens the public protocol read-only and the public calendar feed, and revoking each stops it from opening; API/flow level in `packages/adapters/src/sharing-flow.test.ts`)
- [x] T-022 (order in the four states and the period's spending proven on the real stack in XNU-13, `e2e/modules-orders.spec.ts` — AC-034.1 marking an order received creates the arriving inventory item from its order item, AC-035.1 the month's and the year's totals both appear in dollars and reais, and FR-034 the order walks open, in transit, received, and cancelled, a cancelled order leaving the spending)
- [x] T-023 (news with the five fields, public and inside the account: the account news screen landed in `apps/web` with XNU-13, `/noticias` renders the same published feed the public site shows, and e2e against real Postgres lives in `e2e/news-feed.spec.ts`)
- [x] T-024 (e2e against real Postgres in XNU-13, `e2e/affiliate-side.spec.ts` AC-037.1: finance sets the R$ 20,00 sign-up commission on the real screen, the affiliate activates a code and copies the link, another person opening `/criar-conta?ref=` has the click recorded, the sign-up through it creates the pending commission, finance approves it, and the payout request above the balance is refused while the within-balance one is stored and stays after leaving and coming back)
- [x] T-025 (e2e against real Postgres in XNU-176, `e2e/lab-proposals.spec.ts` — AC-040.2 an uploaded file becomes a sealed proposal that survives leaving and coming back, and confirming it stores the result with the origin "confirmed from a proposal" and deletes the proposal; AC-040.3 the scheduled expiry deletes the expired proposal and its file with no result created; the reading does not save on its own — nothing is a result until the person confirms — and carries no course of action, the proposal holding only analyte, value, and unit; typed results, unit check, edit, download, and delete remain green in `e2e/modules-exams.spec.ts`)
- [x] T-026 (e2e against real Postgres in XNU-13, `e2e/no-plan-limits.spec.ts` AC-032.1 and AC-033.1: three items at the 1.000.000 mg contract ceiling with one open cycle each save without any plan check, a 500.000 mg use record is accepted, and sign-up asks for no card with no checkout route — `/checkout`, `/pagamento`, `/planos`, `/assinar`, `/upgrade` are not found)
- [ ] T-027 (partial: support-requested account and member deletions are proven on the real stack in XNU-67/XNU-153, `e2e/deletion-requests.spec.ts`; the succession rule — the group passes to the oldest member account — is unit level only, `packages/domain/src/delete-account.test.ts`)
- [x] T-028 (NFR-006 is the CI merge gate: the `checks` job enforces the 99% line coverage floor on every pull request — suite report at PR #160: 1254/1254 sources, 99.07%)

## Phase B: end to end

Each task delivers persistence, the `/v1` API, the screen in `apps/web`, and the tests named in Verification, written first. A task is checked only when its acceptance tests pass end to end against PostgreSQL with row-level security, not against stubs. UI lives in `apps/web` (decision 0005); the backend is spec 002 Phase B.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-101 | Web app shell in `apps/web`: Vite, React, installable PWA caching only the static shell, no checkout. The store build moves to the later mobile app | FR-043, FR-033, NFR-006, AC-043.1, AC-033.1 | T-001, 002/T-103 | Playwright e2e and API tests of AC-043.1, AC-033.1 |
| T-102 | `packages/i18n` with the same flows in English and Portuguese | FR-041, NFR-007, AC-041.1 | T-002, T-101 | Playwright e2e and API tests of AC-041.1 |
| T-103 | Sign in with e-mail, confirm before use, Google, and sign out | FR-001, AC-001.1, AC-001.2 | T-003, 002/T-107 | Playwright e2e and API tests of AC-001.1, AC-001.2 |
| T-104 | Profile with its fields and the 500 and 1000 limits | FR-002, AC-002.1 | T-004, T-103 | Playwright e2e and API tests of AC-002.1 |
| T-105 | Group, initial device time zone, manual and assume modes | FR-003, NFR-003, AC-003.1, AC-003.2 | T-005, T-103 | Playwright e2e and API tests of AC-003.1, AC-003.2 |
| T-106 | Members, single-use invitation, linked member only on their own doses and their own progress | FR-004, AC-004.1 | T-006, T-105 | Playwright e2e and API tests of AC-004.1 |
| T-107 | Published catalog with the five types and the spec 006 model, and household compounded products | FR-005, FR-006, AC-005.1, AC-006.1 | T-007, 002/T-125 | Playwright e2e and API tests of AC-005.1, AC-006.1 |
| T-108 | Inventory, reconstitution, item that arrived ready, edit, duplicate, finished, discard | FR-007, FR-008, FR-009, FR-046, AC-007.1, AC-008.1, AC-008.2, AC-009.1, AC-009.2, AC-046.1 | T-008, T-106 | Playwright e2e and API tests of AC-007.1, AC-008.1, AC-008.2, AC-009.1, AC-009.2, AC-046.1 |
| T-109 | Validation of weight, volume, dose, and decimal comma | NFR-005 | T-009, T-108 | End to end: unit: 1,5 saves 1.5; weight above 700 kg does not save |
| T-110 | Protocol, frequencies, required days, inventory link, one cycle per substance and member | FR-010, FR-011, FR-012, FR-013, FR-014, AC-010.1, AC-010.2, AC-011.1, AC-011.2, AC-012.1, AC-013.1, AC-014.1, AC-014.2 | T-010, T-108 | Playwright e2e and API tests of AC-010.1, AC-010.2, AC-011.1, AC-011.2, AC-012.1, AC-013.1, AC-014.1, AC-014.2 |
| T-111 | Several members, copy configuration, phases, dose adjustment | FR-015, FR-016, FR-017, AC-015.1, AC-016.1, AC-017.1 | T-011, T-110 | Playwright e2e and API tests of AC-015.1, AC-016.1, AC-017.1 |
| T-112 | Schedule in the group's time zone, confirm, edit, reject, undo, ad-hoc, and batch | FR-018, FR-019, FR-020, AC-018.1, AC-018.2, AC-019.1, AC-019.2, AC-020.1, AC-020.2 | T-012, T-111 | Playwright e2e and API tests of AC-018.1, AC-018.2, AC-019.1, AC-019.2, AC-020.1, AC-020.2 |
| T-113 | Adherence, site suggestion, initial list and additions, map, and sequence | FR-021, FR-022, FR-044, AC-021.1, AC-022.1, AC-044.1 | T-013, T-112 | Playwright e2e and API tests of AC-021.1, AC-022.1, AC-044.1 |
| T-114 | Routine windows and combined injection with site and note | FR-038, FR-039, AC-038.1, AC-039.1 | T-014, T-112 | Playwright e2e and API tests of AC-038.1, AC-039.1 |
| T-115 | Day's weight and front, side, and back photos; a linked member reaches only their own progress (FR-004, decision 0011) | FR-023, FR-004, AC-023.1, AC-023.2 | T-015, T-106 | Playwright e2e and API tests of AC-023.1, AC-023.2, and of a linked member refused another member's progress |
| T-116 | Simulator with no dose recommendation | FR-024, FR-031, AC-024.1, AC-024.2, AC-031.1 | T-016, 002/T-121 | Playwright e2e and API tests of AC-024.1, AC-024.2, AC-031.1 |
| T-117 | Feed and alert preference | FR-025, FR-047, AC-025.1, AC-047.1 | T-017, 002/T-119 | Playwright e2e and API tests of AC-025.1, AC-047.1 |
| T-118 | Proposal from text and from a label photo, saved only on confirmation | FR-026, FR-027, NFR-004, AC-026.1, AC-027.1 | T-018, 002/T-121 | Playwright e2e and API tests of AC-026.1, AC-027.1 |
| T-119 | Calculators and saved calculation in the account | FR-028, FR-031, AC-028.1, AC-028.2, AC-031.1 | T-019, T-103 | Playwright e2e and API tests of AC-028.1, AC-028.2, AC-031.1 |
| T-120 | Compare two products | FR-029, AC-029.1 | T-020, T-107 | Playwright e2e and API tests of AC-029.1 |
| T-121 | Protocol link and calendar token, with revocation | FR-030, FR-045, AC-030.1, AC-045.1 | T-021, 002/T-122 | Playwright e2e and API tests of AC-030.1, AC-045.1 |
| T-122 | Order in the four states and the period's spending | FR-034, FR-035, FR-042, AC-034.1, AC-035.1, AC-042.1 | T-022, 002/T-120 | Playwright e2e and API tests of AC-034.1, AC-035.1, AC-042.1 |
| T-123 | News with the five fields, public and inside the account | FR-036, AC-036.1 | T-023, 002/T-122 | Playwright e2e and API tests of AC-036.1 |
| T-124 | Affiliate: code, link, commission at sign-up, payout | FR-037, AC-037.1 | T-024, 002/T-126 | Playwright e2e and API tests of AC-037.1 |
| T-125 | Lab result by photo, PDF, or typed; any confirmed analyte | FR-040, NFR-001, AC-040.1 | T-025, 002/T-115 | Playwright e2e and API tests of AC-040.1 |
| T-126 | No refusal by plan and no checkout | FR-032, FR-033, AC-032.1, AC-033.1 | T-026, T-108 | Playwright e2e and API tests of AC-032.1, AC-033.1 |
| T-127 | Delete account, succession, and delete member | NFR-002 | T-027, 002/T-123 | End to end: e2e; with two members the oldest account becomes owner |
| T-128 | 99% coverage of the production client | NFR-006 | T-028, T-102 | End to end: suite report |
| T-129 | Account security screen: password form with strength indicator, active sessions, end one or all | FR-048, AC-048.1 | T-103, 002/T-139 | End to end: e2e of AC-048.1 |
| T-130 | Data export from the account screen after the password | FR-049, AC-049.1 | T-103, 002/T-140 | End to end: e2e of AC-049.1 |
| T-131 | Member cycle estimate from a typed vial and price; compound row unchanged; missing duration invents nothing; no order | FR-050, AC-050.1, AC-050.2, AC-050.3 | T-119, T-133 | `e2e/cycle-estimate.spec.ts`, tests titled `AC-050.1 …`, `AC-050.2 …`, and `AC-050.3 …`; unit tests keep the rule |
| T-132 | Member product citations: paper stays named, community is not a paper, reference app unnamed, cited dose is not the member dose | FR-051, AC-051.1, AC-051.2, AC-051.3, AC-051.4 | T-107, T-133 | Playwright e2e of AC-051.1, AC-051.2, AC-051.3, and AC-051.4 |
| T-133 | Schema files for the member cycle estimate and citations, before either row is persisted. The catalog test includes them | 004/FR-001, 004/FR-002, FR-050, FR-051 | T-119 | `apps/model/src/read-schemas.test.ts` lists both entities and neither row exists before this task |
| T-134 | Accepting an invitation serializes against inserts into the accepting account's own group, and the emptied group row is deleted (XNU-96, decision 0016 supersedes 0011's "the empty group row stays") | FR-004, AC-004.1 | T-106 | PGlite `invitation-race.test.ts` (both serial orderings of the race, the no-group-without-an-account invariant, the leftover cleanup keeping groups that still hold rows); e2e `e2e/invitation-race.spec.ts` with two connections on real Postgres (an insert waiting through a committing group delete fails on the post-wait re-check, the cleanup keeps a group with rows and removes an empty one); e2e `e2e/members.spec.ts` AC-004.1 still green |

### Phase B progress

- [ ] T-101
- [ ] T-102
- [ ] T-103 (partial: e-mail sign-up, confirmation before use, sign-in, renewal, and sign-out on the real stack, e2e `e2e/customer-auth.spec.ts` AC-001.1. Google sign-in (AC-001.2) open)
- [x] T-104 (XNU-98, decision 0012: one profile per member, display name kept on the member, read and saved by the member through `GET` and `PUT /v1/app/profile`; weight, height, biological sex, date of birth, goals, and health notes sealed with `HealthFieldVault` under `HEALTH_FIELD_KEYS`, the one health key ring, and private to the member's account (NFR-001); nutrition reads and writes the same sealed profile and the plaintext `member_profiles` is dropped; goals up to 500 and notes up to 1000 characters; an accepted invitation moves the profile to the member the account becomes; e2e `e2e/profile.spec.ts` AC-002.1, PGlite `profile-flow.test.ts`, API `profile-routes.test.ts`. Default chosen: an owner editing a dependent's profile is a later slice and reuses the same table)
- [x] T-105 (XNU-81: group name, time zone, and confirmation mode on the group; assume mode closes earlier days' pending doses when the schedule is read, decision 0010; a decision is written only over the state it expects, so concurrent reads never deduct twice; e2e `e2e/group-settings.spec.ts` AC-003.1, AC-003.2)
- [x] T-106 (XNU-56, decision 0011: members with roles, owner-only group admin, single-use 7-day invitation stored as a hash, accept moves an empty account into the group, a linked member sees and decides only the doses of their own cycles; e2e `e2e/members.spec.ts` AC-004.1, PGlite `member-flow.test.ts` and `schedule-flow.test.ts`. "Their own progress" applies when progress exists: T-115 filters progress by the same member rule)
- [x] T-134 (XNU-96, decision 0016: `accept_invitation` takes FOR UPDATE on the accepting account's own groups row before `account_has_data`; the `lock_group_for_insert` trigger takes FOR SHARE on the groups row first and re-checks after the wait, so a racing insert either is seen by the accept or fails on the deleted group; the accept deletes the emptied groups row and the migration removes groups that already have no account and no rows in any group-owned table; PGlite `invitation-race.test.ts` covers both serial orderings of the race, the no-group-without-an-account invariant, and the cleanup keeping groups that still hold rows; e2e `e2e/invitation-race.spec.ts` covers the waiting interleaving with two connections on real Postgres; e2e `e2e/members.spec.ts` AC-004.1 still green)
- [x] T-107 (XNU-80, XNU-155, XNU-174: the published catalog with the five types and the spec 006 model is live, and household compounded products join it under 001/FR-006 with formula components, group visibility, and the backoffice review of decision 0019 item 17; API tests `group-products-routes.test.ts` and PGlite `postgres-group-catalog-store.test.ts` cover AC-005.1 and AC-006.1, and e2e `e2e/group-products.spec.ts` proves create -> review -> publish -> visible on real Postgres)
- [x] T-108 (XNU-81, XNU-57: add, reconstitute, open a ready item, finish to the archive, remaining derived from entries; edit the nickname and batch, duplicate into a pre-filled draft saved only on confirmation and refused with `cycle_open` while it would open a second cycle (FR-013), and discard into the archive with the history kept; e2e `e2e/inventory.spec.ts` AC-007.1, AC-008.1, AC-009.1, AC-009.2, AC-046.1, PGlite AC-008.2. Default chosen: edit does not change quantities, because the remaining follows the entries (FR-046); an item recorded wrong is discarded and recorded again)
- [x] T-109 (XNU-98: a decimal comma saves as a point for weight (`72,5` saves 72.5, e2e `e2e/profile.spec.ts`), concentration, volume, and dose (`2,5` and `0,5`, e2e `e2e/inventory.spec.ts` and `e2e/members.spec.ts`); a weight above 700 kg is refused and nothing changes (e2e AC-002.1); volume and dose must be positive in the contracts)
- [ ] T-110 (partial, XNU-81: daily and weekly protocols linked to an in-use item, weekly needs a day, one open cycle per product, pause, resume, and complete; e2e `e2e/schedule.spec.ts` AC-010.1 (end day shown, item edit keeps it completed), AC-011.2, AC-013.1 (protocol and item paths; duplicate path in `e2e/inventory.spec.ts`), AC-014.1, AC-014.2; PGlite and API tests AC-010.2, AC-011.1, AC-012.1. AC-011.1 stays at API level because the form always sends a weekday for a weekly protocol. Protocol edit saves dose and times, including dropping the second time. An item saved with no protocol opens one ad-hoc cycle for that member; linking the item to the open protocol does not open a second cycle. Other frequencies, draft, and delete remain open)
- [ ] T-111
- [ ] T-112 (partial, XNU-81: ad-hoc use lowers the derived remaining, e2e AC-020.1; confirm deducts, undo restores, reject does not deduct, e2e `e2e/schedule.spec.ts` AC-018.1, AC-019.1, AC-019.2, AC-020.2. A pending dose's quantity and note can be edited. A retroactive batch deducts the sum and confirms today's dose when the sum matches it; the store claims the covered dose before writing the entries, so a concurrent confirm, assume-close, or second batch answers 'stale' and deducts nothing instead of double-deducting (XNU-110, PGlite AC-020.2 race residue). The schedule day is read from `groups.time_zone`, written at sign-up. PGlite AC-018.2. Assume-taken closing at the end of the local day landed with T-105, decision 0010; routine windows (FR-038) remain open)
- [ ] T-113 (partial, XNU-175: member-owned injection sites — decision 0019 item 18; `injection_sites` with the eight system sites (member_id NULL) and member additions at the end of the rotation; the dose confirmation records the chosen site on its usage log entry and the per-substance suggestion advances from the last recorded site, wrapping through the member's own sites; AC-022.1 ignoring the suggestion confirms without a site; AC-044.1 additions belong to the member and never appear to another member; proven by `packages/adapters/src/injection-sites-flow.test.ts`, `apps/api/src/injection-sites-routes.test.ts`, and `e2e/injection-sites.spec.ts` — the Playwright proof adds a site in the app and watches the next dose suggest it. AC-021.1's exact adherence counts (3 scheduled, 1 taken, 1 skipped, percentage) remain asserted only at the dialog level in `e2e/modules-protocols.spec.ts` and still need a counting assertion)
- [ ] T-114 (partial, XNU-177: FR-038 routine windows landed — three default windows seeded at sign-up, group and member sets edited on the settings screen, each dose planned into its window or pinned by the protocol, Today grouped by window with one-click confirm/reject of the whole window, and assume mode closing the dose at the window end (AC-038.1..AC-038.3, e2e `e2e/routine-windows.spec.ts`, PGlite flow and API route tests). FR-039 combined injection with site and note remains open)
- [x] T-115 (XNU-13: day's weight, note, front/side/back photos, the two-to-four photo compare, and record deletion with its photos proven on the real stack in `e2e/modules-progress.spec.ts`, AC-023.1 a photo never changes the saved weight and AC-023.2 deleting a record removes it with its photos and leaves the other; a linked member reaches only their own progress, FR-004 with decision 0011: `e2e/members.spec.ts` extends AC-004.1 so the invited account opens the Progresso screen and sees only their own record while the owner's stays hidden, and `apps/api/src/modules-routes.test.ts` proves a cross-member read returns the linked member's own scope empty and a cross-member write lands on their own member, leaving the owner's record untouched)
- [ ] T-116
- [x] T-117 (XNU-62: feed derived on read — protocol started, dose confirmed, item reconstituted, expiry, low stock — and the per-account alert preference with window and lead; e2e `e2e/device-alerts.spec.ts` AC-025.1 (feed on the real screen) and AC-047.1 (preference on and off, job skips outside the window, no repeat per dose) against real Postgres with a real TLS push stub)
- [ ] T-118
- [ ] T-119
- [ ] T-120
- [x] T-121 (XNU-13: protocol link and calendar token proven on the real stack, `e2e/modules-sharing.spec.ts` — AC-030.1 a sessionless visitor sees the shared protocol read-only with name, dose, and time, and revoking the link stops it from opening; AC-045.1 the active calendar token feeds the next seven days with substance and time, and revoking it stops the feed; API/flow level in `packages/adapters/src/sharing-flow.test.ts`)
- [x] T-122 (XNU-13: order states, spending, and the dollar-to-real conversion proven on the real stack, `e2e/modules-orders.spec.ts` — AC-034.1 receiving an order lands its item in the inventory as arriving, AC-035.1 the month's and the year's totals appear in dollars and reais as orders are added and cancelled, AC-042.1 an order of US$ 38,00 shows R$ 190,00 next to it at the PTAX rate of 5 seeded by the super admin, with the rate note on the screen)
- [x] T-123 (XNU-13: news with the five fields proven on the real stack, `e2e/news-feed.spec.ts` — AC-036.1 a visitor sees title, date, source, and summary on the public feed, and FR-036 the same published feed opens inside the account at `/noticias`, a scheduled item stays hidden until its time, and a withdrawn item leaves the feed)
- [x] T-124 (XNU-13: affiliate code, link, click, commission at sign-up and payout proven on the real stack, `e2e/affiliate-side.spec.ts` AC-037.1 — the click on `/criar-conta?ref=` is recorded for the affiliate, the sign-up creates the pending commission of R$ 20,00, finance approves it, a payout request above the available balance is disabled, and the within-balance request is stored as requested and survives leaving and coming back)
- [x] T-125 (XNU-176: lab result by photo, PDF, or typed with any confirmed analyte proven on the real stack — `e2e/lab-proposals.spec.ts` AC-040.2 (upload keeps the sealed proposal, confirm records the origin) and AC-040.3 (the scheduled expiry deletes the expired proposal and its file), and `e2e/modules-exams.spec.ts` AC-020.1/AC-020.2/AC-020.3 (typed and PDF results, the testosterone unit check, edit, download, and delete); API level in `apps/api/src/lab-proposals-routes.test.ts`, store level in `packages/adapters/src/postgres-lab-proposal-store.test.ts`)
- [x] T-126 (XNU-13: no plan refusal and no checkout proven on the real stack, `e2e/no-plan-limits.spec.ts` AC-032.1 — items at the 1.000.000 mg contract ceiling, one open cycle per item, and a 500.000 mg use record are all accepted — and AC-033.1 — the sign-up screen states "Grátis, sem cartão.", asks only for e-mail, password, and terms, and no checkout route exists)
- [ ] T-127
- [ ] T-128
- [ ] T-129
- [ ] T-130
- [ ] T-131
- [ ] T-132
- [ ] T-133
- [x] T-134

## XNU-146 regression trace

| ID | Task | Covers | Verification |
| --- | --- | --- | --- |
| T-135 | Replace probabilistic ciphertext substring checks with authenticated inspection of the persisted profile envelope; retain existing rotation and isolation assertions | FR-002, AC-002.1, NFR-001 | PGlite `packages/adapters/src/profile-flow.test.ts`: exact six-field plaintext after authenticated opening, valid envelope, wrong-key rejection; `health-field-vault.test.ts` remains green. No runtime or randomness changes; latest-head CI remains the merge gate |

This supporting regression does not reopen or independently complete T-104 and
does not replace its existing real-screen `e2e/profile.spec.ts` acceptance proof.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test — 30 of 51 ACs covered; 20 gaps with mitigations in [traceability.md](traceability.md) (NFR-002/NFR-004 are partial; AC-041.1 is superseded by decision 0027, not a gap)
- [ ] Spec status set to `Done` and `specs/README.md` index updated — stays `Implementing` while the traceability gaps are open

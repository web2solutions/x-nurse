# Traceability 001: MVP domain

- **Spec:** [spec.md](spec.md)
- **Tasks:** [tasks.md](tasks.md)
- **Compiled:** 2026-12-17 (XNU-182), against `origin/main` at fdfab4fa; updated 2026-12-17 (XNU-201: AC-051.1–AC-051.4 and the AC-031.1 catalog notice closed by `e2e/product-citations.spec.ts`; AC-039.1 closed by `e2e/combined-injection.spec.ts`, XNU-199; AC-021.1 closed by `e2e/adherence-counting.spec.ts`, XNU-189); updated 2026-12-18 (XNU-205: AC-015.1 closed by `e2e/protocol-copy.spec.ts`); updated 2026-12-18 (XNU-212: AC-016.1 closed by `e2e/phases.spec.ts`)

Every acceptance criterion of spec 001 mapped to the automated test that proves it.
Levels: **unit** (in-process), **integration** (real Postgres engine, PGlite locally,
PostgreSQL with row-level security in CI), **e2e** (Playwright: real screen, real API,
real Postgres). Integration suites run against PostgreSQL in CI; the e2e column names
the Playwright proof where one exists. Rows marked **Gap** name the mitigation that is
part of the work (AGENTS.md section 7); none is silently assumed.

This compilation reconciles the Phase A tasks reopened on 2026-12-06 (each done only
with a Playwright proof on the real stack) with the suites that landed under XNU-13,
XNU-56, XNU-62, XNU-81, XNU-98, XNU-174, XNU-176, XNU-177 and earlier slices.

## Acceptance criteria

| AC | Test | Level | Status |
| --- | --- | --- | --- |
| AC-001.1 | `e2e/customer-auth.spec.ts` › "a customer signs up, confirms by e-mail, signs in, stays signed in, and signs out" | e2e | Covered |
| AC-001.2 | `e2e/customer-auth.spec.ts` › "AC-001.2 a person signs in with Google on the real screen"; `apps/api/src/api-routes.test.ts` › "creates a Google session from a verified ID token"; `packages/adapters/src/customer-auth-flow.test.ts` (Google create, reopen, and link) | e2e, integration | Covered. Local and CI verification uses a tokeninfo stub in the test process; production verifies at Google (decision 0038). |
| AC-001.3 | `e2e/customer-auth.spec.ts` › "AC-001.3 a person creates the account with Google on the sign-up screen and the invite goes with it"; "AC-001.3 only one sign-up goes on while another one waits for the answer"; "AC-001.3 a repeated Google answer opens the account once"; "AC-001.3 under the header of production, … gives Google the origin only" (T-137); `e2e/affiliate-side.spec.ts` (one persisted commission on the affiliate screen); `packages/adapters/src/customer-auth-flow.test.ts` (one commission per Google sign-up) | e2e, integration | Covered |
| AC-002.1 | `e2e/profile.spec.ts` › "a member saves the profile, reads it back, and out-of-range values are refused" (limits 500/1000 included) | e2e | Covered |
| AC-003.1 | `e2e/group-settings.spec.ts` › "manual keeps an earlier dose pending…" | e2e | Covered |
| AC-003.2 | `e2e/group-settings.spec.ts` › "…assume takes it and undo restores it" (stock down, undo restores pending + inventory) | e2e | Covered |
| AC-004.1 | `e2e/members.spec.ts` › "an invited member joins with their own account and sees only their own doses" (T-106, XNU-56, decision 0011) | e2e | Covered |
| AC-005.1 | `e2e/group-products.spec.ts` (T-007, XNU-174: the household catalog reads published records under row-level security); sealed/reconstituted periods and half-life asserted in `packages/adapters/src/catalog-flow.test.ts` | e2e, integration | Covered |
| AC-006.1 | `e2e/blend-components.spec.ts` (XNU-170: a compounded product saved with its components appears in the household catalog with its composition) | e2e | Covered |
| AC-007.1 | `e2e/inventory.spec.ts` › "a liquid item is concentration times volume and opens without reconstitution" | e2e | Covered |
| AC-008.1 | `e2e/inventory.spec.ts` › "a vial is reconstituted, used, and archived" (5 mg/ml, expiry = local date + period, zero-quantity history entry) | e2e | Covered |
| AC-008.2 | `e2e/inventory.spec.ts` (the liquid/arrived-ready path uses the reconstituted period; the state becomes in use only on open) | e2e | Covered |
| AC-009.1 | `e2e/inventory.spec.ts` › "a vial is reconstituted, used, and archived" (archive keeps history, active grid loses the item, future schedule disappears) | e2e | Covered |
| AC-009.2 | `e2e/inventory.spec.ts` › "an item is edited, duplicated on confirmation only, and discarded" | e2e | Covered |
| AC-010.1 | `e2e/schedule.spec.ts` › "a completed cycle keeps its end day, and a product gets one open cycle"; pause/resume/complete walk in `e2e/modules-protocols.spec.ts` | e2e | Covered |
| AC-010.2 | `e2e/modules-protocols.spec.ts` (pausar → ativar → concluir with status confirmations) | e2e | Covered |
| AC-011.1 | `packages/adapters/src/schedule-flow.test.ts` › "refuses a weekly protocol without a day…" (`weekday_required`); `e2e/schedule.spec.ts` lines 186-187 record why the screen cannot produce this state: the form always sends a weekday for a weekly protocol, so the refusal is proven at the API/integration level | integration | Covered |
| AC-011.2 | `e2e/schedule.spec.ts` › "a protocol drives the day and a batch confirms it" (deleting the second time leaves one) | e2e | Covered |
| AC-012.1 | `packages/adapters/src/schedule-flow.test.ts` (linkable search returns only in-use, non-expired items); `e2e/schedule.spec.ts` › "saving an item opens one cycle for the member, and a linked item does not open another" | integration, e2e | Covered |
| AC-013.1 | `e2e/schedule.spec.ts` › "a completed cycle keeps its end day, and a product gets one open cycle" (protocol, ad-hoc, and duplicate paths refused on screen; `packages/adapters/src/schedule-flow.test.ts` covers the API paths) | e2e, integration | Covered |
| AC-014.1 | `e2e/schedule.spec.ts` (an unlinked item save opens one visible cycle for the member) | e2e | Covered |
| AC-014.2 | `e2e/schedule.spec.ts` (a save already linked makes no second cycle) | e2e | Covered |
| AC-015.1 | `e2e/protocol-copy.spec.ts` › "AC-015.1 copying a protocol configuration to another member keeps per-member doses" (XNU-205: `POST /v1/app/protocols/:id/copy` drives the real screen; the open-cycle index moved to (group, product, member), matching FR-013/FR-015) | e2e | Covered |
| AC-016.1 | `e2e/phases.spec.ts` › "AC-016.1 titration phases drive the scheduled dose" (XNU-212: phase 1 of 1 dose then phase 2 until a date — the planned dose carries the current phase's dose, the confirmation deducts it, and the day moved by the group time zone re-plans at the second phase dose; `packages/domain/src/phases.test.ts`, `packages/adapters/src/schedule-flow.test.ts`) | e2e | Covered |
| AC-017.1 | `e2e/modules-protocols.spec.ts` › "protocol detail, adherence, and a dose adjustment" (a dose change asks for the reason and lands on the adjustment list with the note, on the real screen; the file header cites spec 012, whose module exercises the same real behavior) | e2e | Covered |
| AC-018.1 | `e2e/schedule.spec.ts` (the pending dose falls on the group's local today; NFR-003's UTC-midnight crossing is in `e2e/group-settings.spec.ts`) | e2e | Covered |
| AC-018.2 | `e2e/inventory.spec.ts` (the archived item loses its future schedule, AC-009.1); the discarded/expired/sealed cases are integration level in `packages/adapters/src/schedule-flow.test.ts` | e2e, integration | Covered |
| AC-019.1 | `e2e/schedule.spec.ts` (10 mg − 0.5 mg confirms; undo restores 10 mg and pending) | e2e | Covered |
| AC-019.2 | `e2e/schedule.spec.ts` (reject does not deduct; undo returns to pending) | e2e | Covered |
| AC-020.1 | `e2e/inventory.spec.ts` (ad-hoc use drops remaining without a pending dose) | e2e | Covered |
| AC-020.2 | `e2e/schedule.spec.ts` › "…and a batch confirms it" (two retroactive doses sum and confirm today) | e2e | Covered |
| AC-021.1 | `e2e/adherence-counting.spec.ts` › "AC-021.1 adherence counts scheduled, taken, and skipped across group days" (XNU-189: across two group days the protocol dialog counts 3 scheduled, 1 taken, 1 skipped, and 33%) | e2e | Covered |
| AC-022.1 | `e2e/injection-sites.spec.ts` › "a confirmation may ignore the suggestion without a site" (XNU-175) | e2e | Covered |
| AC-023.1 | `e2e/modules-progress.spec.ts` (photos attach to the day without editing the saved weight) | e2e | Covered |
| AC-023.2 | `e2e/modules-progress.spec.ts` (deleting the day removes the record and its photos, the other remains) | e2e | Covered |
| AC-024.1 | — | — | **Gap.** The simulator screen does not exist in `apps/web` (no simulator page); the exclusion rule is unit level (`packages/domain/src/curve.test.ts`). 001/T-016 stays open. |
| AC-024.2 | — | — | **Gap.** Calibration rendering a point with no dose-recommendation text is unit level (`packages/domain/src/curve.test.ts`) with no screen. 001/T-016 stays open. |
| AC-025.1 | `e2e/device-alerts.spec.ts` › "the feed lists the day facts of the group" (reconstitution, confirmation, activated protocol on the local day; XNU-62) | e2e | Covered |
| AC-026.1 | `e2e/text-proposals.spec.ts` (XNU-192: ambiguous free text returns an unsaved proposal with the ambiguity listed; the confirmation saves the chosen dose, unit, frequency, days, time, and reason on the real stack) | e2e | Covered |
| AC-027.1 | `e2e/label-photo-proposal.spec.ts` (XNU-198: the label photo returns an unsaved proposal with the low-confidence indication and the poor-image warning, the fields prefill the form, and the confirmation through the existing creation saves the item on the real stack) | e2e | Covered |
| AC-028.1 | — | — | **Gap.** The member calculator screen does not exist in `apps/web` (no calculator page); the cycle-adjusted dose default is unproven. 001/T-019 stays open. |
| AC-028.2 | — | — | **Gap.** The three-component calculation with one anchor has no screen and no e2e. 001/T-019 stays open. |
| AC-029.1 | — | — | **Gap.** Comparing two products with the inventory mark has no member-app e2e; the "compare tray" suite (`e2e/public-layout-v3-w7.spec.ts`) is the public site (spec 005). 001/T-020 stays open. |
| AC-030.1 | `e2e/modules-sharing.spec.ts` (a sessionless visitor opens the shared protocol read-only; revoking stops it; T-121, XNU-13) | e2e | Covered |
| AC-031.1 | `e2e/product-citations.spec.ts` (XNU-201: the FR-031 notice "Conteúdo informativo. Não é recomendação de uso…" and the dosage notice "A dose que você informa não é uma prescrição." are asserted on the product record) | e2e | **Gap (catalog half covered).** The notice on the catalog surface is proven; the simulator and calculator screens the criterion also covers do not exist in the member app. 001/T-016 and 001/T-019 stay open for those halves. |
| AC-032.1 | `e2e/no-plan-limits.spec.ts` (creations beyond any former plan cap accepted; T-026/T-126) | e2e | Covered |
| AC-033.1 | `e2e/no-plan-limits.spec.ts` (no card at sign-up; `/checkout`, `/pagamento`, `/planos`, `/assinar`, `/upgrade` answer 404) | e2e | Covered |
| AC-034.1 | `e2e/modules-orders.spec.ts` (receiving an order creates the arriving item linked to the order item; T-122) | e2e | Covered |
| AC-035.1 | `e2e/modules-orders.spec.ts` (month and year totals in dollars and reais; T-122) | e2e | Covered |
| AC-036.1 | `e2e/news-feed.spec.ts` (public feed with title, date, source, summary; T-123) | e2e | Covered |
| AC-037.1 | `e2e/affiliate-side.spec.ts` (click recorded for the affiliate; T-124) | e2e | Covered |
| AC-038.1 | `e2e/routine-windows.spec.ts` › "the doses group under their window and one click confirms the whole window" | e2e | Covered |
| AC-038.2 | `e2e/routine-windows.spec.ts` › "assume mode closes the dose at the window end, not at the end of the day" (XNU-177) | e2e | Covered |
| AC-038.3 | `e2e/routine-windows.spec.ts` › "a member window override regroups the doses of Today" | e2e | Covered |
| AC-039.1 | `e2e/combined-injection.spec.ts` (XNU-199: doses of the same member at the same time confirm as one shot from the Today dialog — one site, one sealed note, one usage entry and one deduction per product, all entries on the same injection group; undo removes the group row with its last entry) | e2e | Covered |
| AC-040.1 | `e2e/lab-proposals.spec.ts` (nothing is saved until the person confirms; the record carries no course of action; T-125, XNU-176) | e2e | Covered |
| AC-040.2 | `e2e/lab-proposals.spec.ts` (the sealed proposal survives 5 days, confirm records the origin and deletes the proposal; XNU-176) | e2e | Covered |
| AC-040.3 | `e2e/lab-proposals.spec.ts` (the scheduled expiry deletes the proposal and its file; XNU-176) | e2e | Covered |
| AC-041.1 | — | — | **Superseded by decision 0027** (product is English-only, 2026-12-17): the bilingual criterion no longer applies while that decision stands; 001/T-002 is superseded with it. |
| AC-042.1 | `e2e/modules-orders.spec.ts` (US$ 38,00 shows R$ 190,00 at the seeded PTAX rate; T-122) | e2e | Covered |
| AC-043.1 | `e2e/pwa-install.spec.ts` (manifest, shell worker, cache without `/v1`, same inventory on a 375 px session and a desktop session; XNU-227) | e2e | Covered. XNU-60 stays canceled. |
| AC-044.1 | `e2e/injection-sites.spec.ts` › "adding a site in the app makes the rotation suggest it" (XNU-175) | e2e | Covered |
| AC-045.1 | `e2e/modules-sharing.spec.ts` (the calendar token feeds the next seven days and dies on revoke; T-121) | e2e | Covered |
| AC-046.1 | `e2e/inventory.spec.ts` (remaining is always derived from the entries; saving a different remaining by hand does not stick) | e2e | Covered |
| AC-047.1 | `e2e/device-alerts.spec.ts` (alerts off → no device alert in the window; XNU-62) | e2e | Covered |
| AC-048.1 | — | — | **Gap.** The active-sessions screen of FR-048 does not exist in `apps/web`; ending another session is unit level (`packages/domain/src/session-policy.test.ts`) and the password-change variant is integration level (002/AC-030.1). 001/T-001's FR-048 half stays open. Spec 018 is Approved (XNU-213); implementation follows. |
| AC-049.1 | `e2e/account-security.spec.ts` › "the owner exports the group once after the current password"; `apps/api/src/api-routes.test.ts` (single-use download, sealed payload, and `group-export` audit) | e2e, integration | Covered |
| AC-050.1 | `e2e/coach-screens.spec.ts` › "ranking, estimate, writing, and account close use the server" (500 mcg × 28 days → 14 mg, 2 frascos, 100.00 USD, labeled not-an-offer-or-member-dose; XNU-114) | e2e | Covered |
| AC-050.2 | `e2e/estimate-omissions.spec.ts` (the missing-duration row names the omission and no estimate-low/estimate-high is rendered; XNU-183) | e2e | Covered |
| AC-050.3 | `e2e/estimate-omissions.spec.ts` (`GET /v1/app/orders` answers `{ orders: [] }` after the estimate; XNU-183) | e2e | Covered |
| AC-051.1 | `e2e/product-citations.spec.ts` › "001/AC-051.1 AC-051.2 AC-051.3 AC-051.4 AC-031.1…" (XNU-201: the paper keeps title, journal, year, and public identifier when its fact agrees with both catalog citations, and each catalog citation appears once) | e2e | Covered |
| AC-051.2 | `e2e/product-citations.spec.ts` (same test: the community report carries "Relato da comunidade. Não é um artigo científico." and no publication metadata) | e2e | Covered |
| AC-051.3 | `e2e/product-citations.spec.ts` (same test: the reference-app citation renders with no link for an identifier that is not a public DOI/PMID, no "http" text, and the section's only link resolves through a public resolver — the name strip itself lives in the out-of-repo import pipeline, constitution IX) | e2e | Covered |
| AC-051.4 | `e2e/product-citations.spec.ts` (same test: a dose stated only by a citation stays out of the dosage presentation, which keeps the catalog dose) | e2e | Covered |

## Non-functional evidence

| NFR | Evidence | Status |
| --- | --- | --- |
| NFR-001 | `e2e/profile.spec.ts` (health fields reach Postgres sealed); `packages/adapters/src/group-access.test.ts` (a foreign group reads nothing); `packages/adapters/src/file-grant.test.ts` (foreign group rejected on the signed url) | Covered |
| NFR-002 | `e2e/deletion-requests.spec.ts` (support-requested account and member deletion completed on the real stack, XNU-67/XNU-153); `e2e/account-succession.spec.ts` (the owner closing the account from `/configuracoes` passes the group to the oldest remaining member account, XNU-190) | Covered |
| NFR-003 | `e2e/group-settings.spec.ts` (UTC−11 → UTC+14 moves the local day) | Covered |
| NFR-004 | `e2e/lab-proposals.spec.ts` for the sealed file proposal; `e2e/text-proposals.spec.ts` (XNU-192) for the free-text proposal, unsaved until the person confirms; `e2e/label-photo-proposal.spec.ts` (XNU-198) for the label-photo proposal, unsaved until the person confirms | Covered |
| NFR-005 | `e2e/profile.spec.ts` (out-of-range refused); decimal comma exercised as "2,5" in `e2e/inventory.spec.ts` and "70,5" in `e2e/modules-progress.spec.ts` | Covered |
| NFR-006 | The CI `checks` job enforces the 99% line gate on every pull request (suite report: 1254/1254 sources, 99.07% at PR #160) | Covered |
| NFR-007 | — | **Superseded by decision 0027** (product is English-only, 2026-12-17): no bilingual walk is a requirement while that decision stands. |

## Gap summary (mitigations)

1. ~~**AC-001.2 Google sign-in**~~ → closed by `e2e/customer-auth.spec.ts` (XNU-43, decision 0038).
2. ~~**FR-043 install-as-web-app**~~ → closed by `e2e/pwa-install.spec.ts` (XNU-227). XNU-60 stays canceled.
3. ~~**AC-015.1/AC-016.1 copy configuration and phases**~~ → closed by `e2e/protocol-copy.spec.ts` (XNU-205) and `e2e/phases.spec.ts` (XNU-212).
4. ~~**AC-021.1 adherence counts**~~ → closed by `e2e/adherence-counting.spec.ts` (XNU-189).
5. **AC-024.1/AC-024.2 simulator** → the simulator screen does not exist; needs an owner-approved spec slice (or a descope decision) before code.
6. ~~**AC-027.1 photo proposal**~~ → closed by `e2e/label-photo-proposal.spec.ts` (XNU-198): the label-photo proposal behind the server-side `LabelReaderPort` (plan 001 §11, decision 0029) is proven on the real stack.
7. **AC-028.1/AC-028.2 calculator** → the calculator screens do not exist in the member app; owner decision needed (FR-028 scope).
8. **AC-029.1 member compare** → e2e comparing two products with the inventory mark in the member app.
9. **AC-031.1 notice** → catalog half closed by `e2e/product-citations.spec.ts` (XNU-201); the simulator/calculator halves need the screens to exist (owner decision, items 5 and 7).
10. ~~**AC-039.1 combined injection**~~ → closed by `e2e/combined-injection.spec.ts` (XNU-199).
11. **AC-048.1 active-sessions screen** → the FR-048 screen does not exist; spec slice 018 (Draft, XNU-213) is written, code follows after owner approval.
12. **AC-049.1 group export** → closed by `e2e/account-security.spec.ts` and `apps/api/src/api-routes.test.ts` (002/T-140).
13. ~~**AC-051.1–051.4 citations**~~ → closed by `e2e/product-citations.spec.ts` (XNU-201).
14. ~~**NFR-002 succession**~~ → closed by `e2e/account-succession.spec.ts` (XNU-190).

(Superseded, not gaps: NFR-007 and AC-041.1 by decision 0027 — the product is
English-only; AC-050.2/AC-050.3 covered by `e2e/estimate-omissions.spec.ts`, XNU-183.)

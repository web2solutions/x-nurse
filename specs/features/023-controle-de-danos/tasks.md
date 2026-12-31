# Tasks 023: Food explorer, harm control, and professional attendance

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-30

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Unit test: grain filter keeps rankings inside Grãos | FR-001, AC-001.1 | — | food list test fails without the filter |
| T-002 | Food list controls, group-scoped rankings, current count | FR-001, FR-002, AC-001.2, AC-002.1 | T-001 | unit and Playwright |
| T-003 | Glycemic filter absent without accepted values; card shows an accepted value. The earlier proof. The 2026-12-25 launch-switch rules for a published-table or peer-reviewed glycemic index are T-021 | FR-003, AC-003.1, AC-003.2, NFR-003 | T-002 | unit and Playwright |
| T-004 | Diet marks only from published membership | FR-004, AC-004.1 | T-002 | unit |
| T-005 | Hero fit and one-row desktop header | FR-005, AC-005.1 | — | Playwright |
| T-006 | Rename public supplies surfaces and redirect former addresses | FR-006, AC-006.1, AC-006.2 | — | Playwright |
| T-007 | Harm-control list from post-cycle mark, ancillary mark, and marked stacks | FR-007, AC-007.1, AC-007.2 | T-006 | unit and Playwright. The 2026-12-24 amendment replaces this list with supplies only; T-018 covers the new rule. |
| T-008 | Collateral page invents no mitigation and no post-cycle link | FR-008, FR-009, AC-008.1, AC-009.1 | T-007 | unit and Playwright |
| T-009 | Scientific name field, Serenoa repens only with a source, unnamed community label | FR-010, FR-011, FR-012, AC-010.1, AC-011.1, AC-012.1 | — | unit and Playwright for AC-012.1 |
| T-010 | Remove the fixed notice and keep dose ranges from becoming a personal dose | FR-013, AC-013.1 | — | Playwright |
| T-011 | Professional attendance with dual consent; harm-control page stays open without it | FR-014, FR-015, AC-014.1, AC-014.3, AC-014.4, AC-015.1, NFR-001, NFR-002 | — | unit and Playwright |
| T-012 | Patient deletes a stored recording; professional delete is refused; account deletion removes it | FR-015, AC-015.2, NFR-001 | T-011 | unit and Playwright |
| T-013 | Operator starts an identity-check session and a test session | FR-014, AC-014.5, AC-014.6 | T-011 | unit and Playwright |
| T-014 | Prepared food stores ingredient scientific names only when a source named them | FR-011, AC-011.2 | T-009 | unit and Playwright |
| T-015 | Supplement-name seed leaves an operator-owned or operator-edited product unchanged | FR-011 | T-009 | seed-to-page acceptance |
| T-016 | Rollback of operator attendance refuses before any drop, or completes when no operator row exists (XNU-282) | FR-015, 002/NFR-008 | T-013 | `approved-023-rollback.test.ts` |
| T-017 | Remaining food strip shows each name in full and pages a cut with more than six foods | FR-002, AC-002.2 | T-002 | Playwright |
| T-018 | Harm-control list holds published supplies, and each peptide or supplement that a record or a source ties to a collateral; a marked steroid and a SARM are absent; a steroid collateral stays on the steroid sheet; the collateral section follows the class filter and is absent when empty | FR-007, FR-008, AC-007.1, AC-007.2, AC-007.3, AC-008.2, AC-008.3 | — | Playwright in `e2e/*.spec.ts` on the real screen, API, and Postgres in CI |
| T-019 | Seed publishes pharmacopoeia items as supplements only. Public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap omit them by the leftover food row's stored `sourceId` in `food_source_ids.source_id`. An upgraded database that already holds the earlier dual import follows the same exclusion. Diary meals already saved stay. Diary search `/v1/app/nutrition/foods` omits that leftover row. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it. Ordinary nutrient rows stay. The supplement remains listed after a second seed. The exclusion does not use the pharmacopoeia `identifier` stored on the supplement, does not filter the whole Suplementos category, and does not match by name | FR-001, FR-012, AC-001.3, AC-012.2, AC-012.3 | — | seed test on PGlite from a clean install and from the earlier dual import; Playwright on `/alimentos`, the leftover food address, the sitemap, `/suplementos`, and diary search `/v1/app/nutrition/foods` |
| T-020 | Serenoa repens stays a supplement and is absent from the public food list | FR-010, AC-010.1, AC-010.2 | — | seed test and Playwright |
| T-021 | Glycemic index from a published table, a peer-reviewed study, or a community source, always the same food and the same preparation. The card and the glycemic filters follow the launch switch of 008/FR-014. After launch, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted from the card and does not place the food in those filters. A confirmed published-table or peer-reviewed value is shown and may place the food in those filters. A confirmed community value is shown with the community label. A confirmed glycemic index stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. The source rank of that confirmed index stays with the number. Community enters only when no operator has confirmed that glycemic index and neither higher rank declares that food and preparation. An incomparable same-rank date leaves a hold that a later source does not fill. Published table wins over a peer-reviewed study and over a community source. A peer-reviewed study wins over a community source. Two sources of the same rank, including two community sources, keep the more recent publication. WHO cutoff stays. Public response has no source key | FR-003, AC-003.1, AC-003.2, AC-003.3, AC-003.4, AC-003.5, AC-003.6, AC-003.7, AC-003.8, AC-003.9, AC-003.10, AC-003.11, AC-003.12, AC-003.13, AC-003.14, NFR-003 | — | validator test and Playwright on the real screen, API, and Postgres in CI |
| T-022 | Chinese supplement enters with name, a stable identifier from the source used, and the source. Official Chinese Pharmacopoeia identifier is not required. Classical medicine from another country and a biohacker source follow the community rule: fact recorded, public screen without the source name, no monograph copy. Item stays on `/suplementos` only | FR-011, FR-012, AC-011.3, AC-011.4, AC-012.2, NFR-003 | — | seed test and Playwright on `/suplementos` and the public food list |
| T-029 | Foods classified by diet: reviewed file, storage, seed, and public read | FR-004, AC-004.1 to AC-004.3, XNU-396 | T-004 | seed test, store test, and Playwright |
| T-030 | Opening of the food list: one search with suggestions, one row of choices with true counts, the list by page, and the food in focus with its vitamins and minerals | FR-001, FR-002, AC-002.1 to AC-002.11, XNU-445 | T-029 | unit and Playwright `e2e/food-hero.spec.ts` |

## Progress

XNU-274 follows up on T-011 and T-012. Verify AC-015.1 for patient-only and
professional-only consent, with the screen, API and PostgreSQL agreeing in both
cases. For AC-015.2 verify the professional endpoint returns `403 patient_only`,
the recording remains intact and the patient's deletion clears it. Keep these
checks distinct from an operator's deletion refusal. Integrated review and CI
remain required.

XNU-437 corrects T-011 (FR-014). A failed read of the call does not end its polling,
and the next turn reads again. A poll or an opening that ends after the page is left
raises no error and writes nothing on the page. A negotiation that fails while the call
is not open ends it with the message of AC-014.3. A page left during the camera prompt or
during the first read stops the camera and sends no offer. Verified by
`e2e/session-021.spec.ts` and `appointment-access.test.ts`.

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015
- [x] T-016
- [x] T-017
- [x] T-018
- [x] T-019
- [x] T-020
- [x] T-021
- [x] T-022
- [x] T-023 — Collaterals with evidence, paths, limits, and care; reading from the compound in use (FR-016, FR-017, AC-008.5, AC-016.1 to AC-017.3, decision 0052, XNU-329). Verified by `e2e/harm-control-signals.spec.ts` and `e2e/guide-seed/harm-collaterals.spec.ts`.
- [x] T-024 — Sourced product facts (FR-018, AC-018.1, decision 0052, XNU-329). Verified by `e2e/guide-seed/harm-collaterals.spec.ts`.
- [x] T-025 — Places of the body and published classes as stored records, without class rules in the site (FR-019, AC-019.1 to AC-019.3, decision 0052, XNU-329). Verified by `collateral-seed.test.ts`, `compound-scenes.test.ts`, and `e2e/harm-control-signals.spec.ts`.
- [x] T-026 — Where and how each collateral acts, in men and in women, as sourced records, shown on the body (FR-022, AC-022.1 to AC-022.3, decision 0052, XNU-329). Verified by `collateral-seed.test.ts`, `harm-map.test.ts`, `e2e/harm-control-signals.spec.ts`, and `e2e/guide-seed/harm-collaterals.spec.ts`.
- [x] T-027 — A point for each sex, the look of outer effects, and both shown on the right body (FR-019, FR-022, FR-023, AC-022.4, AC-023.1, decisions 0051 and 0052, XNU-329). Verified by `collateral-seed.test.ts`, `harm-map.test.ts`, and `e2e/harm-control-signals.spec.ts`.
- [x] T-028 — Evidence only of published products, and no missing-record text after a failed read (FR-017, AC-017.4, AC-017.5, XNU-329). Verified by `collateral-seed.test.ts`, `harm-control-views.test.ts`, and `e2e/harm-control-signals.spec.ts`.
- [x] T-029 — Foods classified by diet (FR-004, AC-004.1 to AC-004.3, XNU-396). Verified by `food-diet-seed.test.ts` and `e2e/food-hero.spec.ts`.
- [x] T-030 — Opening of the food list (FR-001, FR-002, AC-002.1 to AC-002.11, XNU-445). Verified by `food-list.test.ts` and `e2e/food-hero.spec.ts`.

## Acceptance evidence for XNU-358

- T-021 uses `glycemic-index-seed.test.ts` for identity and preparation checks and
  `postgres-glycemic-index-store.test.ts` for precedence, publication dates and holds.
  `e2e/nutrition-glycemic-index.spec.ts` covers the real editor, filters and public
  detail after launch. The separate public catalog test covers the switch-off state.
- T-022 uses `pharmacopoeia-seed.test.ts` and `exclusive-catalog-seed.test.ts` for
  provenance, stable IDs, privacy and replay. The committed seed in the browser test
  above exposes the Chinese entry under supplements, the community label on the
  classical entry, and no borrowed source name.
- The local evidence uses Chromium, the API and PostgreSQL. Integrated CI and review
  remain required before closing XNU-358.

## Public acceptance evidence for XNU-274

- T-007 and T-018, AC-007.2 in `e2e/harm-control-signals.spec.ts` checks the same supplement in the catalog and outside the control list.
- T-008, AC-008.1 and AC-009.1 in `e2e/harm-control-signals.spec.ts` checks the two stored contexts and the later phase of the unmarked stack.
- T-009, AC-012.1 in `e2e/nutrition-public.spec.ts` checks a food in Suplementos in both the response and the browser.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
- [x] Owner approved the 2026-12-24 amendment. Product implementation landed in pull request 305.
- [x] Owner approved the 2026-12-25 amendment. XNU-358 implements the approved amendment.

- [x] XNU-522 maintenance of FR-002: preserve mostrar on same-result board
  navigation, native initial selection, safe focus-to-empty transitions and
  complete names. Keep filter-change resets and the real browser acceptance.

Local production proof: food-hero passed with the real API and PostgreSQL,
including a JavaScript-disabled marked GET for page/focus, the existing real
native POST filter cases, mostrar through page/focus/return, complete long
published names on desktop and phone, and focus-to-empty without page errors.
Same-SHA provider CI and integration remain pending gates; this does not finish
the broader spec or its global visual acceptance.

- [x] T-031 (AC-003.1, 008/FR-014, XNU-522): keep one owned nutrient-confirmed
  food publicly listed while every glycemic value is cleared. Prove successful
  typed public API data and HTTP 200 before the original ordering/absent-filter
  assertions. Restore all original glycemic pairs and remove only the owned food.
  Preserve the original title, assertions, timeout and complete-provider gates.

T-031 proof: Actions run 52434709435 identifies the unchanged AC-003.1 case
and bounded failure location at the ordering sentinel. The original two-case
production prefix reproduces the missing control (one pass, one failure in 24.5s).
Its real page is HTTP 404 after clearing every glycemic value, because the fixture
leaves no other confirmed public field. A new typed API precondition independently
reproduces an empty bank (zero rows). The owned food's four confirmed nutrients
keep it listed with a null index while every public glycemic value is null.
The successful typed API and HTTP 200 opening precede both original ordering
and absent-filter assertions. The focused case passes in 2.6s and the complete
four-case production file passes in 11.8s, including the original preceding
seed case, later source replay, and confirmed/unconfirmed filter checks. The
original title, timeout, global value snapshot/restoration and gate requirements
remain; cleanup removes exactly the owned food. This is local real API/Postgres
proof; a new exact-head provider run and independent review remain required.

- [x] T-032 (019/FR-010, decision 0041, XNU-522): move only unmerged 351
  migrations after the latest landed migration, preserving egg-group →
  public-diet-notes → food-diets and every SQL byte. Prove the order guard,
  fresh migration and real upgrade from current dev with existing data and
  least-privileged diet grants preserved. Leave deployed names/ledgers untouched.

Initial T-032 proof: after PR 350 landed, the real pre-commit order guard rejected
the two older 351 names. All three unpublished migrations are now ordered
after the 127 exact migrations exported from dev9f047420, with their original
relative order and every SQL byte unchanged. The focused guard passes 3/3.
A dedicated real PostgreSQL upgrade applies those 127 baseline migrations,
inserts existing egg/other foods, nutrient values and diet text, then applies
only the three new names (130 total). It preserves ids, names, nutrient rows,
diet body/limits/quiz and the landed ledger entries, refiles only the intended
egg, and leaves unreviewed diets null. The public role reads exactly the granted
diet columns and is refused the body. A second migration run is a no-op. A
separate fresh database also applies all 130 in order. Both proof databases
are owned and removed afterwards; no existing database ledger or deployed
history was rewritten. Provider verification and integrated review remain gates.

- [x] T-033 (FR-002, AC-002.2, AC-002.5, XNU-522): preserve mostrar when a
  search suggestion focuses a food from the same expanded result. Keep the
  existing focus/return page contract and verify browser Back/Forward, with
  regressions before code and real screen/API/PostgreSQL acceptance.

Technical proof for T-033: the isolated suggestion regression first lost mostrar
against the previous runtime and passes after the search forwards current
address parameters. The existing complete production expanded-navigation case
passes with its original native and board assertions plus suggestion selection,
mostrar=48, Back/Forward and return to the selected food's page. The focus URL
continues to omit inicio by contract; it is restored from the selected food on
explore. Real seeded foods, the real API and PostgreSQL back the acceptance.
Provider gates and final integration review remain mandatory.

The final complete food, peptide and language production files passed 35/35
with two workers in 2.6 minutes. Their original native controls, public reads,
accessibility and persisted-data assertions remain in place.

T-032 dev364 follow-up: the real commit hook rejected the still-unmerged
20270108110000-egg-group.cjs after the landed operator-session-id-default
migration of the same timestamp. Only egg is renamed to
20270108110100-egg-group.cjs; the notes/food names and every SQL byte are
unchanged. The focused order guard passes 3/3. The real PostgreSQL proof exports
all 128 exact migrations from dev ad0ba423, creates existing foods, nutrients
and diet content, then applies only the three owned migrations (131 total).
It preserves every baseline ledger entry and the operator-session id default,
food ids/names, nutrient rows and diet body/limits/quiz; only the intended egg
moves to Ovos and unreviewed diets remain null. Public diet column grants and
body refusal remain intact. A repeated upgrade is a no-op and a separate fresh
database applies all 131. Both owned proof databases are removed afterwards.
This newer proof supersedes the initial 127→130 count for the final candidate;
no existing ledger or landed filename was changed.

- [ ] T-034 (FR-003, FR-007, FR-010, FR-017, FR-018, FR-019, FR-022,
  AC-003.6, AC-007.4, AC-010.2, AC-017.5, AC-018.1, AC-019.2, AC-022.2,
  XNU-351): close the seven acceptance-evidence gaps with focused Playwright
  proofs on the real screens, API and PostgreSQL. Prove WHO 55/56/69/70
  boundaries for table, study and community; permanent peptide/supplement
  redirects; Serenoa's catalog and DHT placement; failure rather than a false
  empty collateral state, including no home count; every rendered product
  fact's own source; stored and untranslated class labels; and sex-specific
  effects without a selector for a single-sex record. Run the evidence before
  changing runtime code, then record exact RED/GREEN results and regressions.

Initial T-034 RED evidence, before runtime corrections: after the isolated
`REVOKE SELECT ON collaterals FROM app_public`, the harm-control request returned
500 but the home HTML still contained `data-live-count="supply"` (AC-017.5).
The harm-control card rendered `Thiazide Diuretic` instead of the stored
`Diurético tiazídico` (AC-019.2). AC-022.2 exposed no product defect: its partial
accessible-name locator also matched the button `Efeito exclusivo em mulheres`;
the corrected proof uses exact `Homem`/`Mulher` names. The other four browser
proofs exercise existing behavior without runtime changes.

Current local regression evidence after rebasing onto dev `b0d211f305e1`:
the changed component/home suites pass 17/17 with 87 `expect()` calls;
`site-gaps.test.ts` passes 18/18 with 145 `expect()` calls; and the unaffected
`account-sessions.test.ts` passes 3/3 with 96 `expect()` calls. The complete
`test:affected` run passes 4026/4026 with 112004 `expect()` calls across 715
files in 1801.02s.
`harm-map.test.ts` and `list-tools.test.ts` pass 17/17 with 67 `expect()` calls;
product-fact, harm-control and collateral seeds pass 17/17 with 68 `expect()`
calls. The previously timed-out exclusive catalog seed passes alone 2/2 with 27
`expect()` calls in 441.77s using `--timeout=600000`.

The first complete glycemic run finished with 2 passed and 3 failed in 8.5m. All
three failures were 90 s `load` or 120 s overall timeouts while the expected HTML
was already present. The mitigation uses `domcontentloaded`, bounded explicit
search-token hydration before query-dependent assertions, and a 300 s overall
budget; no functional assertion was removed. The complete repetition passes 5/5
in 7.2m. The focused real Postgres/API/UI run passes 3/3 in 6.2m for AC-003.6,
AC-019.2 and AC-022.2; the final focused repetition also passes 3/3 in 3.5m.

The isolated guide-seed focus passes 4/4 in 1.3m for AC-007.4, AC-010.2,
AC-018.1 and AC-017.5, including restoration of the public grant and of the home
count after the failure proof. A later four-case repetition finished with 3
passed and 1 failed in 8.6m: AC-010.2 looked for the DHT-scoped item while the
hydrated page still showed every collateral, although the snapshot contained
the correct Saw Palmetto link in the DHT region. The proof now waits for the
collateral control to contain `dht` before preserving the same href and plant
assertions. One isolated retry stalled in `seed:guide` for 15m without reaching
Playwright; the same proof moved to a new isolated database and port offset, with
no process killed. Reusing the already seeded real guide database without another
seed run then passed the corrected AC-010.2 1/1 in 2.7m (the browser case took
1.8m). After the rebase, AC-017.5 passed again in 49.0s and confirmed grant and
home-count restoration. The other three guide cases initially failed only at
`load` or overall timeouts (120 s, 120 s and 30 s) during cold compilation. With
`domcontentloaded` and bounded hydration, the laptop case passed in 1.1m. The
first case then reached its new 300 s budget while the liver filter was still
unhydrated; it now waits for each selected filter and has a 600 s overall budget.
The multi-collateral case had the correct selected filter but its DHT pin still
awaited projection; the unchanged visibility assertion now has a 120 s bound.
The next retry passed the first case in 3.8m and completed every assertion of
the multi-collateral flow before its final cold sheet; that sheet took 2.9min,
so its own navigation and overall limits are now 300 s and 600 s. Its final
isolated repetition passed 1/1 in 7.5m (the browser case took 6.8m). Together
with the other focused GREEN runs, all seven guide cases have real UI/API/Postgres
evidence. No functional assertion was removed. The first complete harm-control run finished with
3 passed, 2 failed and 9 not run in 10.0m: one 120 s overall timeout occurred
while waiting for the SERM after client navigation, and a cold `beforeAll` then
timed out after the worker restarted. The file and hook budgets are now 300 s.
On the rebased code, the complete file finished with 13 passed and 1 failed in
10.9m: the remaining steroid-sheet navigation used a 90 s default while the real
response took 102 s. Its `domcontentloaded` navigation now has an explicit 180 s
bound, and the isolated repetition passed 1/1 in 1.2m (the browser case took
33.4s). All assertions remain unchanged. Full lint, typecheck, production/site
typechecks, secrets and the 23/23 architecture suite are green. These are local
proofs, not a substitute for the same-head provider gates and independent
review.

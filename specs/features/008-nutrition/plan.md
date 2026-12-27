# Plan 008: Nutrition

- **Spec:** [spec.md](spec.md) (Approved; the owner approved the amendment of 2026-12-25)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-25

This plan describes how spec 008 is built. The owner approved the spec on 2026-12-06, the exclusive-list amendment on 2026-12-24, and the 2026-12-25 amendment. It adds no behavior the spec does not ask for. Approving the spec is also what amends spec 006 with the food snapshot. This plan does not connect the running product to x-synth. Product implementation of the 2026-12-24 amendment landed in pull request 305. XNU-358 implements the approved amendment.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the amendment of 2026-12-24. Product implementation of that amendment landed in pull request 305. The owner approved the amendment of 2026-12-25. XNU-358 implements the approved amendment. |
| II. Spec is source of truth | Pass | Every design element cites a requirement. |
| III. Testable requirements | Pass | Each requirement has acceptance criteria, including the numeric fixtures. |
| IV. Traceability | Pass | Tasks cite FR, NFR, and AC ids. |
| V. Explicit uncertainty | Pass | Spec 008 has no open question. The 2026-12-25 defaults close the public-list collapse, the copied-value rule, a confirmed glycemic index through a later source, and the glycemic index that survives an exact-twin collapse. |
| VI. Health data is sensitive | Pass | §6. The target is a calculation. Spec 025 may show it as a suggestion that is not accepted. |
| VII. Simplicity | Pass | One food catalog and one measurement row per day. No second weight table. No model in the import. |
| VIII. Decisions are recorded | Pass | Decision 0007. |
| IX. Public artifacts stay neutral | Pass | The food page does not name a reference app or a source host. |
| X. Linear is the task source | Pass | Issues wait until this spec is Approved, as decision 0007 requires. |
| XI. Code standard and security | Pass | Classes outside React. Ports are the only interfaces. ASVS Level 2 controls in §6. |

## 2. Approach

Nutrition rules are classes in `packages/domain`: `MifflinStJeor`, `DailyTarget`, `NavyBodyFat`, `DeurenbergBodyFat`, `JacksonPollock`, `FoodImporter`, and `DiaryEntry`. Each formula class returns a result or the list of missing inputs. It does not call another formula. Use cases in `packages/application` depend on ports. React screens display what the use case returns.

`apps/web` holds the diary, the target, and the measurements. `apps/site` holds the food page and uses the launch switch introduced by plan 007. The owner approved the 2026-12-24 amendment. Product implementation of that amendment landed in pull request 305. The public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap read shared foods only and omit pharmacopoeia supplements by the leftover food row's stored `sourceId` in `food_source_ids.source_id`, including a database that already holds the earlier dual import. The diary still logs ordinary Suplementos nutrient rows. Diary search `/v1/app/nutrition/foods` omits a leftover pharmacopoeia food row. That leftover row stays only so a saved meal opens. A new log of that leftover row is refused. A copy of that saved meal skips the leftover row and names it (014/FR-009). Logging keeps the product-id rule of decision 0014 and does not link the row to a compound. The public food list shows one row per surviving food after the exact-twin collapse of FR-011. That collapse also runs on foods already stored as separate rows, and on a later keto import. A pair with the same name and different nutrients stays separate and marked. The surviving food keeps a confirmed glycemic index and that index's source rank. If both twins have a confirmed glycemic index and those values agree, the surviving food keeps that shared number and its source rank. If those agreeing confirmed indexes have different source ranks, the higher source rank stays. If both twins have a confirmed glycemic index and those values disagree, the field stays empty until an operator confirms one value, and that hold is not filled by a later source or by a later exact twin with an unconfirmed index. If neither is confirmed, the surviving food takes the glycemic index of 023/FR-003 and that index's source rank. A working nutrient is not a value copied from another food. A glycemic index follows 023/FR-003. A confirmed glycemic index stays the working value. A later source does not replace it and does not leave that confirmation on a number the operator never accepted. The source rank of that confirmed index stays with the number. While the launch switch is off, a published-table, peer-reviewed, or community value is shown, and a community value is shown with the community label. When the launch switch is on, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted, a confirmed published-table or peer-reviewed value is shown without a community label, and a confirmed community value is shown with the community label. `apps/backoffice-web` creates, edits, and retires foods and shows 003/FR-031. The import command reads a snapshot file from disk. It has no HTTP client for x-synth and no model client.

Later verification follows spec 024 and decision 0039: local suites on PGlite, Playwright on the real screen and API, and CI on real Postgres.

The share flag is the column plan 007 adds. This plan does not add a second flag. The diary read checks it. The measurement read does not.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `Food` nutrient allowlist | AC-001.1, AC-001.2, AC-001.3 |
| FR-002 | `Portion` | AC-002.1, AC-002.2 |
| FR-003 | `DiaryEntry` snapshot | AC-003.1 |
| FR-004 | Protein total excludes amino acids and collagen | AC-004.1 |
| FR-005 | `MifflinStJeor` | AC-005.1, AC-005.2 |
| FR-006 | `ActivityFactor` | AC-006.1, AC-006.2, AC-006.3 |
| FR-007 | `DailyTarget` | AC-007.1, AC-007.2, AC-007.3 |
| FR-008 | `NavyBodyFat`, `DeurenbergBodyFat`, `JacksonPollock`, manual value | AC-008.1 through AC-008.4 |
| FR-009 | `Measurement` one row per member per local day | AC-009.1, AC-009.2 |
| FR-010 | Diary save creates no stock or dose and does not link the row to a compound. A catalog link is created only when the food row already names a product. Public page does not link. Ordinary Suplementos rows stay. Diary search `/v1/app/nutrition/foods` omits a leftover pharmacopoeia food row. A new log of that leftover row is refused. A copy of a saved leftover meal skips that row and names it | AC-010.1, AC-014.9 |
| FR-011 | `FoodImporter` plans against current source owners and confirmations in the same transaction as the writes. Concurrent imports lock the affected source keys in a stable order before lookup, then lock matching foods before reading their values. Unrelated imports remain independent. Exact-twin collapse also runs on foods already stored and on a later keto import. The surviving food keeps a confirmed glycemic index and that index's source rank; agreeing confirmed indexes keep that shared number and its source rank, and a rank mismatch keeps the higher source rank; disagreeing confirmed indexes leave a hold that a later source or a later unconfirmed twin does not fill; unconfirmed twins follow 023/FR-003 and keep that index's source rank | AC-011.1 through AC-011.8, AC-014.10, overlapping first imports on real Postgres (XNU-304) |
| FR-012 | `NutrientEstimate` | AC-012.1, AC-012.2 |
| FR-013 | No member route creates a food | AC-013.1 |
| FR-014 | Public food page, launch switch from spec 007, 100 g against the daily reference of one stated profile (male, 31 to 50 years); public list, rankings, search, title count, home count, public food page, and sitemap omit pharmacopoeia supplements by the leftover food row's stored `sourceId` in `food_source_ids.source_id`, including an upgraded database; public list shows one row per surviving food after exact-twin collapse, including twins already stored and twins from a later keto import; a same-name pair with different nutrients stays separate and marked; glycemic index follows 023/FR-003; after launch, an unconfirmed published-table, peer-reviewed, or community glycemic index is omitted, and the glycemic filters use only a value the card is allowed to show | AC-014.1, AC-014.2, AC-014.3, AC-014.4, AC-014.5, AC-014.6, AC-014.7, AC-014.8, AC-014.9, AC-014.10, AC-014.11, AC-014.12, AC-014.13 |
| FR-015 | Diary authorization, group clock, export, logs | AC-015.1 through AC-015.7 |
| FR-016 | Backoffice food editor and 003/FR-031. A confirmed glycemic index stays the working value through a later source | AC-016.1, AC-016.2 |
| FR-017 | Notice copy | AC-017.1 |
| FR-018 | Importer has no x-synth port and no model port | AC-018.1 |
| FR-019 | Empty nutrient filled only from an accepted table of the same food and preparation; a published zero stays zero; collagen stays empty without a proven unit; public responses omit source keys | AC-019.1 |
| NFR-001 | Same encryption duty as doses | AC-015.1, AC-016.2 |
| NFR-002 | Log redaction and client-storage scan | AC-015.5 |
| NFR-003 | Coverage gate | Suite report |
| NFR-004 | WCAG check | Automated check |
| NFR-005 | `packages/i18n` for fixed strings | One flow in each language |
| NFR-006 | Architecture test | Domain package imports no client |
| NFR-007 | Phase B Playwright suite on the Postgres e2e job of CI | Every AC through the real screen, API, and Postgres |

Decision rules that must not be dropped: Mifflin only for male and female, the four-factor map, editable goal presets, carbohydrate clamped at 0, five body-fat formulas, 100 g default, calorie mismatch imported and flagged, exact twins collapsed, a catalog link on log only when the Suplementos food row already carries a product id (decision 0014), a public food page that does not link that row to a catalog product, a published zero that stays zero, group time zone, public food page under the same launch switch, no model, no live x-synth call.

## 4. Data model

- `food`, `food_source_id` (many ids, one food), `food_alias`, `food_nutrient` for the snapshot and for the working value, `food_confirmation` per field.
- `nutrient_estimate` apart from the working row until accepted.
- `diary_entry` with a JSON nutrient snapshot taken at save, member, local day, grams.
- `nutrition_settings` one per member: factor, `factor_edited` boolean, goal, adjustment, protein rate, fat share.
- `measurement` unique on (member, local day): waist, neck, hip, and the seven skinfold sites, each nullable.

No new weight table. A Suplementos food may store a catalog product id. Logging creates that catalog link only when the food row already carries the product id (decision 0014). A public food page does not link that row to a catalog product.

On approval, the spec 006 seed calls `FoodImporter` after the catalog import, inside the same all-or-nothing run. A missing file fails that run before either write. This plan does not add that call to spec 006's tasks until the approval.

## 5. Interfaces and contracts

Member routes under `/v1/app`: search foods; create, edit, and delete diary entries; read the target; read and update nutrition settings; read and save the day's measurement; read body-fat results.

Operator routes under `/v1/admin`: create, edit, and retire a food; submit and accept an estimate; read provenance. No diary route.

Public route under `/v1/public`: one food. Same robots and sitemap rules as plan 007. The public food list, rankings, search, title count, home food count, public food page, and nutrition sitemap return shared foods and omit pharmacopoeia supplements by the leftover food row's stored `sourceId` in `food_source_ids.source_id`.

Import command: `pnpm import:foods <file>`. The command's module graph must not import an HTTP client aimed at x-synth or a model SDK. A test fails the build if it does.

Errors name the missing target input or the refused field. A denied diary uses the same denial as a record the caller cannot access.

## 6. Security and privacy

- Row-level security by account: every member-owned table carries `account_id` and a policy on `current_setting('app.account_id')`, set in the same transaction as `app.group_id` by the request scope. The API connects as the least-privileged `app_api` login, so the policy applies (PR #14). The owner share path is a separate policy that reads the share flag. Catalog tables are readable by `app_customer` and writable only by `app_operator`.
- The diary query filters by member. The owner path checks the share flag and selects diary columns only.
- Measurement queries have no owner path.
- Logs record the action and the record id. The food name and the nutrient body are not logged.
- Public responses contain catalog fields only.
- The importer reads a filesystem path. It has no network credential for x-synth.
- Encryption at rest follows the health-field control already required for doses.
- A customer token cannot create a food. An operator token cannot read a diary.

## 10. Prerequisites and delivery

The nutrition feature runs on the real stack, not on a demo (AGENTS.md section 9):

- S1 gives the member identity and the operator session; S3 gives members, the spec 001 profile (sex, date of birth, height, activity) and weight record, and the group time zone; S2 gives the site rendering from the API and the seed; 007/T-101 gives the launch switch and the share flag.
- Tasks T-001 to T-037 build and unit-test the rules. Tasks T-101 to T-107 add the tables, repositories, routes, contracts, and screens. Tasks T-110 to T-116 prove every acceptance criterion with Playwright on Postgres. A rule task is checked only when its end-to-end task passes.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The feature ships as domain rules without a real screen, API, or table | Phase B tasks and NFR-007: each acceptance criterion closes only with a Playwright test on Postgres. |
| A model fills a zero that is real | The importer has no model port. AC-001.2 and AC-018.1. |
| A catalog edit rewrites a meal | The diary stores the scaled snapshot. AC-003.1. |
| One body-fat formula hides the others | Each class returns its own result. The screen lists all of them. AC-008.4. |
| A scoop treats the 100 g default as a scoop | FR-002 refuses scoop and unit while the default flag is set. |
| The food import becomes a live client | No such port. Approval amends spec 006 to read a file only. |
| A pharmacopoeia supplement still appears on a public food surface | Public list, rankings, search, title count, home count, public food page, and sitemap exclude by the leftover food row's stored `sourceId` in `food_source_ids.source_id`, including an upgraded database. AC-014.9. Diary logging of an ordinary Suplementos nutrient row stays. |
| Logging loses the decision 0014 product-id exception | FR-010 and AC-010.1 keep the catalog link only when the food row already names a product. The diary still does not link the row to a compound. Stock and doses stay unchanged. |
| An exact twin still appears twice on the public list | FR-011 collapses the twin, including twins already stored and twins from a later keto import. FR-014 and AC-014.10 require one public row. Spec 019 counts surviving rows. |
| Exact twins disagree on glycemic index | FR-011 keeps a confirmed index and that index's source rank. Agreeing confirmed indexes keep that shared number and its source rank; a rank mismatch keeps the higher source rank. Disagreeing confirmed indexes leave a hold that a later source or a later unconfirmed twin does not fill. Unconfirmed twins follow 023/FR-003 and keep that index's source rank. AC-011.8 and T-123 cover that case. |
| A later source replaces a confirmed glycemic index | FR-011 and FR-016 keep the confirmed number and that index's source rank. The confirmation stays on that number. AC-016.1 and 023/AC-003.14 cover that case. |
| A closest-row nutrient stays as the working value | Specs 015 and 017 look up the food's own row. With no own row, the field stays empty. |

## 8. Decisions

Decision 0007. Decision 0005 for the three web apps and the hexagonal core.

## 9. Rollout

Migrations add the food and diary tables empty. The first food file is an operator action, not a production startup hook. Rollback drops the new tables. Meals logged after rollout are removed with those tables. The spec 001 weight record stays.

Spec 006 is edited in the same change that marks this spec Approved, and not before.

### Source selection during confirmation (003/FR-031, 008/FR-016, 023/FR-003)

Use a separate migration, `20270104120000-food-index-sources.cjs`, for databases
that already applied food identity. Backfill active and disputed values.
Retain glycemic contributions in a private operator-only table. Assign an opaque
key and the first observation time at import. Leave the import time unknown for
older records without a timestamp. Retain keys on replay. The resolver decides
which options are eligible under the existing rank, publication and hold rules.
Lock the food before confirming a choice. A client without a key can confirm
only an unambiguous eligible value. Preserve the other contributions as history.

### 2026-12-25 implementation of T-123 and T-124 (XNU-358)

The upgrade and later imports call the same PostgreSQL functions in
`20270104100000-food-identity.cjs`. Imports lock source IDs and normalized names in a
stable order. The oldest matching row survives. All source IDs, secondary English
names and compatible confirmations follow it. The superseded food is retired so
existing diary addresses still resolve. GI is excluded from the nutrient comparison.

The migration clears exact nearest-row copies, including their invalid confirmations.
The historical mappings remain the evidence that a field cannot fall back to a snapshot.
Verified replacements come from the same food and preparation in
`sourced-nutrient-fills-3.json`. An absent nutrient stays empty. A measured zero stays
zero. The import excludes rejected keto IDs on replay. The migration detaches them
before collapsing twins so another leaving ID cannot keep a food active.

Review `food-catalog-corrections.test.ts` for the upgrade and replay, and
`postgres-glycemic-index-store.test.ts` for retained source ranks and conflicts.
The public browser proof runs in the catalog acceptance suite and in
`e2e/nutrition-glycemic-index.spec.ts`. The latter also resolves a conflict through
the authenticated editor and verifies the next table leaves the chosen value intact.

### XNU-358 rechecking merged sources (FR-011, AC-014.10)

On refresh the planner rechecks all members of each shared identity before writing
it. Missing members in a partial file retain their prior snapshot. Stable source
ordering and the stored primary name keep unchanged replays deterministic. If a
member diverges, the unchanged group keeps the food ID and confirmations. A split
group receives a separate identity before the final catalog reconciliation.
An omitted sibling previously matched the accepted numbers. If a published
correction belongs to the departing source, preserve the sibling's equivalent
number. Retain the original snapshot under an omitted source's own correction.
Manual confirmations remain on the existing food and never become split snapshots.
When the confirmed field itself has a published correction, reconstruct the
pre-edit value for grouping from that correction. Keep the manual value only
on the retained working row. Test the stored snapshot again after replay.

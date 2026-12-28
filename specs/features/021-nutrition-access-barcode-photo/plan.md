# Plan 021: Professional access, barcode, and meal photo

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-28

Each delivery is one pull request: barcode, meal photo, then professional account.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Approved by the owner on 2026-12-19 |
| II. Spec is source of truth | Pass | Nothing here goes beyond spec 021 |
| III. Testable requirements | Pass | One Playwright test per acceptance criterion |
| IV. Traceability | Pass | Tests and commits name `021/FR-xxx` and `021/AC-xxx.x` |
| V. Explicit uncertainty | Pass | No open question |
| VI. Health data is sensitive | Pass | Section 6 |
| VII. Simplicity | Pass | The barcode extends the own food; no new table and no new route |
| VIII. Decisions are recorded | Pass | Decision 0032 |
| IX. Public artifacts stay neutral | Pass | The name guard runs on every push |

## 2. Approach

**Delivery 1.** A barcode is an attribute of `OwnFood`. `Barcode` in the domain checks the
digit and turns UPC-A into its EAN-13 form, so one product has one stored code. The shelf the
screens already read carries the code and the moment the label was saved, so a lookup needs no
request. The server checks the digit and the uniqueness again when the food is saved.

The reader is one dialog with the camera and a field to type. It is in Alimentos and in the
logger. A known code goes on with the food; a new one opens the own-food form with the code.

**Delivery 2.** A server-side `MealReaderPort`, beside the label reader of decision 0029. The
photo is always JPEG: the browser draws it again at up to 1,280 px, and the server removes every
metadata segment and anything after the image before it calls the reader. The reader answers
names, confidence, and optional grams, and any other field is dropped.

`MealProposal` matches each name with the member's own foods, then with the catalog. An equal
name is a match, the first result of the usual search is a match marked to be checked, and a name
with no result goes back as a search to finish. The proposal fills the basket of the logger,
which is already a draft, so saving follows the one rule of 014/FR-002.

**Delivery 3.** A third audience beside the customer and the operator.

- `ProfessionalAccounts` owns the registration, the customer session of 032, the check by an
  operator, and the end of the account. There is no separate professional password and no
  professional second factor.
- `NutritionGrants` owns what the member does: invite, confirm, change sections, renew, end, and
  read the history. The account always comes from the member's token.
- `PostgresGrantedReadingStore` is the only way a professional reads. Each read is one transaction
  as the role `app_professional`: it checks the grant, writes the history row, and selects the
  section. A failed history row fails the read. The stores of the member are not reused, because
  they run as a role that can write.
- The professional area is part of the customer app and uses the customer session of 032.
  The check is one page of the backoffice.
- The professional directory does not implement `OperatorStore`. Its obsolete session and
  enrollment methods are removed rather than maintaining a second authentication adapter.
  Registration deletion checks only the linked customer's password. Legacy password and
  second-factor writes remain refused, including when an old professional row contains a secret.

## 3. Requirement coverage

| Requirement | Design element | Test strategy |
| --- | --- | --- |
| FR-001 | `Barcode`, `own_foods.barcode`, own-food form | unit, route, e2e |
| FR-002 | Shelf with code and label moment, reader dialog | e2e |
| FR-003 | Unique index by account and code, `moveBarcode` | migration, store, route, e2e |
| FR-004 | Reading in the browser | e2e with a recorded camera and the network log |
| FR-010, FR-012 | `MealProposal` over the shelf and the catalog search | unit, route, e2e |
| FR-011, FR-016 | Basket of the logger with estimate, check, and avoid marks | e2e |
| FR-013, FR-015 | `meal_photo_access`, one statement checks the notice and the limit | store, route, e2e |
| FR-014 | `BareJpeg` and the body of each reader | unit, e2e with the bytes the reader got |
| FR-017 | `FirstMealReader` over `ClaudeMealReader` and `WorkersAiMealReader` (decision 0033) | unit, e2e with a Claude account with no credit |
| FR-020 | `professional_accounts`, `ProfessionalAccounts`, customer session; directory-only adapter | store, route, e2e |
| FR-021 | `professionals:write` in `RoleGate`, backoffice page, audit | route, e2e |
| FR-022, FR-023, FR-025, FR-027 | `NutritionGrants`, `nutrition_grants`, page Acesso profissional | store, route, e2e |
| FR-024, NFR-001 | Role `app_professional` and `professional_may_read` | store with direct reads, e2e |
| FR-026, NFR-004 | `nutrition_grant_reads` in the transaction of the read | store with the write failing, e2e |
| FR-028 | Professional area with its own list and the notice | e2e |

## 4. Data model

`20261223100000-own-food-barcode.cjs` adds to `own_foods`:

- `barcode text`, 8 or 13 digits, unique by account when present;
- `label_saved_at timestamptz NOT NULL`, filled for older foods with the moment they were created.

Both are dropped by the undo.

`20261223110000-meal-photo.cjs` creates `meal_photo_access`, one row by account under the forced
policy: `accepted_at`, `used_day`, and `used`. Deleting the nutrition data withdraws the notice
and keeps only the count of the day, so a deletion does not renew the limit.

`20261224100000-professional-access.cjs` creates:

- `professional_accounts` and `professional_sessions`, of the role `app_auth`;
- `nutrition_grants`, an invitation and the access it turns into, with a copy of the name and
  registration of the professional so that the history keeps them;
- `nutrition_grant_reads`, the history, which the professional only inserts and the member only reads;
- the role `app_professional`, with SELECT on the columns of the five sections and one policy for
  each table that calls `professional_may_read`;
- `accept_nutrition_grant`, which accepts an invitation by the hash of its token.

The access ends at the start of the day after the last day of the period, in the time zone of the
member's group. A new invitation replaces the one still waiting. Confirming a new access ends an
older one of the same professional.

## 5. Interfaces and contracts

- `POST` and `PUT /v1/app/nutrition/own-foods` accept `barcode` and `moveBarcode`. An absent
  `barcode` keeps the stored one, so an open older screen does not erase it; `null` removes it.
- A wrong check digit answers 400 `refused` with `barcode-invalid`. A code on another own food
  answers 409 `barcode_taken`, unless `moveBarcode` is true.
- A food of the shelf carries `label`, with `barcode` and `savedAt`; it is null for a catalog food.
- The export carries both for each own food.
- `GET /v1/app/nutrition/meal-photo` answers `available`, `accepted`, and `left`; `PUT` accepts or
  withdraws the notice; `POST /v1/app/nutrition/meal-photo/proposals` takes the JPEG and answers
  the foods. It answers 409 `notice_required`, 429 `daily_limit`, or 503 `meal_reader_unavailable`.
- `MEAL_READER_KEY` turns Claude on, and `MEAL_READER_FREE_URL` with `MEAL_READER_FREE_KEY` turns
  the free reader on (decision 0033). `MEAL_READER_URL` changes the API address in the tests.
- `/v1/app/nutrition/professionals` is the access of the member: list, invite, confirm, sections,
  period, and end. `/v1/app/nutrition/professional-reads` is the history. The bodies are strict, so
  a field that names another member is refused.
- `/v1/professional/*` is the professional registration on the customer session: invitation,
  people, and one section of one person. Spec 033 adds the granted-section writes. The former
  professional password and second-factor routes answer as refused.
- `/v1/admin/professionals` lists the registrations; `decision` and `second-factor` change them.
- What is not granted answers 404, the same as what does not exist.

## 6. Security and privacy

- The columns are under the forced account policy of `own_foods`, and no log line holds a code.
- The camera starts only when the member asks and stops when the dialog closes. Frames stay in
  memory. The decoder is bundled with the app, and nothing is fetched from another host.
- The deletion of nutrition data already removes `own_foods`.
- The professional uses the customer session. The former professional password routes answer
  as refused.
- Tokens of invitations and links are stored as hashes and travel in the fragment of the URL.
- The answer of a section is `no-store`. The export and the deletion include grants and history.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A browser has no native barcode reader | The same bundled decoder runs in every browser |
| Two devices save one code at once | The unique index decides; the second one gets 409 |
| The camera misreads a code | The check digit, and two equal readings before it is accepted |
| A photo carries where it was taken | Drawn again in the browser, and stripped again on the server |
| Two photos at once pass the limit | One conditional update takes the use |
| The label of a product changes | The day of the label is on the screen, with Editar beside it |
| A professional loses the phone | The customer second-factor recovery of 002 applies |
| An operator approves by mistake | Suspending stops every read at once |

The other risks of deliveries 2 and 3 are in section 9 of the spec.

## 8. Decisions

[0032](../../decisions/0032-professional-access-barcode-meal-photo.md).

## 9. Rollout

The migration only adds columns, so it can run before the code. The undo loses the codes.

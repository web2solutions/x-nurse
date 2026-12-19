# Plan 021: Professional access, barcode, and meal photo

- **Spec:** [spec.md](spec.md)
- **Status:** Approved for delivery 1; deliveries 2 and 3 get their design here before their code
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-19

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
| VIII. Decisions are recorded | Pass | Decision 0030 |
| IX. Public artifacts stay neutral | Pass | The name guard runs on every push |

## 2. Approach

**Delivery 1.** A barcode is an attribute of `OwnFood`. `Barcode` in the domain checks the
digit and turns UPC-A into its EAN-13 form, so one product has one stored code. The shelf the
screens already read carries the code and the moment the label was saved, so a lookup needs no
request. The server checks the digit and the uniqueness again when the food is saved.

The reader is one dialog with the camera and a field to type. It is in Alimentos and in the
logger. A known code goes on with the food; a new one opens the own-food form with the code.

**Delivery 2.** A server-side `MealReaderPort`, beside the label reader of decision 0029. It
returns names, confidence, and optional grams. The application matches the names against
`LoggableFoods` and drops anything else the reader sends.

**Delivery 3.** A third audience beside the customer and the operator, with grants enforced by
row-level policies.

## 3. Requirement coverage

| Requirement | Design element | Test strategy |
| --- | --- | --- |
| FR-001 | `Barcode`, `own_foods.barcode`, own-food form | unit, route, e2e |
| FR-002 | Shelf with code and label moment, reader dialog | e2e |
| FR-003 | Unique index by account and code, `moveBarcode` | migration, store, route, e2e |
| FR-004 | Reading in the browser | e2e with a recorded camera and the network log |
| FR-010 to FR-016 | Delivery 2 | designed before its code |
| FR-020 to FR-028 | Delivery 3 | designed before its code |

## 4. Data model

`20261223100000-own-food-barcode.cjs` adds to `own_foods`:

- `barcode text`, 8 or 13 digits, unique by account when present;
- `label_saved_at timestamptz NOT NULL`, filled for older foods with the moment they were created.

Both are dropped by the undo.

## 5. Interfaces and contracts

- `POST` and `PUT /v1/app/nutrition/own-foods` accept `barcode` and `moveBarcode`. An absent
  `barcode` keeps the stored one, so an open older screen does not erase it; `null` removes it.
- A wrong check digit answers 400 `refused` with `barcode-invalid`. A code on another own food
  answers 409 `barcode_taken`, unless `moveBarcode` is true.
- A food of the shelf carries `label`, with `barcode` and `savedAt`; it is null for a catalog food.
- The export carries both for each own food.

## 6. Security and privacy

- The columns are under the forced account policy of `own_foods`, and no log line holds a code.
- The camera starts only when the member asks and stops when the dialog closes. Frames stay in
  memory. The decoder is bundled with the app, and nothing is fetched from another host.
- The deletion of nutrition data already removes `own_foods`.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A browser has no native barcode reader | The same bundled decoder runs in every browser |
| Two devices save one code at once | The unique index decides; the second one gets 409 |
| The camera misreads a code | The check digit, and two equal readings before it is accepted |
| The label of a product changes | The day of the label is on the screen, with Editar beside it |

The risks of deliveries 2 and 3 are in section 9 of the spec.

## 8. Decisions

[0030](../../decisions/0030-professional-access-barcode-meal-photo.md).

## 9. Rollout

The migration only adds columns, so it can run before the code. The undo loses the codes.

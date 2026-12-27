# Plan 037: Recipe review in the backoffice

- **Spec:** [spec.md](spec.md) (`Done`)
- **Status:** Done
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Approved by the owner on 2026-12-26 |
| II. Spec is source of truth | Pass | T-001 writes the changes to 003, 020, and 029 |
| III. Testable requirements | Pass | One browser test for each criterion, section 3 |
| IV. Traceability | Pass | Tests carry `037/AC-xxx.x` |
| V. Explicit uncertainty | Pass | Section 11 of the spec has every default |
| VI. Health data is sensitive | N/A | No member data. The operator is named only to operators |
| VII. Simplicity | Pass | Members read the same tables; one function returns the foods of a dish that left the catalog. The review has four tables of its own (section 4) |
| VIII. Decisions are recorded | Pass | Decision 0060 |
| IX. Public artifacts stay neutral | Pass | |

## 2. Approach

**What members read stays where it is.** `catalog_recipes`, its foods, and its diets keep the
version that members see, and `retired` keeps meaning "not listed". The lists, Agora, Semana, the
menus, and the suggestions of 025 already leave a retired recipe out, so they follow a decision
without a change (FR-021), and no member query can reach a note or a reviewer (FR-022).

**The review has its own tables** (section 4): each version that was ever seen, the state of each
recipe, and each decision. Publishing copies one version into the member tables. Taking a recipe
out sets `retired`.

**One place decides.** `RecipeReviewPolicy`, in the domain, says which state follows a decision
or an import, and what members see. The backoffice and the import both use it, so they cannot
disagree. The catalog rules stay in `DietCatalogRules`, which gains a check of one dish without
the review rule.

**Blocked is computed, never stored.** A recipe that waits and breaks a rule is shown as blocked.
When a food value or a limit changes, the answer is right on the next read.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001, FR-013 | Permission `recipes:review`, `RecipeReviewController`, area `/receitas` | e2e by role; route test ignores a name in the body |
| FR-002, FR-018, FR-019 | Import into the review tables | Store test and e2e with real files |
| FR-003 | List with counts; filters in the address; sign-in returns to the address asked for | e2e with reload |
| FR-004, FR-005, FR-006 | `RecipeCheck` in the domain, plate shared through `@x-nurse/ui` | Unit for the limits, e2e |
| FR-007, FR-008, FR-012, FR-016 | `RecipeReview` use case and policy | Unit, route test, e2e |
| FR-009 | Undo endpoint and notice | e2e |
| FR-010, FR-011 | Impact endpoint, `diet_menu_replacements` | Unit for the day, e2e that reads the member menu |
| FR-014, FR-015 | `recipe_decisions`, `audit_events` in the same transaction | Store test and e2e |
| FR-017 | Policy used by the import | Unit and e2e |
| FR-020, FR-021, FR-022 | Existing member reads | e2e with a member |
| FR-025 to FR-028 | Preparation editor, `PUT /:id/preparation`, `RecipeCheck` on the draft | Unit, route test, e2e |
| FR-023, FR-024 | `useLanguage`, key handler | e2e |
| NFR-001 to NFR-005 | List without content, one read for the open recipe, one transaction for each write | e2e with 500 recipes, 375 px and 1280 px, automated accessibility check |

## 4. Data model

Migration `20270106100000-recipe-review.cjs`, after `20270105100000` of 029 D4.

| Table | Fields | Notes |
| --- | --- | --- |
| `recipe_versions` | `id`, `recipe_id`, `fingerprint`, `content` (JSON), `written_by`, `first_seen_at` | Unique by recipe and fingerprint. The fingerprint is of name, occasion, portions, diets, phase, foods, and steps |
| `recipe_reviews` | `recipe_id`, `slug`, `state`, `version_id`, `shown_version_id`, `file_version_id`, `file_review`, `in_file`, `notes`, `revision` | One row for each recipe. `version_id` is the version to review; `shown_version_id` is what members see, or null. `revision` grows with each change |
| `recipe_decisions` | `id`, `recipe_id`, `version_id`, `decision`, `note`, `operator_id`, `decided_at`, `before` (JSON) | Append only. An undo is a row that names the decision it undoes |
| `diet_menu_replacements` | `diet_slug`, `day_kind`, `occasion`, `refused_recipe_id`, `recipe_id` | Keeps a replacement when the menus are imported again |

- `app_operator` reads and writes these tables and the recipe and menu tables. `app_customer` and
  `app_public` get no grant on the new ones.
- Stored states: `waiting`, `reread`, `approved`, `correct`, `refused`, `retired`. `blocked` is
  computed.
- The migration fills the new tables from the recipes that are in the database, so an existing
  one works before the next import.
- `catalog_dish_foods` gives a member the values of the foods of catalog recipes, also of one that
  left the catalog, which the row policy of `foods` hides. Without it the dish has no energy, and its
  menu day is not served.
- The points of `recipes.md` enter `diet-recipes.json` as `notes`. They are not part of the
  version.

What the import does for each recipe:

| Situation | Result |
| --- | --- |
| No decision of an operator | The state comes from the file. It is published when the file has a review and no rule is broken |
| No decision of an operator, the same version that members see, and a food of it left the catalog or a rule changed | It stays published, in its menu days too, with what is wrong as a point to look at (spec section 10) |
| Same version as the last one that the file brought | Nothing changes, also when an operator edited the recipe since |
| A version that an operator already decided about | The state of that decision |
| Any other version | It waits. Members keep the version that they had, approved or to read again |
| Not in the file, last decision approve | Stays, and is reported |
| Not in the file, otherwise | Retired |

What an operator wrote or decided is newer than the file: an edited preparation that waits, and a
refusal, stay as they are when the same version comes again. Only another version of the file waits
beside them, and no import publishes it.

The fill of the migration needs no list of earlier reviews. It marks each listed and reviewed recipe
as to read again, which keeps it published and asks a person to read it. The next import reads
`review` from the committed file, and marks as approved the ones that were read one by one. Until
then nothing is said to be read that was not.

A menu day is offered only when its six dishes are published. Both readers of a menu keep this rule:
the member menus (`PostgresDietStore.menus`) and the prescription (`PostgresPrescriptionStore`). The import keeps the row of a
dish that an operator refused, or writes its replacement, so the day returns when the dish does.

## 5. Interfaces and contracts

All are routes of the backoffice API, under `/v1/admin/recipes`, for `recipes:review`. The reviewer
has no API of its own.

| Route | Purpose | Refusals |
| --- | --- | --- |
| `GET /` with `q`, `state`, `occasion`, `diet` | Count of each state, and the matching recipes with name, state, occasion, energy, and published | 400 |
| `GET /:id` | Version to review, published version, differences, checks, notes, history | 404 |
| `GET /:id/impact` | Menu days that lose the recipe, dishes that fit each day, and what each diet keeps | 404 |
| `POST /:id/decisions` | `{ revision, decision, note?, replacements? }` | 400, 404; 409 `changed`; 422 `rule`, `last_of_diet`, or `replacement` |
| `PUT /:id/preparation` | `{ revision, steps, approve }` writes a version, and approves it when asked | 400, 404; 409 `changed`; 422 `rule` |
| `POST /:id/preparation/check` | `{ steps }` answers the foods that no step names, and saves nothing (FR-026) | 400, 404 |
| `POST /:id/undo` | `{ revision }` undoes the last decision, by the same operator | 404, 409 |

The browser offers the undo for six seconds, as in 029/FR-005. The server accepts it only for an
approval or a correction, from the operator who saved it, while `revision` is the one of that
decision, and up to 15 seconds after it. The extra time is for a slow connection. The server reads
the kind, the operator, the time, and the revision of the stored decision in the transaction that
writes. A refusal is not undone: it asked for a confirmation, and an approval brings the recipe back.

## 6. Security and privacy

- `recipes:review` belongs to super admin and catalog editor. The API checks it on every route.
- The operator comes from the session. The contract has no field for a name.
- State, history, menu, and audit are written in one transaction as `app_operator` (NFR-005).
- Notes are text. They are stored as typed and drawn as text, never as markup.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The import and an operator write at the same time | Both lock the whole review (`LOCK TABLE recipe_reviews`), so one write runs at a time. `revision` refuses the one that read an old state |
| Two operators refuse the last two recipes of a diet | The same lock. The recipes that each diet keeps, the menu days, and the replacements are read and checked again inside the transaction that writes |
| The change stops the hosted catalog import | The import keeps its report and its refusals. The seed tests of 020 and 029 run unchanged |
| The backoffice loses the session on reload | Sign-in returns to the address asked for. The note being written is kept in the tab until it is saved |
| The plate lives in the member app | It moves to `@x-nurse/ui`, and both apps use the same file |
| The code needs D4 of 029, which is still in review | The branch starts from it, and the pull request is merged after 331 |

## 8. Decisions

[0060](../../decisions/0060-recipe-review-beside-the-catalog.md)

## 9. Rollout

The migration runs with the others. The hosted database is not touched until the owner turns the
refresh on (019/FR-011).

Going back means running the earlier code. It works beside the four tables, which stay with every
decision, edited preparation, and replacement, and the member catalog stays as it is. The migration
itself goes back only while no operator has decided or written anything. After that it stops and says
so, and dropping the tables takes a backup first.

# Plan 004: Data model canvas

- **Spec:** [spec.md](spec.md) (must be `Approved`)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-03

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 004 is Approved. |
| II. Spec is source of truth | Pass | Schemas copy specs 001, 002, and 003. Code disagreements are gaps. |
| III. Testable requirements | Pass | Each acceptance criterion has a test named in the tasks. |
| IV. Traceability | Pass | Tasks cite FR and AC ids. |
| V. Explicit uncertainty | Pass | Silent spec points stay gaps. No open question remains in the spec. |
| VI. Health data is sensitive | Pass | Schemas hold structure only. The utility has no customer store. |
| VII. Simplicity | Pass | JSON files, one Vite app, no new runtime dependency. |
| VIII. Decisions are recorded | Pass | [0003](../../decisions/0003-modelo-dados.md) and [0004](../../decisions/0004-visibilidade-canvas.md). |
| IX. Public artifacts stay neutral | Pass | Names and prose come from the x-nurse specs. A test rejects the confidential reference name. |

## 2. Approach

`schemas/entities/<id>.schema.json` is the only model the canvas reads. Each file is a JSON
Schema object with three annotations:

- `x-entity`: `id`, `source`, `area`, optional `immutable`, optional `generated`, optional `gaps`.
- `x-relations`: `{ name, target, cardinality, rule }`. Cardinality is `exactly-one`,
  `zero-or-one`, `one-or-more`, or `many`.
- `x-field` on every property, including nested properties: `obligation` (`required`,
  `optional`, `unspecified`, `conditional`), `persistence` (`stored` or `derived`), `rule`,
  and optional `unique`, `unit`, and `source`.

Derived properties set `readOnly` to true and are absent from `required`. Properties whose
obligation is `required` are listed in `required`. `additionalProperties` is false.

`apps/model` is a Vite app. `readSchemas` reads the directory on each call. A Connect-style
handler answers `GET /entities.json` with that result and `Cache-Control: no-store`. The dev
server and the preview server mount that handler. The page fetches `/entities.json` with
`cache: 'no-store'` on load and draws one card per entity and one curve per relationship.

Areas, from left to right: identity, catalog, inventory, protocol, progress, sharing,
affiliate, platform. Each column has the area name in a band above its cards, and the cards start below that band so the title and the cards do not overlap. Cards in a column stack with a gap, so they do not overlap either. A card uses a fixed width
and lists every field name on its own line, so its height follows those lines rather than the rule text. Each area is a tinted lane behind its cards. The toolbar groups the filter, zoom, and area jumps. Detail fields are rows. A selected curve shows its cardinality.
The selected entity's characteristics, gaps, and relations render in a detail panel outside
the scaled surface. The board opens at scale 1. Fit and zoom-out stop at 0.65. Dragging a
card applies a session-only offset. Reload drops the offset. An area control sets the pan so
that column starts near the left of the map. Unselected relationship lines stay quiet.
Dragging starts on the card itself, lifts that card, and is refused when the card would
cover another card or an area title. Panning starts on empty board. Area titles use the
area color. A card uses a grab cursor, and the dragged card is drawn above the others.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `schemas/entities/*.schema.json` | Catalog id set equals the mapping |
| FR-002 | `x-field` and JSON Schema keywords | Account e-mail; inventory derived flags |
| FR-003 | `x-entity.gaps` | Account gap text |
| FR-004 | `renderBoard` | Every title is in the markup |
| FR-005 | Survey names on the card; characteristics in the detail panel | E-mail name on the card; e-mail chips in the detail panel when Account is selected; nested reference names |
| FR-006 | `x-relations` and edge markup | Account–Group edge and cardinality |
| FR-007 | `readSchemas` and `writeEntityCatalog` | Second read sees a new field; `no-store` |
| FR-008 | `reduce` filter, pan, and zoom | Filter leaves one entity; zoom changes scale |
| FR-009 | `readSchemas` errors | Bad file plus a valid entity |
| FR-010 | Exclusion note in `renderBoard` | Markup contains the excluded terms |
| FR-011 | Opening scale 1, zoom floor 0.65, area jump, quiet edges | `board.ts` and `render.ts` |
| FR-012 | Drag on the card, refused overlap, pan on empty board | `board.ts` and `attach.ts` |
| FR-013 | Lanes, toolbar groups, detail rows, cardinality label | `render.ts` and `index.html` |
| NFR-001 | No record fixtures in schemas or the app | Review plus the schema text check |
| NFR-002 | Neutral wording | Test scans schema files and app source |
| NFR-003 | `apps/model/src` in the coverage include | Suite report |

## 4. Data model

No product table is added. The schema documents are the feature's data. Their entities are
the mapping in spec 004, section 6.

Areas used only for layout:

| Area | Entities |
| --- | --- |
| identity | account, profile, group, member, invitation, legal-acceptance, customer-session, device-registration, alert-preference, saved-calculation, feedback |
| catalog | product, public-product-guide, formula-component, news-item, catalog-draft, publication |
| inventory | supplier, inventory-item, reconstitution, order, order-item |
| protocol | protocol, protocol-substance, use, phase, dose-adjustment, scheduled-dose, usage-log-entry, routine-window, injection-group, injection-site, site-sequence |
| progress | weight-record, progress-photo, lab-result |
| sharing | notification, calendar-token, protocol-link |
| affiliate | affiliate, affiliate-click, commission, payout |
| platform | operator, audit-record, scheduled-run, exchange-rate, idempotency-key, reveal, deletion-request |

## 5. Interfaces and contracts

`GET /entities.json` returns:

```json
{
  "readAt": "ISO-8601",
  "entities": [],
  "errors": [{ "file": "bad.schema.json", "message": "..." }]
}
```

The response header `Cache-Control` is `no-store`. Other methods do not answer the catalog.

The page root is `#app`. Cards use `data-entity`. Field names use `data-field`. The detail
panel uses `data-detail` and is outside the scaled surface. Edges use `data-from`, `data-to`,
`data-cardinality`, and `data-quiet`. Area titles use `data-area-title`. Area jumps use
`data-jump`.

Run the utility with `pnpm --filter @x-nurse/model dev`.

## 6. Security and privacy

The handler reads only the schema directory. It does not open a database, a file bucket, or
an account store. Schema text must not contain example health values. The page sends
`noindex`.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A schema invents an attribute the spec does not state | Gaps hold the silence; the Account test forbids a sign-in secret field |
| The canvas shows a stale bundle of the schemas | The handler reads disk per request and forbids caching |
| A later spec adds an entity and the canvas hides it | The id-set test fails until the mapping and the file are updated together |

## 8. Decisions

[0003](../../decisions/0003-modelo-dados.md) and [0004](../../decisions/0004-visibilidade-canvas.md).

## 9. Rollout

None. The utility is local. Removing the app and the schema directory removes the feature.

# Plan 046: Lake console findings and rows by tab, source, and named actions

- **Spec:** [spec.md](spec.md) (Done)
- **Status:** Done
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-28

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 046 Approved by the owner before code |
| II. Spec is source of truth | Pass | This plan implements 046 only |
| III. Testable requirements | Pass | Every FR has Given/When/Then criteria |
| IV. Traceability | Pass | Tasks name FR/AC IDs |
| V. Explicit uncertainty | Pass | No open question remains |
| VI. Health data is sensitive | Pass | Catalog names already on the console; customer zone unread |
| VII. Simplicity | Pass | Same decide path; tabs from the kit; no second bulk engine |
| VIII. Decisions are recorded | Pass | Decision 0076 |
| IX. Public artifacts stay neutral | Pass | Opaque route keys; host only as console label |

## 2. Approach

Keep `GET /api/findings` and per-id decide. Add `kind`, `source`, `catalog_family`, and `locator` filters. Add `GET /api/findings/tabs` and `POST /api/findings/bulk`. Extract one decide function so bulk uses the same rules.

Keep `GET /api/rows` and `GET /api/confront`. Add `kind` and `source`. Enrich rows with locator, origin key, host, and pending sibling ids. Add `GET /api/rows/tabs`. Confrontation is a third tab in the React rows page.

React: `FindingsView` and `RowsView` use kit `Tabs`, one grid per open origin, named buttons, checkboxes, ConfirmDialog, bulk bar. Routes restore the tab. Panel drops the mixed pending table.

Playwright drives the real console against the real lake fixture.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Findings tabs Alimentos / Tradução | Playwright AC-001.1–2 |
| FR-002 | Origin sub-tabs; opaque `source`; list 400 without origin | Go + Playwright AC-002.1 AC-002.3–5 |
| FR-003 | Catalog-family sub-tabs | Playwright AC-003.1 |
| FR-004 | `fieldLabel`; one finding per row | Playwright AC-002.2 AC-004.1 |
| FR-005 | Row approve/reject; hide out-of-range | Playwright AC-005.1–3 |
| FR-006 | Bulk POST; mixed kind 400 | Go + Playwright AC-006.1–3 |
| FR-007 | Rows tabs full Portuguese table names / Confronto | Playwright AC-007.1–2 |
| FR-008 | Typed columns; origin filter; source required | Playwright AC-008.1–2 AC-008.3 |
| FR-009 | Sibling bulk via locator pending ids | Playwright AC-009.1–2 |
| FR-010 | Confront row actions | Playwright AC-010.1 |
| FR-011 | Panel named buttons | Playwright AC-011.1 |
| FR-012 | GET finding previous/next scoped; food page | Playwright AC-012.1 |
| FR-013 | URL restore; 045 session; export unchanged | Playwright AC-013.1–2 |

## 4. Data model

Unchanged lake files. Console DTOs add origin key (SHA-256 of the host, 16 hex chars; empty host is `none`), pending sibling ids on stored rows, food name on confrontation, and previous/next pending ids on a single finding GET.

## 5. Interfaces and contracts

- `GET /api/findings?kind=gi|language&source=&catalog_family=&locator=&state=&q=` pages 50. `kind=gi` without `source`, `food`, or `locator` is 400. `kind=language` without `catalog_family` is 400. Existing `food=` is the food page (every origin of that food).
- `GET /api/findings/tabs` → `{ foods: [{ key, label, pending, total }], language: [{ family, pending, total }] }`. Foods union crawl sources so a host with zero findings stays a tab.
- `POST /api/findings/bulk` form: `csrf`, `confirm=yes`, `action`, `reason`, repeated `ids`. Limit 50. Mixed kind 400. Empty reject reason 400. Response `{ done, refused: [{ id, code }], missing }`.
- `GET /api/findings/:id` includes `previous_id` and `next_id` in the same origin or catalog family.
- `GET /api/rows?kind=gi-table|cho-table&source=` includes `locator`, `source_key`, `source_host`, `pending_ids`. Missing `source` is 400.
- `GET /api/confront?source=` includes `source_food`, `food`, `source_key`, `finding_id`. Missing `source` is 400.
- `GET /api/rows/tabs` → `{ gi, cho, confront }` origin counts.
- Routes: `/findings/alimentos/:sourceKey`, `/findings/traducao/:catalogFamily`, `/linhas/gi/:sourceKey`, `/linhas/cho/:sourceKey`, `/linhas/confronto/:sourceKey`. `/findings/:id` stays a finding when the first segment is not `alimentos` or `traducao`.

## 6. Security and privacy

Loopback, CSRF, confirmation, owner operator of 045. Bulk is one process write. Name guard still runs per id. Hostnames are not route segments.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Blind bulk of 50 doubtful GI values | Confirm names N; per-id refuse; cap 50 |
| Mixed kind in one POST | Server 400; UI clears on tab change |
| Treating a compiled row as one field | Sibling findings only; Playwright AC-009 |
| Locator resolution over 50 findings | Refuse before POST |
| Host in the URL | Opaque key |
| Unscoped list GET | Server 400; client does not fetch until the route has a key |
| Playwright one host | Second public host in the fixture |
| Live UI newer than lake mux | Rebuild lake + embed in the same slice |
| `glycemic_index ?? carbohydrate` | Typed columns by kind |
| Checkbox on the finding page | Checkboxes only on lists |

## 8. Decisions

[0076](../../decisions/0076-lake-console-tabs-and-row-actions.md)

## 9. Rollout

Replace the running console binary on the owner Mac after tests pass. Do not merge until the other agent reviews and CI is green.

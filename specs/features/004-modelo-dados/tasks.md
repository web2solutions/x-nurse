# Tasks 004: Data model canvas

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-11

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Catalog test for the entity mapping, excluded terms, Account fields, inventory derived flags, the closed gaps of decision 0019, and no sign-in secret as a field | FR-001, FR-002, FR-003, AC-001.1, AC-002.1, AC-002.2, AC-003.1, NFR-002 | — | `apps/model/src/read-schemas.test.ts` |
| T-002 | Schema documents under `schemas/entities/` | FR-001, FR-002, FR-003 | T-001 | T-001 passes |
| T-003 | Reader that re-reads disk, reports a bad file, and marks the response `no-store` | FR-007, FR-009, AC-007.1, AC-007.2, AC-009.1 | T-002 | `read-schemas.test.ts` second-read and error cases |
| T-004 | Canvas markup for every entity, field characteristics, nested fields, edges, and exclusions | FR-004, FR-005, FR-006, FR-010, AC-004.1, AC-005.1, AC-005.2, AC-006.1, AC-010.1 | T-003 | `apps/model/src/render.test.ts` |
| T-005 | Filter, pan, and zoom | FR-008, AC-008.1 | T-004 | `apps/model/src/board.test.ts` |
| T-006 | Page loads the catalog on startup and draws the board | FR-007, NFR-001, NFR-003 | T-005 | `apps/model/src/main.test.ts` and the suite coverage report |
| T-007 | Survey cards list field names. The unscaled detail panel shows the selected entity's characteristics, gaps, and relations. Area titles sit above the cards. Quiet edges are on the map | FR-004, FR-005, FR-011, AC-004.2, AC-005.1, AC-005.3, AC-011.1 | T-006 | `apps/model/src/render.test.ts`, `apps/model/src/layout.test.ts` |
| T-008 | The board opens at scale 1. Fit and zoom-out stop at 0.65. An area jump pans that column to the left | FR-011, AC-011.1 | T-007 | `apps/model/src/layout.test.ts`, `apps/model/src/board.test.ts` |
| T-009 | Drag any point of a card. Refuse a landing that covers another card or an area title. Pan starts on empty board. The dragged card is marked and drawn above the others | FR-012, AC-012.1, AC-012.2 | T-008 | `apps/model/src/board.test.ts` |
| T-010 | Tinted lanes, one full line per field name, grouped toolbar, detail rows, and the cardinality on the selected curve | FR-005, FR-013, AC-005.4, AC-013.1 | T-009 | `apps/model/src/layout.test.ts`, `apps/model/src/render.test.ts` |
| T-011 | The catalog test asserts the pending ids: a pending id whose schema lands in the directory fails the test until it leaves the pending list | FR-001, AC-001.1 | T-001 | `apps/model/src/read-schemas.test.ts` fails when a schema file exists for a pending id |
| T-012 | Cards as field tables with short types, marks, relationship rows, and a legend; the wheel zooms the board around the pointer and scrolls the panel | FR-014, AC-014.1, AC-005.4 | T-010 | `apps/model/src/render.test.ts`, `apps/model/src/board.test.ts` |
| T-013 | Pending-decisions panel with no selection, and the gap-only toggle | FR-015, AC-015.1 | T-012 | `apps/model/src/render.test.ts`, `apps/model/src/board.test.ts` |
| T-014 | Outgoing and incoming relations in the detail panel, each selecting the other entity | FR-016, AC-016.1 | T-012 | `apps/model/src/render.test.ts`, `apps/model/src/board.test.ts` |
| T-015 | Secondary header text in a closed disclosure, local read time, counts on the area jumps | FR-017, AC-017.1, AC-010.1 | T-012 | `apps/model/src/render.test.ts` |
| T-016 | Collapsed cards with the hidden-rows bar and hover or focus expansion | FR-018, AC-018.1 | T-012 | `apps/model/src/render.test.ts` |
| T-017 | Pickable fields with every schema fact in the panel | FR-019, AC-019.1 | T-012 | `apps/model/src/render.test.ts`, `apps/model/src/board.test.ts` |
| T-018 | Opening an entity locks the focus on it | FR-020, AC-020.1 | T-014 | `apps/model/src/board.test.ts` |
| T-019 | Locked focus by domain or entity, three planes, trail with close and Esc, whole-board start, overview hover | FR-021, AC-021.1 | T-018 | `apps/model/src/board.test.ts`, `apps/model/src/render.test.ts`, `apps/model/src/layout.test.ts` |
| T-020 | Wider focused entity framed to fit, glide between views, wheel pan | FR-022, AC-022.1 | T-019 | `apps/model/src/board.test.ts` |
| T-021 | Fluid drag and drop, keyboard moves, reset | FR-023, AC-023.1 | T-020 | `apps/model/src/dnd.test.ts` |
| T-022 | Role of the selected domain, entity, and field | FR-024, AC-024.1 | T-019 | `apps/model/src/role.test.ts`, `apps/model/src/render.test.ts` |

## Progress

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
- [ ] T-011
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

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

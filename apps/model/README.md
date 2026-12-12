# @x-nurse/model

The data model canvas: an internal tool that renders every stored entity of the product on
a single board, so model decisions are made from the whole picture instead of from memory
(spec 004). It reads the JSON Schemas the team keeps under `schemas/entities/` and draws
them with fields, rules, and relationships. It is a development tool, not a product
surface — it has no backend and talks to no database.

## Stack

- Vite 8 + plain TypeScript, no UI framework; the board renders into `#app`
  (`src/main.ts`, `src/attach.ts`, `src/render.ts`).
- A small dev-server endpoint serves the schemas as `/entities.json`
  (`src/catalog-http.ts`), read from disk by `src/read-schemas.ts`.
- bun:test for the unit tests beside each module.

## Reading the board

- Each card is a table of the entity's fields: name, short type, and marks (● required, ○ optional, ? obligation not stated, ◐ conditional, U unique, ƒ derived). Rows in red with → are relationships, with the target, field, and cardinality. The legend sits under the area buttons.
- A card with more than seven rows shows six and a bar that counts the hidden ones. Hover it (or focus it from the keyboard) to see every row.
- The board opens on the whole model. Hover a card to magnify it and dim everything but its neighbours.
- Click a domain (its button or its column) or an entity to lock the focus on it. A domain is centred and the others fade to the back. An entity is shown large beside its domain column, which stays clickable behind it. The trail under the area buttons shows where you are; ✕ or Esc goes back one step, and **Tudo** returns to the whole board.
- Drag a card to rearrange the board; it shows where it cannot rest, Esc cancels, and the board moves along at the edge. With a card focused, the arrow keys move it (Shift farther). **Reorganizar** puts every card back.
- Selecting a domain, an entity, or a field explains its role in the model, worked out from the schemas.
- Click a field, on a card or in the panel, to see everything the schema says about it. A relationship row on a card, or an entity in the panel, moves the focus to that entity.
- With no entity selected, the side panel lists the **pending decisions**: every gap, grouped by entity, the entity with the most gaps first. Each group opens to show its gaps and a button to open the entity. **Só com lacunas** limits the board to those entities, and empty areas take no column.
- A selected entity shows its summary and source, its gaps, the relationships it points to and the ones that point to it (each one opens the other entity), and then every field with its rule.
- Over the board, the mouse wheel or a trackpad pinch zooms around the pointer; a sideways swipe or dragging the background pans. The wheel scrolls the panel as usual. Moving between views glides unless the system asks for reduced motion.
- **Sobre este canvas** holds the terms that are not entities and how the canvas reads the files.

## Run

```sh
bun run model                              # root shortcut
bun run --filter @x-nurse/model dev        # http://127.0.0.1:5175
bun run --filter @x-nurse/model preview    # serve the build on the same port
```

## Layout

```
src/
├── main.ts          # boot: loads /entities.json, validates it, binds the board
├── read-schemas.ts  # reads and validates schemas/entities/*.schema.json
├── catalog-http.ts  # dev-server endpoint that exposes the catalog as JSON
├── board.ts         # board model: areas, entities, relationships
├── layout.ts        # canvas layout
├── attach.ts        # DOM binding and interaction
├── render.ts        # HTML rendering (with escaping)
├── types.ts         # Catalog, EntitySchema, Area, Cardinality, Obligation, Persistence
└── *.test.ts        # bun:test unit tests
```

The schemas themselves live at the repository root:

```
schemas/entities/*.schema.json   # one JSON Schema per stored entity (~82 today)
```

## Workspace dependencies

None — the app is self-contained and reads only the schema files.

## Environment

None.

## Governing specs and decisions

- [spec 004 — Data model canvas](../../specs/features/004-modelo-dados/spec.md) — the
  primary spec (one JSON Schema per stored entity named by specs 001, 002, 003, 005, 006).
- Decisions [0003](../../specs/decisions/0003-modelo-dados.md) (schemas and canvas) and
  [0004](../../specs/decisions/0004-visibilidade-canvas.md) (canvas visibility).

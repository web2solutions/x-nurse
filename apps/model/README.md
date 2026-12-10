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
- vitest for the unit tests beside each module.

## Reading the board

- The board opens in a compact density. Each card shows the entity, a one-line summary, and its counts of fields, relationships, and gaps. **Mostrar campos** switches to the full density, which lists every field name.
- With no entity selected, the side panel lists the **pending decisions**: every gap, grouped by entity, the entity with the most gaps first. **Só com lacunas** limits the board to those entities, and empty areas take no column.
- A selected entity shows its gaps, then the relationships it points to and the ones that point to it. Each relationship opens the other entity, and the curves of that entity are highlighted. Its field rows come last.
- The terms that are not entities, and how the canvas reads the files, sit under **Sobre este canvas**.

## Run

```sh
pnpm model                              # root shortcut
pnpm --filter @x-nurse/model dev        # http://127.0.0.1:5175
pnpm --filter @x-nurse/model preview    # serve the build on the same port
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
└── *.test.ts        # vitest unit tests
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

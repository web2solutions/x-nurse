# 0003: Data model schemas and canvas

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** Eduardo Almeida
- **Related specs:** 004-modelo-dados

## Context

The team needs the product's stored entities in files they can edit, and a canvas that shows
those files exactly as they are on disk. Spec 004 forbids a second copy of the model inside
the utility and forbids new product behavior.

## Decision

- Each stored entity is one JSON Schema document, draft 2020-12, under `schemas/entities/`.
- Field rules that JSON Schema does not express (obligation when the spec is silent, derived
  versus stored, uniqueness scope, source spec, gaps, and relationships) use the `x-entity`,
  `x-relations`, and `x-field` annotations defined in the feature plan.
- The utility is a Vite application at `apps/model`. On every request for the catalog it reads
  the schema directory from disk and answers with `Cache-Control: no-store`.
- The board is HTML positioned on a pannable surface. No drawing library and no new runtime
  dependency is added.
- The chrome of the utility is Portuguese. Entity titles and rule text stay in the specs'
  English.

## Consequences

- Editing a schema file and reloading the utility is enough to see the change.
- A new entity appears on the next load once its file is in the directory.
- Annotations outside core JSON Schema are required for the canvas. A generic schema viewer
  will show the types and will not show gaps or cardinalities unless it reads those annotations.
- The board does not remember positions. Reload lays the entities out again from the files.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Generate the schemas from the domain TypeScript types | Those types cover only part of the specs and disagree with them in places the team must decide |
| Keep a handwritten diagram | It would go stale the moment a schema changed |
| Add a canvas library | The board needs pan, zoom, and cards. A library would be a new dependency for that alone |

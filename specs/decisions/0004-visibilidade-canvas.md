# 0004: Canvas survey and detail panel

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** Eduardo Almeida
- **Related specs:** 004-modelo-dados

## Context

The canvas from decision 0003 draws every field rule on the card and then scales the board to the
window width. On a laptop that scale is about 0.4, so the type is about 6px. The columns are also
taller than the window, and the viewport clips them. The team can see that the model is wide and
cannot read it.

## Decision

- A card on the map lists the entity title, source, a short description, every field name, and
  counts of relations and gaps. It does not print rule paragraphs.
- The selected entity's field characteristics, gaps, and relations render in a detail panel that
  is not inside the scaled surface.
- The board opens at scale 1. Fit and zoom-out stop at 0.65. The board scrolls. An area control
  pans that column to the left of the map.
- Relationship lines stay on the map. Lines whose entities are not selected stay quiet.
- Decision 0003 still holds for the schema files, the disk re-read, the Portuguese chrome, and
  the choice of a DOM board without a drawing library.

## Consequences

- The map can show every entity at a size the team can scan.
- Reading a rule takes one selection. The rule text is not repeated on every card.
- A zoom below 0.65 is no longer available. Seeing all eight columns at once may require scroll.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep full rule text on every card and only raise the zoom floor | The columns stay taller than the window, so most entities stay out of view |
| Fit every column into the window at any scale | That is the current board. The type becomes unreadable |

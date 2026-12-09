# 0015: Molecular viewer and data graphics

- **Status:** Accepted; implementation authorized by Eduardo Almeida on 2026-12-09
- **Date:** 2026-12-08
- **Deciders:** Eduardo Almeida
- **Related specs:** 006-seed-and-catalog-import, 009-interface-experience

## Context

The product guide needs the same functional floor as the existing molecular explorer:
interactive structure viewing, source selection, atom/bond/residue selection, measurement,
keyboard navigation, fullscreen, performance feedback, contextual details and accessible
fallbacks. The audited explorer uses Three.js/WebGL for the 3D viewport. The current board
used D3 as the primary molecule view, which made it look like a node diagram and could not
represent 3D coordinates.

## Decision

Use Three.js/WebGL for the molecular viewport only. It owns the canvas, cameras, raycaster,
orbit/pan controls, instanced rendering, source tabs, atom/bond/residue selection, measure,
hide-hydrogen, FPS, center, fullscreen, keyboard navigation and 2D/table fallback.

Use D3 for data graphics whose purpose is relationships or change over time: sequence and
residue maps, evidence and mechanism graphs, dose/cycle plots, timelines and combination
networks. Both layers consume the same published structure/data model and synchronize the
selected item and provenance. A product may show a clearly labeled calculated preview when
an identified SMILES/SDF source can be resolved, but that preview must never be described as
experimental coordinates. Published 3D remains a separate state while 2D, sequence and text
stay usable.

## Consequences

- The molecular explorer can match the required interaction floor without making D3 carry a
  3D responsibility.
- D3 remains valuable for explanatory graphics and accessible table alternatives.
- The API/catalog must publish structure sources, format, coordinates when available, atom
  and bond metadata, and descriptions. A calculated preview must include its generator/source
  and non-experimental status before enabling the preview tab.
- Production implementation stays behind an approved feature spec and real API/Postgres
  Playwright coverage; the current board is only a navigable reference.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| D3 as the molecule viewer | Strong for 2D data graphics, but not a 3D renderer or camera/raycaster layer |
| Three.js for every chart | Adds a 3D interaction burden to timelines, evidence and networks |
| Present a calculated DSIP preview as experimental | Violates provenance; preview source and non-experimental status must remain visible |

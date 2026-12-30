# 0084: One mixed scene opens the home page (extends 0026)

- **Status:** Accepted
- **Date:** 2026-12-30
- **Deciders:** Eduardo Almeida (owner)
- **Related specs:** 005-public-site, home editorial amendment (FR-050 to FR-055)

## Context

Decision 0026 allows Three.js in domain guides, lists, and item pages, and asks for an SVG drawing until the scene is
ready. The home page has no scene. The owner asked on 2026-12-30 for more illustration with life and a touch of WebGL.

## Decision

- The home page may open with one scene that joins food, compounds, and training. It is built in code from the shapes
  that already exist, with no model file and no new dependency.
- Its first picture is a still image rendered from that same scene, not an SVG drawing. The image is part of the site,
  comes from a script in the repository, and has at most 60 KB for each choice and appearance.
- The other rules of decision 0026 stay: hidden canvas, controls in HTML, free page scroll, and a lighter picture on a
  slow machine.

## Consequences

- A visitor without WebGL, or with reduced motion, sees the same picture as everybody.
- A change in the scene requires new stills. A test fails when they are out of date.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Three more cells in the hexagon map | Shows foods, but keeps line icons without life |
| Human body in the center | Its look was rejected (XNU-552), and its file has 2.7 MB |
| Video | Heavy, does not answer to the visitor, and is not built from the shapes of the product |

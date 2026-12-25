# Decision 0026: Illustrated 3D scenes for the public domains

- **Status:** Accepted
- **Date:** 2026-12-16
- **Decided by:** Eduardo Almeida (approved plan of 2026-12-16), recorded by Claude
- **Related:** spec 005 (FR-028 to FR-030), decision 0015, decision 0017, decision 0043 (amends the
  rule on downloaded models for the body of Controle de danos)

## Context

Decision 0015 limits Three.js to the molecular viewport. The owner asked for one illustrated,
interactive 3D guide per public domain, and for an identity of its own in every catalog list.

## Decision

- Three.js may also draw the opening scenes of the public domain guides, lists, and item pages.
  Charts and data graphics inside the pages stay with D3 and SVG, as decision 0015 states.
- Every scene is drawn in code from published data. No model, texture, or image is downloaded.
- Every scene has an SVG drawing in the server HTML. It is what the visitor sees first, and it stays
  when WebGL is missing, when the visitor asks for reduced motion or data saving, or when the
  graphics context is lost.
- The canvas is hidden from assistive technology. Buttons and links outside it hold every control
  and every value. The stage takes the keyboard focus: arrows choose and move the camera, Enter
  opens, Escape steps back.
- The wheel, a pinch, and the buttons zoom; a sideways wheel turns the scene. A scene never traps
  the scroll of the page: a vertical touch stays with the page, and so does the wheel once the
  scene is back at its opening view, at its closest view, or while the page is already moving.
- The cards of a list draw the published structures with the atoms and bonds of the molecular
  viewer. One shared renderer draws every card in view, because a browser keeps only about sixteen
  WebGL contexts.
- A scene that shows time shows only the share that remains, computed from the published half-life
  and labeled as computed. It never shows a dose. A slow machine gets the scene without shadows,
  and then at half the resolution.
- Each domain has one accent color, applied through the `--domain` CSS variable. The brand blue of
  decision 0017 stays the color of actions.

## Consequences

- The public pages gain a second Three.js consumer. It lives behind a separate package entry and a
  dynamic import, so pages without a scene do not load it.
- Each scene must be tested with and without WebGL.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Animated SVG only | The owner chose interactive 3D |
| Downloaded 3D models | Adds licences, weight, and a network dependency |
| A 3D library for React | Adds a dependency for what one small scene class covers |

# 0050: Nutrition dishes in 3D (extends 0026)

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Eduardo Almeida (owner)
- **Related specs:** 029-nutrition-experience (FR-004, FR-046, NFR-001)

## Context

Decision 0015 kept Three.js to the molecular viewport, and decision 0026 widened it to the
scenes of the public domains. The owner asked on 2026-12-25 for the same technology in the
nutrition area of the customer app.

## Decision

A dish is shown in 3D on the page of a diet, on the page of a recipe, in the diet game, and in
the dialogs that compose a meal. The scene lives in `packages/ui`, behind the entry
`@x-nurse/ui/plate`, and draws the foods from the same arrangement as the flat drawing. The
shapes are built in code, with no model file and no new dependency.

## Consequences

- Three.js loads on demand, when a plate comes near the screen. Lists and cards keep the drawing.
- The drawing stays in place of the scene with reduced motion, data saving, no WebGL, or a lost
  graphics context, so nothing depends on 3D to be understood.
- A page keeps at most two scenes, and a scene draws only while something moves.
- A scene is released when its plate is far from the screen, and starts again when it is near. The
  day, the plan, and the game that composes a meal use the same plate.
- Without a graphics card, or after six slow frames in a row, the scene drops its shadows, half its
  resolution, and every movement of its own, and draws one frame for each change.
- A new food drawing needs its 3D shape too. The types refuse one without the other.

## Amendment, 2026-12-26 (023/FR-002, XNU-445)

The public food list and the public food page use the same scene. The owner reviewed the drawings
one by one and asked for these rules, which hold for the site and for the customer app:

- A food looks like itself, prepared to be eaten. Offal, seafood, eggs, vegetables, nuts, and breads
  have shapes of their own, and two eggs never look the same.
- A drink stands in a glass or a cup, and a protein powder in a shaker. Neither lies on a plate.
- Protein, carbohydrate, and fat stand beside the food as columns, each with its name and amount.
- In focus the camera goes near the food, and its light is neutral, so the color is the food's.

A food without a shape of its own keeps the shape of its category.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Model files for each food | Licenses, downloads, and a file for each food |
| 3D on every card | A browser limits the number of graphics contexts |
| Only the flat drawing | The owner asked for the 3D of the public site |

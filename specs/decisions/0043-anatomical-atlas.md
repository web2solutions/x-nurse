# Decision 0043: Anatomical atlas from openly licensed models

- **Status:** Accepted
- **Date:** 2026-12-24
- **Decided by:** Eduardo Almeida (approved each download on 2026-12-24), recorded by Claude Code
- **Related:** spec 005 (FR-036, FR-037), decision 0026 (amended)

## Context

Decision 0026 draws every scene in code and downloads no model. A body drawn that way did not look
human. The owner asked for a realistic 3D body and for a focus on each system.

## Decision

- The harm-control scenes use an atlas built from two sources: BodyParts3D, © The Database Center
  for Life Science, CC BY 4.0, and Z-Anatomy, CC BY-SA 4.0. This is the one exception to "no model"
  in decision 0026.
- `tools/anatomy` simplifies, joins, and compresses the parts into one glTF file for each system.
  The site serves those files itself. A visitor's browser calls no other host for them.
- The files adapted from Z-Anatomy keep its licence, CC BY-SA 4.0. The credit, the licences, and the
  word "adapted" are in view with the scene. The licence covers the model files, not the code.
- Parts with a non-commercial licence are left out: the kidney (CC BY-NC 4.0) and the inner ear
  (CC BY-NC-SA) of Z-Anatomy. The kidneys come from BodyParts3D.
- The body is a model of muscles and bones, as in an anatomy class. On 2026-12-25 a person with skin
  from MakeHuman stood over the atlas for some hours. The owner reversed it on the same day: the body
  must look like a 3D anatomical model, and not like a real person. Its files and code are gone.
- The same command measures the point of every collateral on the atlas and writes it with the
  concepts of the Foundational Model of Anatomy into `seed/body-places.json` (023/FR-019).
- The thyroid and the spinal cord are drawn in code, because no source has them in usable form.

## Consequences

- A new part needs its licence checked before it enters the build.
- A changed model file must be shared under the same licence as its source.
- The size of each file has a cap in `atlas-figure.test.ts`.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Body drawn in code | The owner rejected its look twice |
| A person with skin (MakeHuman) | Tried on 2026-12-25. The owner wants an anatomical model |
| A paid model | Adds a cost and a licence that forbids serving the file |
| A model from a third-party host | Breaks the rule that the site calls no other host |

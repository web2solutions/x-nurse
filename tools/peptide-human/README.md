# Reviewed peptide human

This directory retains the reviewed V39 rendering source for 005/FR-057 (XNU-552).
The owner provisionally approved the human and local product integration on 2026-12-31.
The wider body-effect association amendment is authorized for implementation and remains
unfinished. The owner explicitly authorized a PR to `dev` on 2026-12-31. Historical
artifacts remain local only, indexed through the absolute Mac paths recorded in XNU-552.
The owner clarified that the active GLB, textures and generated renderer also stay local.
This source-only PR remains a draft: a fresh remote checkout cannot run the hero without
those resources, and local browser receipts do not satisfy the provider merge gate.

Run `rtk proxy bun tools/peptide-human/build.mjs` from the repository root after changing
the source. Next development mode reloads product controls directly; rebuilding the static
renderer requires reloading its embedded document. The canonical asset files are served
from `apps/site/public/peptide-human/v39`. They contain no runtime CDN dependency.

`source` preserves the native visual modules, with module extensions normalized for the
build. The viewer bridge replaces the diagnostic page UI with validated same-origin product
commands. Do not copy only the GLB: the correction runtime, exact normal coefficients,
photographic materials, facial projection and curved hair are all required.

The original approved build is `c809ee1b99f0ef075212327b9b21d543683681e1420d954c6e1cfed61df9eb8c`;
the GLB SHA-256 is `af614f94e53b51f00b70a6e491acc3931b08043bb9ade0c6c307586f3cfb60ff`.
`approved-source.json` records these and the original module hashes. The external local
checkpoint `human-v39-provisional-approved.tar.gz` also preserves the correction generators,
visual evidence and review report. Its SHA-256 is
`29f74708ddfec0352076e0eb13c782b097575295d0a8f07a0cdfbb76de0707d3`.

The character combines the owner's generated material, MakeHuman-derived anatomical
reference and photographic skin from the already attributed atlas. Retain the product's
MakeHuman/Mindfront/BodyParts3D credits. The facial texture is generated material, with
its prompt and original output recorded in `source/facial-reference-generation.md`.
Three.js is bundled from the pinned project dependency; its MIT license is distributed
beside the renderer. No new Meshy job or credits were used for this integration.

Future refinement must use a new immutable asset version and repeat the relevant crossed
visual review. Do not overwrite the approved source or describe provisional acceptance as
clinical validation or completion of the wider transformation amendment.

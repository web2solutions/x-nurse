# 0090: Preserve the reviewed peptide human renderer

- **Status:** Accepted for implementation
- **Date:** 2026-12-31
- **Scope:** 005/FR-057, XNU-552

## Context

The owner provisionally approved the V39 human after a crossed visual review. Its GLB retains
the source animation: composition-aware arm contact, hand correction, exact surface normals,
facial projection and curved hair also require the reviewed runtime. Copying the GLB alone
would reintroduce rejected defects. The renderer currently binds document-level controls.

## Decision

Keep the reviewed rendering code and build it against the project's pinned Three.js into
local static assets. Embed its canvas document inside the real peptide hero, with a typed
React component owning localized product controls. Validate message origin, source and
bounded command values. Do not expose the diagnostic UI, arbitrary selectors or evaluation.
Only the visible responsive hero mounts the renderer. The published API-backed content and
existing internal-system view retain their current ownership.

## Consequences

The exact character and correction stack remain reproducible without remote runtime code.
The isolated document adds a renderer boundary; mitigate it with explicit readiness/failure,
retry, keyboard controls and visibility suspension. The source and generated bundle are
recorded with hashes and provenance. The owner requires every generated artifact to remain
on the Mac, including the active runtime resources. Sources are reviewable in a draft PR;
runtime resources remain outside Git. A fresh checkout cannot execute this hero until an
owner-authorized delivery route exists, so this PR cannot merge or deploy. A future native
scene refactor must first reproduce the
same crossed visual evidence; it is not part of this immediate integration.

This slice does not assign drug outcomes to body sliders. The wider evidence-backed timeline
amendment remains in implementation. The owner explicitly authorized a PR to dev on
2026-12-31; historical artifacts stay local only at the paths recorded in Linear XNU-552.

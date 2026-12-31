# Hand camera correction and local visual audit

**Scope:** XNU-552, 005/FR-057, 005/AC-057.2, 005/T-075. The owner requested this
repair on 2026-12-31, including both hands, all five poses, their transitions and saved
local-browser evidence. No pull request is authorized at this checkpoint.

## Cause and correction

The optional hand inspector disabled frustum culling for the animated hand mesh. In the
normal product, its constructor returned before that safeguard because the inspection
fieldset was absent. The renderer therefore used a bounding sphere from an earlier pose:
the requested hand existed, but could be discarded when the camera approached a lowered
or clasped hand. The camera then showed the shorts or abdomen behind it.

`tools/peptide-human/source/hand-camera.mjs` now owns this safeguard in normal loading.
It caches samples of the referenced, skinned surface for each hand, includes a padding
margin, fits its bounds in camera space and follows the corrected pose/composition during
movement. The stage preserves manual orbit and zoom. The normal renderer records whether
the hand mesh was actually submitted in that frame, together with the projected bounds;
a selected camera name alone is not acceptance evidence.

The character mesh, photographic materials, skeletal clip and anatomical corrections are
unchanged. The provisional V39 archive remains immutable. The repaired product renderer is
`a1facbd2c4cf604c8d89c552e63e155b6a42cf996dc642aca8f99d9a3d8d1c80`.

## Automated proof

- The new real screen/API/PostgreSQL regression first failed on the normal product:
  the left hand in rest reported `data-hand-drawn="false"` after the camera settled.
  That RED run took 40.4 seconds. Earlier failing originals remain preserved in pass 006
  of the human reference; subsequent test runs replaced the runner's temporary trace.
- After the repair, the complete `e2e/peptide-human.spec.ts` passed **4 tests in 1.6m**
  in visible Chromium, using isolated PostgreSQL `xnurse_e2e_1600`. It retains the
  publication/read proof, retry, per-compound timeline, reduced motion and viewport cases.
- The camera regression checks the rendered pose and selected side before requiring an
  actual hand draw and fitted bounds for both sides in all five poses. It also checks
  movement on each side. After the test's sequential-loop style adjustment, the focused
  case passed again: **1 test in 49.2 seconds**.
- Site TypeScript, focused ESLint and whitespace checks pass. These are local checks;
  no provider verification, push or pull request is claimed.

## Live visual audit

The actual hot-reload product at <http://127.0.0.1:3100/pt/peptides?frente=water> was
operated through the in-app browser, using a real neutral catalog record. Its embedded
build was checked against the repaired renderer before capture. Both hands were inspected
in rest, double biceps, side chest, back and classic pose. The previously absent hands
now render and remain framed. Zoom out/in was checked, and no error/warning entries were
returned by the browser log.

There are **46 original JPEG captures**, each with a SHA-256 and exact rendered state.
They include the ten held hand views, transition samples, paused returns and restored zoom.
All originals were inspected directly or through six saved contact sheets, and their
hashes were verified. The left timed cycle returned to its starting pose time in
**38.187 seconds**; the right in **38.180 seconds**. Each final cycle samples eleven
milestones, including the wrap and return to the starting pose time. An earlier left
diagnostic pass ends at the beginning of rest after 37.265 seconds and is retained
separately. These are timed live sequences with sampled screenshots, not continuous
videos, inspection of every rendered frame or FPS benchmarks.

- [Local audit gallery](http://127.0.0.1:8938/)
- [Transition samples](http://127.0.0.1:8938/?motion=1)
- [Exact states and hashes](http://127.0.0.1:8938/manifest.json)
- Artifact directory:
  `/Users/eduardoalmeida/.codex/visualizations/2026/12/31/01a2cc77-a2d1-7640-bba8-f1d3804a4656/hand-camera-audit`.

## Acceptance boundary and retained refinement

The hand-camera disappearance/framing regression is locally corrected. T-075's broader
integration/owner review and T-079/T-094 remain open. A wrist material band, angular fist
silhouettes and inter-hand occlusion at the clasp are visible in the retained character.
The mitigation remains the existing bilateral palmar/oblique contact, material and anatomy
refinement under T-079/T-094; a camera repair does not approve those character properties.
No additional Meshy generation, upload or credits were needed. No shared database record
was changed by the visual audit, and no pull request, commit or deployment was performed.

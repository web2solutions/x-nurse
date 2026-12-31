# Local human reference and visual critique

The owner requested visual test records for later character refinement. V39 remains the
provisionally accepted character. This reference preserves successful states, failed states
and the specific observations that must guide the next refinement. XNU-552 remains In Progress;
T-078/T-079/T-094 are not complete. The owner subsequently authorized a pull request to
`dev` on 2026-12-31, without merge or deployment. All generated artifacts, including the
active GLB, textures and compiled renderer, remain local only. The PR stays in draft with
sources and references; missing remote assets block fresh-checkout hero CI and merging.

The shared local entry point is
`/Users/eduardoalmeida/apps/XpertMinds/local-artifacts/xnu-552-peptide-hero/README.md`.
It links both sessions and the source worktree without moving the originals. Its inventory
records every retained file, original path and readable permissions; authored/source files
also have SHA-256 hashes. Linear XNU-552 records these paths for other agents on this Mac.

## Reopen the product and reference

The later [hand-camera correction and audit](hand-camera-audit.md) fixes the disappearance
recorded below. Its local gallery is <http://127.0.0.1:8938/>. The earlier failed originals
remain comparison evidence; their annotations are not rewritten into successful results.

- Product with hot reload: <http://127.0.0.1:3100/pt/peptides>.
- Local reference gallery: <http://127.0.0.1:8937/>.
- Artifact directory:
  `/Users/eduardoalmeida/.codex/visualizations/2026/12/29/01a2c30b-b3bf-72e1-b5d1-34a3e7312d60/mesh-work/product-timelines-review`.
- The gallery server is the adjacent `reference-gallery.mjs`, run with Bun. It serves the
  saved local files and performs no generation, upload or remote mutation.
- Every original capture has a JSON sidecar: renderer build, asset identity, exact compound,
  effect channel, authored position, actual rendered values, pose, camera, viewport and
  reduced-motion preference. `visual-read-log.json` records which images were actually read.

## Coverage and retained versions

The live local catalog contains 101 records. The authored data currently covers 21 exact
compounds/combinations and 34 channels: 14 appearance channels and 20 explanatory mechanism
channels. Three diluents are neutral. Another 77 records await individual source appraisal;
the default is to preserve their published reading and neutral character rather than invent
an association. This is an explicit continuation scope on XNU-552/T-078, not full-catalog completion.

The first review build was
`1e897fba5b93b17ef0c3f5f04ce1f23a61c444dbccaba971a30b2f4e1cf97c26`.
It produced the initial pose recording, the 279-capture crossed matrix and the 39-capture
face/hair/aging reference. The pose recording retains a full cycle with advancement and
reversal; its 77 sampled frames are separately indexed at two frames per second. This is
sampled visual inspection, not a claim that every encoded video frame was read.

The corrected review build is
`a0e8794177fd47dbd8c3c8142faa6d279c6da730ac2a3d2424f1c4daab667d49`.
It invalidates still rendering when mechanism values change and exposes the existing fitted
left/right hand cameras. It does not replace the reviewed face, hair, mesh or anatomical
correction runtime. The original GLB remains
`af614f94e53b51f00b70a6e491acc3931b08043bb9ade0c6c307586f3cfb60ff`.

The immutable provisionally accepted V39 archive remains
`mesh-work/checkpoints/human-v39-provisional-approved.tar.gz`, SHA-256
`29f74708ddfec0352076e0eb13c782b097575295d0a8f07a0cdfbb76de0707d3`.

The interrupted corrected pass now contains 124 inspected captures in 21 reference sheets:
20 mechanism channels, both requested hand views in five held poses, and four viewport
boundaries. The continuation inspected every sheet and the original failed hand views;
the earlier pass read logs remain preserved. Across the retained passes there are 452
screenshots and 77 decoded motion samples. Reading a failed state records the failure;
it does not approve that state. The local in-app browser independently reproduced the
resting left-hand camera failure on the real product with hot reload.

## Findings and required mitigation

| Finding visible in the reference | Required next refinement or implemented mitigation |
| --- | --- |
| Higher-fat torso and legs retain muscular relief; the abdomen can still read as muscle under added volume | Refine regional subcutaneous distribution and suppress inappropriate muscular normal detail, including flank, chest, upper arm, thigh and knee. Preserve one height and one identity; compare front, profile and back at several intermediate states. This remains open under T-079/T-094. |
| Intermediate hair coverage becomes close to restored coverage too early | Calibrate follicle activation, short regrowth, temporal recession and crown density separately; compare equal-camera 0/25/50/75/100% presentation stages. Do not change the restored hairstyle without visual comparison against the provisional baseline. |
| Hair has fine lines in close-up but a compact silhouette and excessively regular side/back edge | Refine strand width, root variation, short peripheral fibers, parting and lighting response while keeping the existing scalp fit. Validate distance levels and movement together; do not accept a result solely from a frontal portrait. |
| Face, ears and neck differ in microtexture; neck and shoulder transitions can appear rigid | Harmonize material response and texture scale, then review the same head in front, profile and three-quarter views across all poses. Retain the reviewed identity. |
| Shoulder and axillary relief remains rigid, particularly at rest | Refine joint-volume and soft-tissue corrections against the actual animated mesh. Retake upper-arm, forearm, wrist and hand views before final anatomical acceptance. |
| Initial upper-body zoom cropped raised fingers | Preserve the failed framing and use the fitted hand cameras for the follow-up. A cropped image cannot approve finger or wrist anatomy. |
| The follow-up hand cameras also fail: captures 0111/0112 show shorts in rest, 0115/0116 show the abdomen in side chest, and 0120 misses the lowered right hand in the classic pose | T-075 must fit each camera to the actual corrected hand surface and account for torso occlusion. Add a failing real-product camera regression before the fix; repeat both hands in all five poses and the connecting movement. These images remain failed camera evidence, not hand acceptance. |
| Dorsal fist views 0113/0114/0117/0118/0119 show a wrist material band and angular silhouettes; palm and thumb contact are not exposed | T-079/T-094 retain wrist material continuity, finger geometry and bilateral palmar/oblique contact inspection as required refinement. Dorsal framing alone cannot establish a correct grasp. |
| Adult-to-mature skin and local skin-effect differences are subtle, especially outside the forehead | Review mapped lines, eyelids, perioral detail, neck, hands and exposed-body skin as one person. Preserve the age reference during a local peptide effect; retain this as an open visual criterion rather than claiming complete aging realism. |
| Visceral transition is barely perceptible even in the local detail | Calibrate the abdominal morph contribution and framing without presenting it as generalized weight loss. Keep the source population and observation times associated with the exact compound. |
| Still mechanism frames did not update after the timeline changed | Fixed: the still-render signature now includes authored channel identity and amount. The real API/PostgreSQL browser test checks the rendered state and actual canvas image before changing focus. Original failing frames are retained; affected channels are re-recorded separately. |
| The functional overlays are schematic and several share generic pathway geometry | Preserve their explanatory role and improve feature-specific staged geometry in a later visual pass. Do not substitute an invented organ or a physical body morph for a functional outcome. |
| Pose bridges show stiff wrist preparation and foot placement in sampled frames | Retain the continuous recording and inspect these intervals at original resolution during animation refinement. Compare both hands and both legs at the neighboring held poses; do not discard the intermediate failures. |

The initial normal-motion hair reversal produced a screenshot that appeared restored while
metadata reported low coverage. It is preserved as a discrepancy requiring an explicit repeat
with both motion preferences; metadata alone cannot close that visual finding.

## Verification and limits

- Contract/playback tests: 7 passed, 22 assertions.
- Real screen/API/PostgreSQL Playwright: 3 passed (1.3m), local Chromium with a visible
  browser and an isolated database. Checks include per-channel timing, forward/reverse,
  rendered mechanism updates, fitted hand views, preserving pose and iframe between compounds,
  neutral reset, reduced motion, retry and viewport bounds.
- The headless software-WebGL run exceeded its earlier whole-test time budget during the
  multi-viewport case. It is retained as a failed run, not reported as green or as a product
  performance measurement. The viewport test now allows shader recompilation time; the
  visible-browser proof above passed. CI/provider verification remains a later merge gate.
- Viewport assertions cover 1440×1000, 1280×800, 390×844 and 568×320. The hero stays inside
  the viewport; the control column scrolls internally.
- Recordings and capture workloads are reference evidence, not FPS benchmarks. Make a
  separate reproducible performance run before claiming a new frame-rate result.
- This work consumes no new Meshy credits and uploads no character material.

Continuation on 2026-12-31: product HTTP and real API/PostgreSQL health checks passed;
the gallery was restarted and all corrected-pass sheets regenerated from the completed
manifest. Live browser inspection covered rest, a failed left-hand view, camera reset,
the composition endpoint and the held double-biceps pose. No browser errors or warnings
were reported in that inspection. This continuation changed reference records only;
the earlier three passing E2E tests were not rerun or represented as new verification.
The current live screenshot is saved at
`/Users/eduardoalmeida/.codex/visualizations/2026/12/31/01a2cc77-a2d1-7640-bba8-f1d3804a4656/hero-local-audit.jpg`.

## Retake procedure

Keep the original captures immutable. Record a new pass for a new renderer build. Load the
real product and verify its embedded build before capture; wait for the actually rendered
state, not only the selected slider. Cross beginning, intermediate, endpoint and reverse
states with all five held poses. Preserve a continuous pose cycle for bridges. Use fitted
face and both-hand cameras for anatomy and materials, repeat normal/reduced motion, and
record both responsive boundaries. Link each new finding to its capture and mitigation on
XNU-552 before marking any visual criterion complete.

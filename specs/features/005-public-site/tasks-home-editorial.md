# Tasks 005: home page editorial and living hero

- **Spec:** [amendment-home-editorial.md](amendment-home-editorial.md)
- **Plan:** [plan-home-editorial.md](plan-home-editorial.md)
- **Last updated:** 2026-12-30

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-080 | Owner approves the amendment and decision 0085 | all | — | Status `Approved` |
| T-081 | Failing e2e for the opening, the map, no script, reduced motion, and 390 px | AC-050.1, AC-050.2, AC-052.1, AC-052.2, AC-055.1 to AC-055.3 | T-080 | Fails on the current page |
| T-082 | `HomeBench`: labeled records from published data, with a fallback | FR-051, AC-051.1 to AC-051.3 | T-080 | Unit and e2e |
| T-083 | `BenchScene` and its new shapes in `packages/ui` | FR-051, NFR-016 | T-080 | Scene tests with and without WebGL |
| T-084 | Script that renders the stills, in two appearances and three choices | FR-055, NFR-015 | T-083 | Stills match their inputs |
| T-085 | `HomeOpening` and `CatalogShelf` in place of the hexagon map, in two languages | FR-050, FR-052, FR-055 | T-081 to T-084 | T-081 passes; axe has no violation |
| T-086 | Exercises and programs in the search | FR-054 | T-080 | AC-054.1 |
| T-087 | First pull request to `dev` | FR-050 to FR-052, FR-054, FR-055 | T-085, T-086 | Green CI |
| T-088 | Failing e2e for order, links, plate, and muscle | AC-053.1 to AC-053.3, NFR-017 | T-087 | Fails before T-089 |
| T-089 | Blocks eat, take, and train | FR-053 | T-088 | AC-053.2, AC-053.3 |
| T-090 | Blocks the day, tools, questions, and sign-up; removal of the replaced components | FR-053 | T-089 | AC-053.1, NFR-017 |
| T-091 | Measures on the production build | NFR-015, NFR-016 | T-090 | Trace and size report |
| T-092 | Second pull request to `dev`; spec, index, and this file agree | FR-053 | T-091 | Green CI |

## Progress

- [x] T-080
- [x] T-081
- [x] T-082
- [x] T-083
- [x] T-084
- [x] T-085
- [x] T-086
- [x] T-087
- [x] T-088
- [x] T-089
- [x] T-090
- [x] T-091
- [x] T-092

## Evidence of 2026-12-30

- The owner asked for the whole page at once, in hot reload, and reviews it before any pull
  request. T-087 and T-092 become one pull request, opened after that approval, which came the same day.
- T-081 and T-088: the specs were written before the page and first ran after it, so the failure was
  proved later, on the same day. The specs of this branch ran against the home page of `03f29804`,
  the commit before the change, with the real API and Postgres. Each criterion failed for the
  reason that the table shows. On this branch they pass in the CI.

  | Criterion | What the old page gave |
  | --- | --- |
  | AC-050.1 | The `h1` is "Compostos, treino e nutrição. Um só coach." |
  | AC-050.2 | The sentence has no control "toma" (0 in place of 1) |
  | AC-052.1 | The first catalog of the map is `peptide`, in place of `food` |
  | AC-052.2 | With a supplement and an exercise published, the map has 1 catalog in place of 2, and no groups |
  | AC-053.1 | The blocks `eat`, `take`, `train`, `day`, `tools`, and `start` are absent |
  | AC-053.2 | There is no plate with totals |
  | AC-053.3 | There is no body and no list by muscle |
  | AC-055.1 | There is no scene, and no still picture of a choice |
  | AC-055.2 | The HTML has no "Alimentos" with its count in the map |
  | AC-055.3 | There is no plate in the first screen of a phone |
  | NFR-017 | The page is 6,571 px tall, with a limit of 5,200 |

  AC-051.1, AC-051.2, and AC-054.1 failed there too. NFR-015 passed, because the old page asks for no
  3D program so early: it guards the new page and proves no change. AC-050.2, AC-052.1, and
  NFR-017 share a test with another criterion that fails first, or wait without a reason, so a
  separate check of one line each gave their result.
- AC-052.2 had no test for the groups that keep their place. `e2e/empty-catalog/empty-catalog.spec.ts`
  has one now. It fails on the old page and passes on this branch.
- `e2e/home-editorial.spec.ts` and the specs that touch the home page pass on the production build
  of the site, the real API, and local Postgres.
- T-091: the page is 5,108 px at 1280 px wide with the complete seed. The 3D program is about
  178 KB compressed (the two three.js files and the scene), and none of it is in the first load.
  One graphics context was open at each stop of the page. No phone and no slow machine was measured.
- A slow picture alone does not drop the scene: the scene weighs one picture on the graphics card
  first, because a browser in the background also delivers pictures late.
- After the public launch, the training lists hide what no operator confirmed (007/FR-009). The
  body shows only confirmed muscles. When there is none, the block lists the exercises and the
  programs as links, so it stays on the page.

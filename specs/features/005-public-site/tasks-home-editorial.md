# Tasks 005: home page editorial and living hero

- **Spec:** [amendment-home-editorial.md](amendment-home-editorial.md)
- **Plan:** [plan-home-editorial.md](plan-home-editorial.md)
- **Last updated:** 2026-12-30

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-080 | Owner approves the amendment and decision 0084 | all | — | Status `Approved` |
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

- [ ] T-080
- [ ] T-081
- [ ] T-082
- [ ] T-083
- [ ] T-084
- [ ] T-085
- [ ] T-086
- [ ] T-087
- [ ] T-088
- [ ] T-089
- [ ] T-090
- [ ] T-091
- [ ] T-092

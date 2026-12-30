# Plan 005: home page editorial and living hero

- **Spec:** [amendment-home-editorial.md](amendment-home-editorial.md) (must be `Approved`)
- **Status:** Draft
- **Author:** Claude Code
- **Last updated:** 2026-12-30

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pending | No product code before the owner approves the amendment |
| II, III, IV | Pass | Each criterion has a task and a test |
| V. Explicit uncertainty | Pass | Defaults in section 7 of the amendment |
| VI. Health data is sensitive | Pass | Published records only; no dose; the plate stores nothing |
| VII. Simplicity | Pass | Reuses the shapes, the plate, and the body of `packages/ui`; no new dependency |
| VIII. Decisions are recorded | Pass | Decision 0084 |
| IX. Neutral artifacts | Pass | |

## 2. Approach

The server sends the whole opening: sentence, search, picture, and map. The picture is a still of the same scene. After
the first paint, when the scene is in view and the visitor accepts motion, a dynamic import replaces the still with the
live scene, in the same pose. This keeps one look with and without WebGL.

**Scene.** A new `BenchScene` in `packages/ui`, behind the entry `@x-nurse/ui/bench`. It has three groups on one floor.
The chosen group is in front; the others go to the back, dimmed by fog. The shapes already exist: `foodPiece` and
`vesselPiece` for food, `PropFigure` and `domainFigure` for compounds. New in code: barbell, dumbbell, kettlebell, and
blister. The prototype proves the composition and the camera.

**Life.** Each choice has its own movement: food falls onto the plate, the chain of the peptide comes in, and the plates
slide onto the bar. The scene follows the pointer a little and turns by drag. It stops when nothing changes.

**Data.** `HomeDomains` already reads the nine catalogs. A new `HomeBench` picks the labeled records from published data,
with a fallback in the same catalog. No value is written in a component.

**Page.** Each block of FR-053 is one component that replaces the current ones:

| Block | Reuses | Replaces |
| --- | --- | --- |
| Opening | `SiteSearch`, `LiveCounts`, `AccountOffer` | hexagon `CatalogMap` |
| Eat | plate of `@x-nurse/ui/plate`, food reads | food card of `OpenPages` |
| Take | `HomeShowcase`, `SheetAnatomy` facts | `CompoundShowcase` and `GoalFinder`, 1,890 px together |
| Train | body scene, muscle groups of the exercise catalog | exercise and program cards |
| The day | `RoleScene` art, app links | `AppSuites`, 2,619 px, now one line of the day with a compact index |
| Tools, questions, sign-up | `OpenPages` art, `Faq`, `SignUpCall` | |

## 3. Requirement coverage

| Requirement | Design element | Test strategy |
| --- | --- | --- |
| FR-050, FR-055 | `HomeOpening`, `BenchStage` | e2e by pointer and keyboard; reduced motion; no script |
| FR-051 | `BenchScene`, `HomeBench` | unit for the choice of records; e2e with a changed and an archived food |
| FR-052 | `CatalogShelf` | e2e at 1280×800 and 390 px; empty catalog suite |
| FR-053 | block components | e2e for order, links before and after, plate, and muscle |
| FR-054 | search index | unit; e2e that searches an exercise |
| NFR-015 to NFR-017 | dynamic import, still | e2e on the production build; bundle size check |

## 4. Data model

No change and no migration.

## 5. Interfaces and contracts

No new API route. `/busca.json` gains the kinds `exercise` and `program`.

## 6. Security and privacy

No visitor data. The content security policy stays as it is: no new origin, no inline script.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Three.js slows a phone. | Import after the first paint and only in view; half resolution without shadows after slow frames, as decision 0026 states; still with data saving. |
| The still and the live scene differ. | A script renders the still from the same scene, and a test compares its hash of inputs. |
| The home page is `force-dynamic` in its source. | The existing generation of 039 stays the way it is served; the no-script test runs on the generated file. |
| Tests of the former hero break. | `public-home`, `hero-glance`, `public-design-wave`, and `public-site-session` change in the same pull request, one row for one row in `browser-baseline.txt`. |
| A link gets lost in the new order. | A test compares the links before and after (AC-053.1). |
| Conflict with XNU-552 in this spec. | Separate files, and numbers that do not overlap. |

## 8. Decisions

[Decision 0084](../../decisions/0084-home-scene.md).

## 9. Rollout

Two pull requests to `dev`: the opening with the map and the search, then the blocks. Each one leaves a complete page.
Production waits for the owner's order. Rollback is a revert; there is no data to undo.

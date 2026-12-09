# Plan 009: Interactive published product guide

- **Spec:** [spec.md](spec.md), [approved explorer amendment](amendment-molecular-explorer.md)
- **Status:** Approved for implementation, owner instruction 2026-12-09
- **Author:** Codex
- **Last updated:** 2026-12-09
- **Linear:** XNU-52, coordinated in XNU-139; identity slice XNU-45

## 1. Constitution check

I–V: use the approved 005 baseline and 009, with explicit observable explorer acceptance.
VI: published scientific information only, no personal records or prescribed input.
VII–VIII: one shared molecular controller; ADR0015 and ADR0017 govern graphics and identity.
IX: public copy names no commercial reference. X–XII: existing Linear ownership, classes
outside React, meaningful local tests and real screen/API/Postgres end-to-end proof.

## 2. Approach

Replace the product page's generic art and long prose with one molecular workspace and
purposeful guide widgets. The header summarizes identity; one contextual overview keeps
the full description. All populated guide families have one owning region. Native details,
selectable steps, searchable questions and structured tables keep complete content available
without a wall of text. Important safety stays visible. No fabricated timelines or metrics.

Three.js renders source SDF atoms/bonds. Orbit controls, selection, measurement and visual
layers operate on the actual model, independently of original-coordinate distances. D3
scales power sequence and actual structured-value graphics, with HTML alternatives.
Interactive graphics stay in client islands; initial facts and content remain server rendered.

## 3. Requirement coverage

| Requirement | Design | Verification |
| --- | --- | --- |
| 005/FR-003–006, 025; 009/FR-004, 012 | Existing facts/evidence/citations/actions plus complete available guide sections | Real published and sparse product navigation, visibility, inventory URL and references |
| 009/FR-008–010 | Honest unavailable states, safe text, local calculator, full contextual detail | Invalid data, markup, independent calculator and network assertions |
| 009/FR-013–018 | Shared molecular structure parser/controller/explorer, sequence and tables | Parser rejection/calibrated-distance tests plus actual browser controls and accessible alternatives |
| 009/NFR-001–005 | Wrapping controls, loaded fonts, reduced motion, no public storage | 390/1024/1440 screenshots, keyboard, overflow, real-stack tests and CI |

## 4. Data model

No new importer or persisted personal state. Reuse the existing exporter's quoted guide
shape: scalars, bilingual texts, reconstitution rows, syringe example, protocol tiers and
blend links. Import and consistency remain their current owner's responsibility. The API
bridge exposes only the existing published row under its current RLS and validates the
optional shape. Old and sparse records remain compatible. Scientific coordinates remain
immutable in the parser; render transforms never change measurements.

The local calculator may initialize vial mass from a single explicitly published mg
presentation. An ambiguous or absent presentation keeps the existing independent example.
Cited doses and protocol tiers never initialize the dose input. The real browser test uses
a published 5 mg presentation and a cited 777 mcg dose to prove mass binding and dose
independence (250 mcg remains the calculator example).

## 5. Interfaces and contracts

App-owned ProductPage fetches published API records and builds localized view data. Shared
widgets in packages/ui/src/components/UI accept display data, never fetch private sources.
The default locale uses existing PT route behavior. Metadata and existing route IDs remain.
No raw JSON, SDF, Markdown syntax or private import gap diagnostics appear as final content.
Short previews and metadata extract readable text from the same Markdown/HTML syntax using
an inert syntax tree before shortening. They preserve accents, chemical notation and link
labels; full sanitized rich content remains in its existing disclosure.
Current canonical editorial summary/description take priority over their imported guide
counterparts, so an operator's next publication remains visible. Different imported text
stays available in the overview; equivalent plain content is not duplicated. An actual
operator edit and republish must prove the current text, metadata and preserved guide.
Sparse fact strips wrap and fill their available row instead of reserving fixed columns
for missing values. Their regression publishes its own one-fact and four-fact records and
checks row coverage at 390/1024/1440, with intentional gutters accounted for.

## 6. Security and privacy

Render rich text as allowlisted React elements, never imported HTML. Links permit only safe
public schemes. No storage, telemetry or request contains calculator or molecular selection
input. All public data comes through the real public API, whose role restricts publication.
Do not introduce the separately pending clinical recommendation behavior.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Importer branch not integrated | Coordinate exact compatible contract, consume existing persisted guide; no alternate exporter/importer |
| Unsupported or bad geometry | Validate SDF bounds/IDs/finite coordinates and show usable sequence/properties alternatives |
| Duplicated or long content | Each field has one owner; short default reading, full detail disclosure, safety remains visible |
| Graph implies efficacy | Plot only explicit comparable numeric source values; no inferred effect curve |
| New layout loses existing capability | Preserve old facts, citations, related links, calculator and inventory action in real regression tests |

## 8. Decisions

ADR0008 shared component architecture, ADR0015 Three.js/D3 responsibilities, ADR0017 identity.

## 9. Rollout

Additive public DTO compatibility, no destructive migration. Run the site against the existing
imported database for owner testing; isolate all automated test writes. Peer review and green
exact-head CI precede merging, then non-force fast-forward dev only if possible.

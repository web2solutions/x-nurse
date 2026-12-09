# Spec 009 amendment: Molecular exploration in the public guide

- **Status:** Approved for implementation by Eduardo Almeida on 2026-12-09
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-09
- **Last updated:** 2026-12-09
- **Related:** [approved baseline](spec.md), [delivery plan](../../../docs/plans/design-delivery-2026-12-09/plan.md), 005, 006, ADR 0015 (Proposed), XNU-139 and XNU-52

## 1. Problem

A generic molecular illustration does not let a reader explore a compound, inspect its parts or measure its structure. The approved visual direction requires a functional explorer and usable alternatives. The existing presentation requirements need observable acceptance criteria for these interactions.

## 2. Goals

Preserve the molecular explorer's complete capability floor, distinguish calculated from experimental structure, make inspection and measurement accessible, and keep technical detail available without a raw data dump.

## 3. Non-goals

No prescription, personal dose, inference of benefit from shape, replacement importer or alteration of scientific coordinates. This draft does not approve the separate clinical-guidance amendment.

## 4. Users and roles

| Role | Need |
| --- | --- |
| Public reader | Explore the identified published compound and understand selected parts. |
| Keyboard/assistive-technology user | Reach the same details and measurements without pointer-only graphics. |
| Catalog editor | Publish validated structure inputs and descriptions through existing authorized workflows. |

## 5. User scenarios

1. Open DSIP. Its available calculated 3D model opens first and is labeled as calculated. Rotate, select an atom, inspect details, then switch to sequence or 2D with a corresponding selection where mappings exist.
2. Select two atoms in measure mode. Read their distance and unit. Zoom or rotate without changing that distance. Clear measurement and return to inspection.
3. Open a guide with unavailable graphics or coordinates. Read available 2D, sequence, properties and textual details; receive a precise unavailable/error state and applicable recovery action.

## 6. Functional requirements

The owner explicitly instructed implementation on 2026-12-09 after the component audit,
waiving the additional audit and new-image approval stage. Together with the earlier
explicit requests for the complete molecular explorer and calculated 3D first, this
authorizes these presentation interactions. It does not approve the clinical amendment.
These requirements extend the approved [baseline](spec.md).

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-013 | Open an identified usable calculated 3D model first. Keep calculated and experimental sources distinct, with readable origin, version and availability. | Must |
| FR-014 | Support rotate, pan, zoom, center and expand. Provide three distinct representation styles: atoms only, bonds only, and atoms plus bonds. Provide hydrogen and available label toggles, and pausable continuous motion. | Must |
| FR-015 | Select source-identified atoms, bonds and residues and show their actual properties/descriptions. Synchronize selection across available representations where mappings exist. | Must |
| FR-016 | Measure distance between two identified atoms from scientific source coordinates and explicit units; clear measurement and return to selection. | Must |
| FR-017 | Provide keyboard equivalents and textual results for inspection and measurement. Keep available 2D, sequence, properties and item tables usable without 3D. | Must |
| FR-018 | Distinguish loading, absent input, invalid input, unsupported graphics and recoverable fetch failure. Performance display reports actual rendering activity. | Must |

### Acceptance criteria

- **AC-013.1** — Given an identified calculated DSIP structure is published, when its guide opens, then calculated 3D is selected first and its calculated status and provenance are readable.
- **AC-013.2** — Given calculated and experimental sources have different availability, when switching source, then an unavailable source never borrows another source's geometry or experimental label.
- **AC-014.1** — Given a loaded structure, when rotating, panning, zooming or centering, then the viewport changes visibly and center restores usable framing without changing scientific coordinates.
- **AC-014.2** — Given a loaded structure, when changing representation, hydrogen, available labels or motion, then actual rendering changes and each control exposes its state.
- **AC-014.3** — Given an expanded explorer, when closing or pressing Escape, then ordinary layout and focus return to the trigger while the selected source remains available.
- **AC-015.1** — Given atoms, bonds and residues with identifiers/descriptions, when selecting each kind, then the context panel shows that item's actual data rather than a generic success message.
- **AC-015.2** — Given a mapped selection, when switching representation, then the corresponding item remains identifiable; an unmapped selection is explained rather than replaced with a false selection.
- **AC-016.1** — Given source coordinates with explicit units, when selecting two atoms, then distance equals their source-coordinate distance in the stated unit and is invariant under zoom, rotation and pan.
- **AC-016.2** — Given an incomplete selection or missing usable coordinates, when attempting measurement, then no invented number appears; clearing resets it and ordinary selection remains available.
- **AC-017.1** — Given keyboard-only input, when reaching the explorer, then source selection, atom/bond/residue inspection, choosing two atoms, reading/clearing measurement, display controls and leaving the workspace work with visible focus.
- **AC-017.2** — Given unavailable graphics or 3D data, when opening the guide, then available 2D, sequence, properties and item details remain accessible without the failed canvas.
- **AC-018.1** — Given absent, invalid or failed input, when the workspace renders, then the correct unavailable/error state and applicable recovery action appear without a false model or success status.
- **AC-018.2** — Given performance display is enabled, when frames render or pause, then its reading derives from actual rendering activity rather than a constant or decorative counter.

## 7. Non-functional requirements

Existing 009/NFR-001–005 apply: WCAG 2.1 AA, PT/EN, public rendering/performance, privacy and real API/Postgres browser proof. Reduced motion prevents unsolicited continuous rotation. Primary content never depends on graphics initialization. Narrow-screen controls remain usable without horizontal toolbar scrolling.

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Calculated model | Coordinates computationally derived from an identified chemical input; not experimental. |
| Experimental source | Coordinates attributed to a recorded experimental publication/deposition. |
| Structure version | Imported identity/source/version owning coordinates, item identifiers and descriptions. |
| Mapped selection | An identified atom, bond or residue related across representations by actual source data. |

Existing 006 owns imported records. Render scale is never the scientific distance unit.

## 9. Health data and privacy

- **Data involved:** Published scientific catalog content and transient local interaction; no personal history.
- **Who can see it:** Public readers see published content only; editorial/rejected-source diagnostics retain operator authorization.
- **Retention/deletion:** No new personal persistence. Existing catalog publication/version lifecycle applies.

## 10. Edge cases and errors

Malformed/mismatched structure, unsupported format, unknown coordinate unit, disconnected fragments, blend switching, missing descriptions, long sequences, empty selection, missing mapping, failed fetch and lost graphics context have explicit states. Available facts remain readable. Retry never duplicates toolbars or controllers.

## 11. Open questions and defaults

Calculated 3D first is the owner-selected default. Missing validated input disables only
the affected operation and preserves available alternatives. Imported geometry is not
reclassified as experimental. The importer remains owned by its existing agent.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-09 | Draft testable explorer requirements from the preserved guide direction; no runtime change. | Codex |
| 2026-12-09 | Owner instructed implementation after the completed audit and waived additional audit/image review; approved the previously requested explorer scope. | Eduardo Almeida |

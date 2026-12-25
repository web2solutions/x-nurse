# Spec 031: X-Coach rising X

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-24
- **Last updated:** 2026-12-25
- **Related:** [XNU-347](https://linear.app/jumentix/issue/XNU-347), XNU-330, 005, 009, decision 0017

## 1. Problem

The small crossed strokes inside a rounded tile resemble a close button. The frame dominates the symbol, especially in light mode. The public header, footer and authenticated layouts can drift apart.

## 2. Goals

Make the owner-selected direction 01 recognizable at navigation size and preserve the official identity across themes.

## 3. Non-goals

No changes to palette selection, product naming, application icons, typography families, content, access or routing.

## 4. Users and roles

| Role | Who | Need |
| --- | --- | --- |
| Visitor, member, operator | Anyone viewing an existing brand signature | Recognize the product and keep navigation predictable |

## 5. User scenarios

### Scenario 1: Recognize X-Coach across surfaces

1. A visitor follows the home link and scrolls to the footer.
2. The visitor opens member sign-in. An operator opens backoffice sign-in. Both recognize the same mark.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Display the solid rising X with a diagonal opening, official blue #4265f9 and an upper-right cyan #38bdf8 tip. Remove tile, outline and glow. | Must |
| FR-002 | Pair the symbol with X-Coach in Orbitron in the public header, footer and all existing shared Logo placements. Keep the operator suffix. | Must |
| FR-003 | Preserve the accessible name, focus indicator and destination of each existing brand link. | Must |
| FR-004 | Show the standalone rising X as the browser favicon on the public, member, operator and model surfaces. | Must |

### Acceptance criteria

- **AC-001.1** — With each palette in light and dark modes, the X keeps its two colors and visible cut while the name follows the foreground.
- **AC-002.1** — At 320 and 1440 CSS pixels the signatures use the same silhouette, remain legible, and introduce no clipping or horizontal scrolling.
- **AC-003.1** — The home link has one accessible name, responds to Enter and returns to the public home. The decorative symbol adds no focus stop.

- **AC-004.1** — Each page links a working vector favicon with the same silhouette, readable at 16 and 32 pixels. Installed app icons remain unchanged.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Keep the mark crisp without remote dependencies | No additional external requests, visible separation at 200% zoom |
| NFR-002 | Preserve accessibility | WCAG 2.1 AA for interactive controls and 4.5:1 for the name |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Signature | The rising X alongside the existing product name and optional context suffix |

## 9. Health data and privacy

Not applicable. No personal or health data is accessed or stored by the signature.

## 10. Edge cases and errors

- Reserve the symbol dimensions while fonts load. Keep the name readable with the existing fallback.
- In forced colors preserve the silhouette and readable text using system colors.

## 11. Open questions

Eduardo selected “01 — X com recorte ascendente”, responded “Aprovar esse escopo” to the spec 031 approval request and added “incluir tambem favicon” in the 2026-12-24 Codex conversation.

## 12. Changelog

- 2026-12-24 — Proposed the selected rising X for existing brand placements.

- 2026-12-25 — Verified the scope approved by Eduardo Almeida on 2026-12-24 in PostgreSQL CI. See [task evidence](tasks.md).

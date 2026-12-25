# Spec 030: X-Coach color and theme system

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-24
- **Last updated:** 2026-12-25
- **Related:** XNU-330, 005, 009, 025, decisions 0008 and 0017

## 1. Problem

Members move between catalog information, suggestions, plans and recorded actions. Weak input boundaries, ambiguous color cues and a single dark appearance can make these distinctions difficult to read.

## 2. Goals

- Preserve one recognizable identity, support bright environments and make domains and states distinguishable without color.

## 3. Non-goals

- No changes to clinical interpretation, permissions, suggestions, stock, workflows, data or publication rules. Existing feature specs govern the product analysis. No replacement of the official brand or changes to retired prototypes.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Reads public pages | Legible catalog and scientific information |
| Member, Coach or professional | Uses authorized screens | Distinct domains and unambiguous states |
| Operator or model viewer | Uses internal tools | Readable dense controls and diagrams |

## 5. User scenarios

### Scenario 1: Follow a routine

1. A member chooses light appearance and reviews Today, nutrition and training.
2. They identify a suggestion, distinguish it from a recorded event and return to dark appearance.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Site, customer, backoffice and model surfaces retain the X-Coach identity. Offer two independent keyboard-accessible choices: palette (Scientific Blue, Petrol and Mint, Indigo and Violet) and appearance (Dark or Light). Start with Scientific Blue in Dark and remember both choices on that browser per origin. | Must |
| FR-002 | Use the palette below for surfaces, actions, links, focus and controls. Retain Orbitron for brand/display, Inter for reading and JetBrains Mono for aligned identifiers. | Must |
| FR-003 | Use domain accents on existing navigation, icons, chart series and small details where applicable. Keep primary actions in the selected palette across all domains. Pair accents with labels or distinct symbols. | Must |
| FR-004 | Distinguish success, attention, error and information with explicit text and redundant cues. Differentiate suggestions, accepted plans and recorded events. Never encode clinical safety through green or interpret results through color alone. | Must |
| FR-005 | Preserve chart and diagram meaning in all six combinations through labels, markers or line patterns. Retain existing scientific legends. | Must |

### Acceptance criteria

- **AC-001.1** — Given a fresh visit on each surface, when opened, Scientific Blue in Dark is selected. When each of the six combinations is chosen by keyboard, it applies immediately and survives navigation and reload. Changing one setting preserves the other.
- **AC-001.2** — Given unavailable storage or an unknown value, when opening the page, Scientific Blue in Dark remains usable and the choice works during the visit.
- **AC-002.1** — Given any of the six combinations, when navigating fields and actions by keyboard, control edges and focus remain visible, including against raised panels. Links are identifiable without hue.
- **AC-003.1** — Given the domains below, when moving between them, labels identify each domain and primary actions retain the same color.
- **AC-004.1** — Given a suggestion, accepted plan, completed entry, warning or failed save, when viewed without color, text identifies its state. Changing appearance writes no health record.
- **AC-005.1** — Given a multi-series chart or scientific diagram, when viewed in any of the six combinations without hue, the user can identify each series or class from labels and redundant cues.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | WCAG 2.1 AA in all six combinations | Normal text at least 4.5:1, large text and necessary non-text information at least 3:1 against actual adjacent colors. Check hover, focus, selected and error states. |
| NFR-002 | Preserve responsive reading and interaction | At 320 CSS pixels and 200% text zoom, controls and labels remain available without clipping. Verify real screens and persisted records end to end. |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Scientific Blue | Official default. #4265F9 primary with white label, #2E4CDB hover. Use accents sparingly. |
| Petrol and Mint | #08786F primary with white label, #5EEAD4 accent and #91E7DF links in dark. Light accent #0F766E and links #115E59. |
| Indigo and Violet | #6847D9 primary with white label, #C4B5FD accent and #B6B4FF links in dark. Light accent #6D28D9 and links #5B21B6. |
| Palette scope | Adapt actions, selection, focus, links and scientific highlights. Keep brand mark, neutral surfaces, domain identifiers and state meanings stable. The following link, focus and science defaults describe Scientific Blue. Alternative palettes use their link color for focus with a contrasting gap. |
| Dark | Background #0B1220, surface #0E1729, card #111B30, raised #172340, text #E2E8F0, secondary #94A3B8, links and focus #8DA4FF, science #38BDF8. Decorative borders #22304D, essential edges #7085A6. Separate focus from control by 3 px. |
| Light | Background #F8FAFC, card #FFFFFF, text #0F172A, secondary #475569, links and focus #2E4CDB, science #0369A1. Use contrast-tested darker counterparts for accents and states. |
| Dark domain accents | Today #4265F9, compounds and protocols #38BDF8, nutrition #6EE7B7, training #FB923C, performance #A78BFA, health and exams #2DD4BF, stock #60A5FA, suggestions #C4B5FD, groups #A5B4FC. Harm control stays neutral. |
| Dark states | Success #34D399, warning #F59E0B, error #F87171, information #818CF8. Use readable variants wherever adjacent colors require them. |

## 9. Health data and privacy

- **Data involved:** Only a palette and appearance preference is added. It contains no identity or health data.
- **Who can see it:** Users of the same browser profile and origin. Existing record access remains unchanged.
- **Retention and deletion:** Replace on change or remove with site data. Existing health data protection, retention and deletion remain unchanged.

## 10. Edge cases and errors

- Preserve pending edits and current selections during theme changes. Use readable fallback colors when custom colors are overridden. Keep warnings distinct from domain decoration.

## 11. Open questions

None. Owner review covers the three palettes, two appearances and domain mapping.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-24 | Added a selectable theme for each palette at owner request under XNU-330 | Codex |
| 2026-12-25 | Renumbered from 026 to 030 so the feature does not reuse the spec number claimed by the two-provider CI change | Cursor |
| 2026-12-25 | Decision renumbered from 0046 to 0047 so it does not reuse the decision number claimed by the smarter-testing change | Cursor |
| 2026-12-25 | Verified the scope approved by Eduardo Almeida on 2026-12-24 in PostgreSQL CI. See [task evidence](tasks.md). | Codex |

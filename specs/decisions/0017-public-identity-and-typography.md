# 0017: Official public identity, color and typography

- **Status:** Accepted — records the owner's explicit naming, font and color decisions
- **Date:** 2026-12-09
- **Deciders:** Eduardo Almeida
- **Related specs:** 009-interface-experience; 005-public-site
- **Supersedes:** The earlier primary-color choice in 0008 only; its shared-component architecture remains accepted
- **Coordination:** XNU-139; XNU-45. Number 0016 is reserved by the separate invitation-serialization change.

## Context

Decision 0007 establishes the public product name x-coach and host x-coach.app while deferring repository/package renaming. The owner explicitly selected Orbitron as the display typeface and later supplied the main blue swatch, RGB 66, 101, 249. The accepted guide direction records that color as `#4265f9`, with Inter for reading and interface text. Current integrated screens and earlier references still contain the old light-blue primary and legacy public wordmark.

## Decision

The public product identity is x-coach, following 0007; the visible wordmark may use the display casing X-Coach. Keep the existing repository, npm scope, package names and Linear key until the separately governed rename. Do not disclose a commercial ownership relationship in product copy.

Use `#4265f9` as the official primary identity color. Keep the approved dark background/surface family (`#0b1220`, `#0e1729`, `#111b30`, `#172340`) and secondary cyan `#38bdf8`. Record semantic foreground/action/focus variants in the shared token system and verify their actual contrast. White small text on the official primary must not be assumed to pass AA; a tested darker action surface or other verified pairing may be needed.

Orbitron serves the wordmark and short display headings. Inter serves body reading, labels, forms and controls. Numeric and chemical values may use JetBrains Mono where alignment or identifiers benefit. Do not apply a display face to paragraphs or every control. Verify actual self-hosted font loading, weights, accents, line heights, 200% text zoom and narrow-screen wrapping.

Continue the composition architecture of 0008: reusable presentation under `packages/ui/src/components/UI/`, compatible exports and application-owned routing/data/authorization. This decision does not authorize new domain behavior, dispense with complete visual references or declare the redesign implemented.

## Consequences

- One identity and type hierarchy applies across public, customer, training, nutrition, operator and model surfaces.
- Earlier screenshots remain dated evidence; they do not override the later owner swatch, public name or typeface choice.
- Shared tokens and components are corrected incrementally with the approved presentation slice and its actual accessibility checks.
- Existing product capabilities and all source content remain available; concise visual widgets use contextual detail rather than deleting information.

## Alternatives considered

| Option | Reason not chosen |
| --- | --- |
| Retain the earlier light-blue primary | It conflicts with the owner's later explicit swatch. |
| Rename repository and packages with the visual change | Decision 0007 defers that separate technical rename. |
| Use Orbitron for all copy and controls | It weakens long-form reading, density and translated interface clarity. |
| Rewrite accepted 0008 in place | The constitution requires a superseding decision for substantive changes. |

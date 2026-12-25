# Plan 030: X-Coach color and theme system

- **Spec:** [spec.md](spec.md)
- **Status:** Ready
- **Author:** Codex
- **Last updated:** 2026-12-24

## 1. Constitution check

I–V and VIII–X pass through approved 030, issue XNU-330, decision 0047 and traceable tests. VI and XIII preserve access, consent and all records. VII and XI favor one shared controller. XII uses isolated local tests and PostgreSQL CI.

## 2. Approach

Mount one native appearance control from the UI package in each surface. Apply validated palette and mode attributes to the document. Override shared semantic colors and preserve the current screen.

## 3. Requirement coverage

| Requirement | Design | Verification |
| --- | --- | --- |
| FR-001 | Independent persisted choices | Browser matrix and storage failure tests |
| FR-002, NFR-001 | Shared contrast pairs and focus | Contrast calculations and browser checks |
| FR-003 | Domain accents on labeled navigation | Navigation checks |
| FR-004, FR-005 | Retain state text and distinguish series | Inspect persisted states and chart labels |
| NFR-002 | Wrapping control | Small viewport and zoom checks |

## 4. Data model

Only two browser preferences. No migration.

## 5. Interfaces and contracts

Native selects and a disclosure. No network contract changes.

## 6. Security and privacy

Allow-list both preferences. Store no identity or health content.

## 7. Risks and mitigations

Catch storage errors. Preserve SSR output by mounting controls on the client. Place the signed-in customer trigger in the sticky header to avoid covering the meal action and training timer. Keep it outside mobile navigation on the other surfaces. On the model viewer, keep the shared trigger a 2.75rem circle and place it clear of the 420px detail panel. Below 48rem the model panel is full width, so the trigger sits in the header. The model viewer has no bottom navigation, so it does not use the shared 5rem lift.

## 8. Decisions

0008, 0017 and 0047.

## 9. Rollout

Ship together. Revert the PR to ignore saved choices.

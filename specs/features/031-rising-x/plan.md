# Plan 031: X-Coach rising X

- **Status:** Approved
- **Author:** Codex
- **Related:** [Spec](spec.md), XNU-347

## 1. Constitution check

Owner-approved scope uses existing shared UI and decision 0017. No domain, access or persistence change.

## 2. Approach

Replace the two public Brand functions with the existing Logo component. Draw the cut using negative space. Ship the standalone SVG with each independently built application.

## 3. Requirement coverage

FR-001 and FR-002 share the same paths. FR-003 preserves the home link. FR-004 uses the same geometry in a square view box.

## 4. Data model

Unchanged.

## 5. Interfaces and contracts

Keep Logo props, link labels, suffix and PWA manifest intact. The Vite apps load the licensed Orbitron 700 face from the UI package. In forced colors the mark inherits system ink.

## 6. Security and privacy

Static paths and same-origin icons require no scripts or personal data.

## 7. Risks and mitigations

Compare each served favicon against the signature in Playwright to detect drift. Check responsive layouts and keyboard activation.

For AC-002.1 measure the actual sign-out and drawer controls beside each signature at 320 CSS pixels with normal and enlarged text. Let the suffix and actions wrap in constrained space.

Check the rendered wordmark against its composited background on every palette and mode.
Sample the name at its rendered size and keep the icon out of the name contrast calculation.
Record browser evidence against the integrated release SHA for T-001 through T-004.

## 8. Decisions

Follow 0017 and shared UI decision 0008.

## 9. Rollout

Verify with local PostgreSQL, review the PR and require green CI. Revert the presentation commit if necessary.

# Tasks 009: Shared identity and public typography slice

- **Spec:** [spec.md](spec.md)
- **Plan:** [xnu-45-plan.md](xnu-45-plan.md)
- **Last updated:** 2026-12-09

The rows below verify only this narrow slice of existing 009/T-002, 009/T-003 and 009/T-009 under Linear XNU-45.
They are a verification checklist, not a second backlog.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| 009/T-002 | Add public loaded-font, real computed contrast, keyboard focus and responsive text-resizing assertions; update superseded shared-action expectations. | 009/FR-001, 009/FR-003, 009/NFR-001, 009/NFR-005 | Approved 009 and accepted 0017 | Assertions fail on the old identity or unreadable foregrounds. |
| 009/T-003 | Correct shared semantic colors and public font hierarchy without changing component APIs or guide compositions. | 009/AC-001.1, 009/AC-003.1, 009/AC-012.2 | 009/T-002 | Public and customer real-stack checks pass. |
| 009/T-009 | Verify delivered slice, save evidence and coordinate integration and remaining XNU-45 acceptance. | 009/NFR-001, 009/NFR-005 | 009/T-003 | Lint, type checks, focused real-stack Playwright and independent review; CI green before merge. |

## Progress

- [x] 009/T-002 — test-first proof at offset 1150: four expected failures and one pass for the superseded identity, font aliases and enlarged-text overflow.
- [x] 009/T-003 — real-stack offset 1153: all 13 public identity and interaction tests pass. Offset1152 also passed the customer and backoffice regression paths; its remaining font assertion incorrectly requested an unused weight, then was corrected to verify the actual computed weight and matching loaded FontFace.
- [ ] 009/T-009

## Done when

- [ ] Identity, readable font hierarchy, actual color contrast and responsive checks pass.
- [ ] Shared exports and domain behavior remain compatible.
- [ ] Real-stack CI and peer review pass on the latest commit.
- [ ] Evidence and remaining broader acceptance are recorded in Linear and ai-memory.

Spec 009 remains Implementing. The broader XNU-45 issue is not closed by this narrow slice.

## Verification evidence

- `public-identity.spec.ts` and `public-route-interactions.spec.ts`: 13 passed against the real site, API and isolated Postgres at offset 1153. The checks cover official action color, actual text/focus contrast, loaded Inter/Orbitron faces, Portuguese text, local arithmetic, keyboard navigation, legal anchors and all three target widths with 200% text resizing.
- Offset1152 also passed all three customer visual-foundation tests, both backoffice visual tests and seven public visual-wave tests. The existing product-fact-strip test skipped because that isolated catalog had no matching product; this slice does not claim product-guide completeness from that skip.
- The original 200% text overflow was 622 px in a 390 px viewport and 1374 px in a 1024 px viewport. Current checks fit 390/1024/1440 without hiding horizontal overflow.
- Font-file inspection confirmed declared OS/2 weights and Portuguese accented glyph coverage in the existing local assets. Browser checks verify the rendered weight rather than demanding an unused preloaded weight.
- A malformed generated Next dev validator was found after local runs. Mitigation: stop the test servers, remove only this worktree's generated `.next` cache, regenerate types and rerun TypeScript. Never edit generated output or suppress the source gate.

Latest-head CI, independent review and coordinated dependency decision 0017 remain merge gates.

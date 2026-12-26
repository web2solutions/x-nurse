# Tasks 034: Catalog data lake

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Train and gate local assistance | FR-006, 014, 021 | — | Independent holdout and grounding check |
| T-002 | Export local catalog and seed inputs | FR-001–003 | — | Compare families and repeat counts, refuse remote targets |
| T-003 | Write immutable files, verify and query | FR-015–017, 020 | T-002 | Corruption, interruption, concurrent writes, restore |
| T-004 | Collect public evidence and resolve facts | FR-004–011, 019, 022 | T-003 | Span, identity, conflict, operator precedence and report tests |
| T-005 | Isolate demo and consented member data | FR-002–003, 012–014 | T-002 | Real member opt-in, revocation and deletion |
| T-006 | Verify promotion and seed | FR-018 | T-004 | CI and local artifact parity, no Mac dependency |

## Progress

- [ ] T-001 through T-006 require recorded evidence.

## Done when

- [ ] All acceptance criteria, NFR-001–006 and independent review pass.

## Owner extension

- [ ] T-007 (FR-023, AC-023.1–2). Exercise retrieval, traceable answers, abstention, adversarial names, and the model gate.

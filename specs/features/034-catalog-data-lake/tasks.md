# Tasks 034: Catalog data lake

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-29

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Train and gate local assistance | FR-006, 014, 021 | — | Independent holdout and grounding check |
| T-002 | Export local catalog and seed inputs | FR-001–003, 025 | — | Compare families and repeat counts, refuse remote targets, keep draft state, keep publication snapshots, refuse group formulas, keep remaining catalog families and full product rows |
| T-003 | Write immutable files, verify and query | FR-015–017, 020 | T-002 | Corruption, interruption, concurrent writes, restore |
| T-004 | Collect public evidence and resolve facts | FR-004–011, 019, 022 | T-003 | Span, identity, conflict, operator precedence and report tests |
| T-005 | Isolate demo and consented member data | FR-002–003, 012–014 | T-002 | Real member opt-in, revocation and deletion |
| T-006 | Verify promotion and seed | FR-018, 024 | T-004 | CI and local artifact parity, no Mac dependency; unpromoted files listed outside the hosted seed |
| T-009 | Close integrated exporter catalog boundaries and provenance families | FR-002, 025 | T-002 | Reviewed public group-origin product included without ownership; group-only product and related provenance excluded; identity pairs and supplement source IDs retained |
| T-010 | Prove materialized customer-envelope lifecycle | FR-012–014 | T-005 | Previously exported and copied envelopes erased on withdrawal and member/account deletion; stale and restored private inputs refused |
| T-008 | Project remaining catalog families, port identity, follow one accepted link, write confirmed gold | FR-005, 007, 008, 018, 025 | T-004 | Go tests for silver families, catalog chemistry keys, name merge, unmerged pair gaps, link follow, confirmed catalog |

## Progress

- [x] Historical implementation for T-001 through T-006 landed with XNU-352 on `origin/dev`. This records landing, not complete acceptance: the projection-only T-005 proof does not establish materialized customer-zone erasure.
- [ ] T-009 integrated exporter catalog boundaries and provenance.
- [ ] T-010 physical customer-envelope erasure and stale-input rejection.
- [ ] T-008 closes the XNU-442 findings that the Approved spec already required, plus FR-025.

## Done when

- [ ] All acceptance criteria, NFR-001–006 and independent review pass.

## Owner extension

- [ ] T-007 (FR-023, AC-023.1–2). Exercise retrieval, traceable answers, abstention, adversarial names, and the model gate.

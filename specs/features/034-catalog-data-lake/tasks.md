# Tasks 034: Catalog data lake

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-30

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Train and gate local assistance | FR-006, 014, 021 | — | Independent holdout and grounding check |
| T-002 | Export local catalog and seed inputs | FR-001–003, 025 | — | Compare families and repeat counts, refuse remote targets, keep draft state, keep publication snapshots, refuse group formulas, keep remaining catalog families and full product rows |
| T-003 | Write immutable files, verify and query | FR-015–017, 020 | T-002 | Corruption, interruption, concurrent writes, restore |
| T-004 | Collect public evidence and resolve facts | FR-004–011, 019, 022 | T-003 | Span, identity, conflict, operator precedence and report tests |
| T-005 | Isolate demo and consented member data | FR-002–003, 012–014 | T-002 | Real member opt-in, revocation and deletion |
| T-006 | Verify promotion and seed | FR-018, 024 | T-004 | CI and local artifact parity, no Mac dependency; unpromoted files listed outside the hosted seed |
| T-008 | Project remaining catalog families, port identity, follow one accepted link, write confirmed gold | FR-005, 007, 008, 018, 025 | T-004 | Go tests for silver families, catalog chemistry keys, name merge, unmerged pair gaps, link follow, confirmed catalog |
| T-009 | Erase materialized customer envelopes on withdrawal and deletion | FR-012–014 | T-005 | Real screen/API/Postgres opt-in, materialization, revocation and account deletion; historical export and customer-zone copies absent; failure leaves custody blocked; stale copies refused |
| T-010 | Release custody when a second close finds the account gone, and bind a consent older than the custody (XNU-558) | FR-012 | T-009 | `deletion-request-flow.test.ts` and `profile-flow.test.ts` on Postgres: a duplicate close, a moved account, an earlier consent, a busy lease, a private root that cannot be used, and the report of each error that the save hides. `e2e/profile.spec.ts`: an earlier consent, a refused binding and its retry, and a second close from another tab |

## Progress

- [x] Historical T-001 through T-006 implementation landed with XNU-352 on `origin/dev`; the projection-only T-005 proof does not close materialized erasure.
- [ ] T-008 closes the XNU-442 findings that the Approved spec already required, plus FR-025.
- [x] T-009 proves physical customer-envelope erasure and stale-input rejection.
- [ ] T-010 closes the two findings of the promotion review (XNU-558). The code is in place, and the browser journeys prove the earlier consent, the retry, and the second close that stops at the session. Two cases need a request that was planned before another one ended: a close that finds the account gone, and one that finds it moved. No screen can hold a request at that point, so only the Postgres tests prove them, and the task stays open for that evidence.

## Done when

- [ ] All acceptance criteria, NFR-001–006 and independent review pass.

## Owner extension

- [ ] T-007 (FR-023, AC-023.1–2). Exercise retrieval, traceable answers, abstention, adversarial names, and the model gate.

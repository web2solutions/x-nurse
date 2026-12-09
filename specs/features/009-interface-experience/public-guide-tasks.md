# Tasks 009: Interactive published guide

- **Spec:** [spec.md](spec.md), [amendment](amendment-molecular-explorer.md)
- **Plan:** [public-guide-plan.md](public-guide-plan.md)
- **Last updated:** 2026-12-09

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-020 | Write parser/measurement and real-guide browser tests before implementation | 009/FR-013–018; 005/FR-003,025 | — | Reject bad geometry, invariant distance, real UI/API/Postgres control assertions |
| T-021 | Reuse published imported guide contract with optional compatibility | 005/FR-003; 006/FR-003–009 | T-020 | Persisted guide survives public API; unpublished/private data excluded |
| T-022 | Implement shared molecular workspace and accessible sequence/table | 009/FR-013–018 | T-020, T-021 | Every source/display/selection/measurement/camera action tested |
| T-023 | Implement full localized visual guide, single-owner sections, safe rich text and short default reading | 005/FR-003–006,025; 009/FR-003,004,008–010,012 | T-020, T-021 | Populated/sparse, citations, calculator, related and no raw markup assertions |
| T-024 | Integrate public identity/home/catalog lanes and serve actual site | 009/FR-001–004,009; 005/FR-001,002 | T-022, T-023 | Real browser at 390/1024/1440, keyboard, screenshots and owner test URL |
| T-025 | Peer review, CI, Linear and memory delivery | 009/NFR-005 | T-024 | Exact-head gates, merge rules, shared handoff |

## Progress

- [x] T-020
- [x] T-021
- [x] T-022
- [x] T-023
- [x] T-024
- [ ] T-025

Production-build acceptance on 2026-12-09: 16 Playwright tests passed in 45.5 seconds
across the seven public-guide/identity/publication files, using the real API and isolated
Postgres `xnurse_e2e_1121`. Validation head `ab1df099b98ebe9bb26f6a7bce8fa88657277c2b`
contains the same implemented public slice, including scientific-link identity and the
operator edit/republish regression. The viewport proofs include actual rendered pixels,
measured FPS, scroll re-entry, immutable 13.600 Å distance, camera controls and WebGL recovery.
The current runtime reference manifest contains 24 route/state captures at 390/1024/1440.
T-025 remains open until latest-head peer review, CI and integration have completed;
the broader XNU-52 EN/PT/comparison/SEO scope is not closed by these guide-slice checks.

## Done when

All acceptance is proven through the real screen/API/Postgres and all existing capabilities
remain available. A saved plan, screenshot or isolated unit test does not complete the slice.

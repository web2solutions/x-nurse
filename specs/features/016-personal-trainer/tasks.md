# Tasks 016: Personal trainer

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-18

> Linear XNU-206 holds the work; this file traces requirements to tests.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Catalog data, migration, and catalog store | FR-001 | — | adapter test; e2e AC-001.1 |
| T-002 | Exercise figure and movements | FR-002, NFR-002, NFR-006 | T-001 | exercise-figure unit test; e2e AC-002.1, AC-002.2 |
| T-003 | Plan rules and substitution | FR-005, FR-006, FR-007 | T-001 | training-plan unit test; e2e AC-006.1, AC-006.2, AC-007.1 |
| T-004 | Training analysis | FR-015, FR-016, FR-017 | — | training-analysis unit test |
| T-005 | PersonalTrainer use case and stores | FR-008, FR-011, NFR-003, NFR-004 | T-003, T-004 | personal-trainer unit test; adapter tests |
| T-006 | Trainer routes, contracts, client | FR-008–FR-017 | T-005 | trainer-routes test; api-client test |
| T-007 | Today, wizard, plan screens | FR-005, FR-007, FR-008, FR-009, FR-010 | T-006 | e2e AC-005.1, AC-008.1, AC-009.1 |
| T-008 | Catalog and exercise sheet | FR-003, FR-004 | T-006 | e2e AC-003.1, AC-004.1 |
| T-009 | Live session by taps | FR-011–FR-014 | T-006 | e2e AC-011.1–AC-014.1; 007 sessions and history suites |
| T-010 | Evolution and performance | FR-015–FR-017, NFR-001 | T-006 | e2e AC-015.1–AC-017.1; training-a11y |
| T-011 | Routine editor and settings by taps | FR-009, FR-018 | T-007 | e2e AC-018.1; routine-labels, programs, body-weight suites |
| T-012 | Seed: plans and twelve weeks | FR-019 | T-005 | usage-demo test; e2e AC-019.1 |
| T-013 | Plans: origin, activations, archive, switch, Meus planos, program page | FR-020 | T-005 | adapter and application tests; e2e AC-020.1, AC-020.2 |
| T-014 | Plan statistics page | FR-021 | T-013 | application test; e2e AC-021.1 |
| T-015 | Real week and weekdays | FR-022 | T-013 | domain test; e2e AC-022.1, AC-022.2 |
| T-016 | Complete team programs and seed check | FR-023 | — | seed test; e2e AC-023.1 |
| T-017 | Records in repetitions for body weight | FR-024 | T-004 | domain test; e2e AC-024.1 |
| T-018 | Navigable widgets | FR-025 | T-013 | e2e AC-025.1 |
| T-019 | Agenda actions and Treinos sweep | FR-026 | — | e2e AC-026.1, AC-026.2; audit.md |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015
- [x] T-016
- [x] T-017
- [x] T-018
- [x] T-019

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated after merge

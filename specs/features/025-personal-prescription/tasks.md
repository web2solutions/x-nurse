# Tasks 025: Personal prescription suggestions

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-24

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Amend constitution VI and record decisions 0036 and 0037 | FR-001, FR-003 | — | Spec review |
| T-002 | Write the failing API and e2e tests for suggestion, acceptance, Coach, and operator invite | AC-001.1 to AC-022.1 | T-001 | Tests fail without the implementation |
| T-003 | Store suggestions, Coach links, and professional invitations | FR-009, FR-015, NFR-001 | T-002 | Migration applies |
| T-004 | Compute the platform suggestion and keep records unchanged until acceptance | FR-001, FR-002, FR-008 | T-003 | AC-001.1, AC-002.1, AC-008.1 |
| T-005 | Accept or dismiss as the member | FR-003 to FR-007 | T-004 | AC-003.1 to AC-007.1 |
| T-006 | Coach invite, consent, suggestion, and withdrawal | FR-009 to FR-013 | T-003 | AC-009.1 to AC-013.1 |
| T-007 | Operator invitation, credential, and professional suggestion | FR-014 to FR-019 | T-003 | AC-014.1 to AC-019.1 |
| T-008 | Isolate suggestions and keep Detox and diagnosis out | FR-020 to FR-022 | T-004 | AC-020.1 to AC-022.1 |
| T-009 | Show the suggestion, acceptance, Coach, and professional screens | FR-001, FR-018 | T-005 | e2e screen reads |
| T-010 | Carry the substance and match the member's own protocol | FR-006, FR-023, AC-006.2 to AC-006.4, AC-023.1, AC-023.2 | T-005 | Route tests and e2e |
| T-011 | Accept in one transaction behind a use case | FR-024, AC-024.1 to AC-024.5 | T-005 | Use-case and route tests; concurrent e2e on Postgres |
| T-012 | Seal the suggestion body and seal older rows | NFR-004 | T-003 | Raw-row test and export test |
| T-013 | Name the refusal on the screen | FR-025, AC-025.1 | T-010 | e2e |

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

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

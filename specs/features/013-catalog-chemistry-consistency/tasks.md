# Tasks 013: Catalog chemistry consistency

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-20

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Unit tests of the residue count and the floor | FR-001 / AC-001.2 | — | `peptide-mass-floor.test.ts` fails without the class |
| T-002 | `PeptideMassFloor` in the domain | FR-001 | T-001 | T-001 passes |
| T-003 | Importer tests: refuse the low mass, apply the record at the floor, keep the other records | FR-002 / AC-001.1 / AC-001.2 / AC-002.2 | T-002 | `guide-importer.test.ts` fails without the refusal |
| T-004 | Refuse a violating record and return the slug, the mass, and the floor | FR-002 | T-003 | T-003 passes |
| T-005 | CLI test: the command output names the slug, the mass, and the floor | AC-002.1 | T-004 | `peptide-guide-seed.test.ts` fails without the output line |
| T-006 | Print each chemistry refusal from `import:guides` | AC-002.1 | T-005 | T-005 passes |
| T-007 | Correct `adamax` and `igf-des` in the committed change set | FR-003 / FR-004 | T-002 | The seed scan finds no remaining floor violation |
| T-008 | Public-read and page proof of the corrected records | AC-003.1 / AC-004.1 / AC-004.2 | T-007 | `e2e/guide-seed/guide-import.spec.ts` |
| T-009 | Mark the spec Done and update the index | FR-001–FR-004 | T-008 | `specs/README.md` names 013 Done |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008 (`e2e/guide-seed/guide-import.spec.ts`, 9/9)
- [x] T-009

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

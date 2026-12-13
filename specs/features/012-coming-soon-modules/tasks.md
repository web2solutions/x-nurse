# Tasks 012: Customer area coming-soon modules

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-13

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Migration `20261213100000-coming-soon-modules.cjs` with down | FR-001, FR-004, FR-010, FR-011, FR-020, FR-030, FR-032, FR-040, FR-041 | — | `migrate.test` + `db:migrate` green |
| T-002 | Decision 0025 record | NFR-001, NFR-005 | — | file in `specs/decisions` |
| T-003 | Contracts: progress, labs, orders, sharing + schedule additions + ApiClient | FR-001..FR-042 | — | contracts tests green |
| T-004 | `group_files` store with vault sealing + grant issue/open | FR-011, FR-021, NFR-001 | T-001 | `group-files-flow.test` |
| T-005 | `ProtocolDesk`: detail fields, adherence, adjustments + `DoseSchedule.edit` hook | FR-001, FR-003, FR-004 | T-001, T-003 | `protocol-desk-flow.test` (AC-001.x, AC-003.1, AC-004.1) |
| T-006 | `ProgressBook`: weight records, photos, member scoping | FR-010..FR-013, NFR-002 | T-004 | `progress-flow.test` (AC-010.x, AC-011.1, AC-013.1) |
| T-007 | `LabBook`: results CRUD, analyte rules, file grant | FR-020, FR-021 | T-004 | `labs-flow.test` (AC-020.x) |
| T-008 | `OrderDesk`: orders, receiving, spending, rate | FR-030..FR-033 | T-001 | `orders-flow.test` (AC-030.x, AC-032.1) |
| T-009 | `SharingDesk`: protocol links, calendar token, public reads | FR-040..FR-042 | T-001 | `sharing-flow.test` (AC-040.1, AC-041.1) |
| T-010 | API controllers + container wiring + 8 MiB body cap | all FRs | T-005..T-009 | controller tests green |
| T-011 | Page `protocolos.tsx` (list, detail, adherence, adjustments) | FR-001..FR-004 | T-010 | e2e `modules-protocols.spec` |
| T-012 | Page `progresso.tsx` (chart, records, photos, compare) | FR-010..FR-013 | T-010 | e2e `modules-progress.spec` |
| T-013 | Page `exames.tsx` | FR-020, FR-021 | T-010 | e2e `modules-exams.spec` |
| T-014 | Page `pedidos.tsx` (orders + spending + BRL) | FR-030..FR-033 | T-010 | e2e `modules-orders.spec` |
| T-015 | Page `compartilhar.tsx` + public pages | FR-040..FR-042 | T-010 | e2e `modules-sharing.spec` |
| T-016 | Nav badges removed; placeholders removed from `app.tsx` | Goal | T-011..T-015 | e2e nav checks |
| T-017 | Seed module `modules-demo.ts` idempotent | Goal | T-010 | seed run twice, counts stable |
| T-018 | Gates: `bun run test`, typecheck, lint, arch | all | T-011..T-017 | green runs |
| T-019 | e2e suite with `E2E_PORT_OFFSET=300` | all ACs | T-011..T-016 | green runs |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005
- [ ] T-006
- [ ] T-007
- [ ] T-008
- [ ] T-009
- [ ] T-010
- [ ] T-011
- [ ] T-012
- [ ] T-013
- [ ] T-014
- [ ] T-015
- [ ] T-016
- [ ] T-017
- [ ] T-018
- [ ] T-019

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
